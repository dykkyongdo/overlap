// One turn of a member's agent: every unread text, read together (design 0001, section 6).
// M3 has only the fast path: stop, start, and a yes or no to the one open question. Everything
// it does is safe to repeat, because a turn that throws runs again from the same texts.

import { passWorkflowId, readReply, requestWorkflowId, type SignalName } from "@overlap/shared";
import type { Db } from "./db.ts";

export interface TurnDeps {
  db: Pick<
    Db,
    "personStatus" | "openQuestions" | "openWork" | "setStopped" | "closeOpenWork" | "restart"
  >;
  signal: (workflowId: string, signal: SignalName, args: unknown[]) => Promise<boolean>;
  cancel: (workflowId: string) => Promise<void>;
}

/** What the turn did. The object logs it as the turn's one line. */
export type TurnResult =
  | "no such person"
  | "stopped"
  | "restarted"
  | "ignored: member stopped"
  | "answered"
  | "too late"
  | "for the model";

export async function runTurn(
  personId: string,
  texts: string[],
  deps: TurnDeps,
): Promise<TurnResult> {
  const { db } = deps;
  const status = await db.personStatus(personId);
  if (!status) return "no such person";
  const replies = texts.map(readReply);
  const only = texts.length === 1 ? replies[0] : null;

  // A stopped member's texts are kept but never act, except a start word (design 0001, section 6).
  if (status === "stopped") {
    if (only !== "start") return "ignored: member stopped";
    await db.restart(personId);
    return "restarted";
  }

  // STOP anywhere in the turn wins. No text from us: Twilio's Advanced Opt-Out answers STOP and
  // blocks sends itself (decision 0023). Cancel first, then close the rows, so a retry still
  // finds the workflows; cancelling one that already ended is fine.
  if (replies.includes("stop")) {
    await db.setStopped(personId);
    const { passIds, requestIds } = await db.openWork(personId);
    for (const id of passIds) await deps.cancel(passWorkflowId(id));
    for (const id of requestIds) await deps.cancel(requestWorkflowId(id));
    await db.closeOpenWork(personId);
    return "stopped";
  }

  // A bare yes or no counts only when exactly one question is open, and it is a pass offer.
  // The workflow sends "You're in" or "No worries" itself.
  if (only === "yes" || only === "no") {
    const open = await db.openQuestions(personId);
    const [question] = open;
    if (open.length === 1 && question?.kind === "offer") {
      const sent = await deps.signal(passWorkflowId(question.passId), "answer", [only === "yes"]);
      return sent ? "answered" : "too late";
    }
  }

  // ponytail: M4's Claude loop takes everything else (several texts, an ambiguous yes, a
  // follow-up answer, anything that isn't a quick reply). For now they are only marked read.
  return "for the model";
}
