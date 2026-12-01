// One turn of a member's agent: every unread text, read together (design 0001, section 6).
// The fast path first (stop, start, felt unsafe, a new member's YES, REPORT and BLOCK, a yes or no
// to the one open question), without Claude; everything else goes to the model step (M4).
// Everything is safe to repeat, because a turn that throws runs again from the same texts.

import {
  confirmsNumber,
  feelsUnsafe,
  passWorkflowId,
  readReply,
  type SignalName,
} from "@overlap/shared";
import type { Db } from "./db.ts";
import { alertUnsafe, reportTurn, reportUnsafe, reportWhileStopped } from "./safety.ts";
import { stopMember } from "./stop.ts";

export interface TurnDeps {
  db: Pick<
    Db,
    | "personStatus"
    | "openQuestions"
    | "openWork"
    | "setStopped"
    | "closeOpenWork"
    | "restart"
    | "saveReport"
    | "alertOwner"
    | "saveReply"
    | "reportForText"
    | "openReport"
    | "startReport"
    | "moveReport"
    | "closeReports"
    | "confirmNumber"
  >;
  signal: (workflowId: string, signal: SignalName, args: unknown[]) => Promise<boolean>;
  cancel: (workflowId: string) => Promise<void>;
  /**
   * The Claude turn (model.ts), for everything the fast path doesn't settle. Returns its log
   * line. Left out, the texts are only marked read.
   */
  model?: () => Promise<string>;
}

/** What the turn did. The object logs it as the turn's one line. */
export type TurnResult =
  | "no such person"
  | "stopped"
  | "restarted"
  | "ignored: member stopped"
  | "confirmed"
  | "ignored: not confirmed"
  | "felt unsafe"
  | "report"
  | "answered"
  | "too late"
  | "for the model"
  | `model: ${string}`;

export async function runTurn(
  personId: string,
  texts: string[],
  deps: TurnDeps,
  /** Each text's Twilio MessageSid, in the same order; keys what the turn writes. */
  sids: string[] = [],
): Promise<TurnResult> {
  const { db } = deps;
  const status = await db.personStatus(personId);
  if (!status) return "no such person";
  const replies = texts.map(readReply);
  const only = texts.length === 1 ? replies[0] : null;

  // Felt unsafe, anywhere in the turn: fixed words at once and a report for a person, before
  // anything else and without the model (decision 0029, item 4). A STOP in the same turn still
  // stops them, after the reply and before the owner's alert.
  const unsafe = texts.findIndex(feelsUnsafe);
  if (unsafe >= 0) {
    const sid = sids[unsafe] ?? `${personId}:${unsafe}`;
    await db.closeReports(personId); // an open REPORT conversation ends as it stands
    await reportUnsafe(personId, sid, deps, { reply: status !== "stopped" });
    const stopping = status !== "stopped" && replies.includes("stop");
    if (stopping) await stopMember(personId, deps);
    // The owner's alert last: if Twilio can't be reached it throws and the turn runs again,
    // and by then the reply is out and the stop is done.
    await alertUnsafe(personId, sid, deps);
    return stopping ? "stopped" : "felt unsafe";
  }

  // A stopped member's texts are kept but never act, except a start word (design 0001, section 6).
  if (status === "stopped") {
    if (only !== "start") {
      const saved = await reportWhileStopped(personId, replies, sids, deps);
      return saved ? "report" : "ignored: member stopped";
    }
    await db.restart(personId);
    return "restarted";
  }

  // STOP anywhere in the turn wins. No text from us for the STOP keyword: Twilio's Advanced
  // Opt-Out answers it and blocks sends itself (decision 0023). Other wording goes to the model,
  // whose stop_texts tool does send a goodbye.
  if (replies.includes("stop")) {
    await db.closeReports(personId);
    await stopMember(personId, deps);
    return "stopped";
  }

  // Signed up, number not confirmed (design 0004, section 7): a yes anywhere in the turn makes
  // them a member and sends the welcome. Anything else is kept and does nothing, REPORT and
  // BLOCK included: no reply to a number nobody has confirmed, and never the model. Felt unsafe
  // and STOP, above, still win.
  if (status === "pending") {
    const confirmed = texts.some(confirmsNumber) && (await db.confirmNumber(personId));
    return confirmed ? "confirmed" : "ignored: not confirmed";
  }

  // REPORT, BLOCK, or an answer to the question one of them asked: fixed words, never the model,
  // and before a bare yes or no, which here is an answer to that question (decision 0018).
  if (await reportTurn(personId, texts, replies, sids, deps)) return "report";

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

  // Everything else: several texts, an ambiguous yes, a follow-up answer, a question.
  return deps.model ? `model: ${await deps.model()}` : "for the model";
}
