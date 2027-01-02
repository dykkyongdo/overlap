// One turn of a member's agent: every unread text, read together (design 0001, section 6).
// The fast path first (stop, start, felt unsafe, a new member's YES, REPORT and BLOCK, a yes or no
// to the one open question: a pass, an introduction, greeting or "still in?"), without Claude;
// everything else goes to the model step (M4).
// Everything is safe to repeat, because a turn that throws runs again from the same texts.

import {
  confirmsNumber,
  copy,
  feelsUnsafe,
  introWorkflowId,
  optionNumber,
  passWorkflowId,
  readReply,
  type SignalName,
  sessionWorkflowId,
} from "@overlap/shared";
import type { Db, OpenIntro, OpenQuestion } from "./db.ts";
import { alertUnsafe, reportTurn, reportUnsafe, reportWhileStopped } from "./safety.ts";
import { stopMember } from "./stop.ts";

export interface TurnDeps {
  db: Pick<
    Db,
    | "personStatus"
    | "openQuestions"
    | "openIntros"
    | "saveIntroAnswer"
    | "introducedTo"
    | "resolveReport"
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
    | "optionList"
    | "expireOptions"
    | "greeterTaken"
  >;
  signal: (workflowId: string, signal: SignalName, args: unknown[]) => Promise<boolean>;
  cancel: (workflowId: string) => Promise<void>;
  /**
   * The Claude turn (model.ts), for everything the fast path doesn't settle. Returns its log
   * line. Left out, the texts are only marked read.
   */
  model?: () => Promise<string>;
  /** A plan of theirs is read back and waiting for a yes (tools.ts, openDraft). */
  planOpen?: boolean;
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

  // A digit picks an option from the newest list sent at once (design 0005, section 6).
  // Which digit counts is decided in three places: optionList (db.ts), the list's time
  // (timeOptions, called by offer_options in tools.ts) and pickOption below.
  if (texts.length === 1) {
    const n = optionNumber(texts[0] ?? "");
    if (n && (await pickOption(personId, n, sids, deps))) return "answered";
  }

  // A bare yes or no counts only when exactly one question is open: a pass offer, an
  // introduction, greeting or "still in?" (design 0006, section 6). The pass workflow sends
  // "You're in" or "No worries" itself. A plan of theirs waiting for a yes is a question too, so
  // the model reads the yes: it may be the plan's, not the offer's.
  if ((only === "yes" || only === "no") && !deps.planOpen) {
    const yes = only === "yes";
    const [open, intros] = await Promise.all([db.openQuestions(personId), db.openIntros(personId)]);
    const [question] = open;
    const [intro] = intros;
    if (open.length === 1 && intros.length === 0 && question?.kind === "offer") {
      const sent = await deps.signal(passWorkflowId(question.passId), "answer", [yes]);
      return sent ? "answered" : "too late";
    }
    if (
      open.length === 1 &&
      intros.length === 0 &&
      (question?.kind === "greeter" || question?.kind === "still_in")
    ) {
      return (await answerSession(personId, question, yes, deps)) ? "answered" : "too late";
    }
    if (open.length === 0 && intros.length === 1 && intro) {
      return (await answerIntro(personId, intro, yes, deps)) ? "answered" : "too late";
    }
  }

  // Everything else: several texts, an ambiguous yes, a follow-up answer, a question.
  return deps.model ? `model: ${await deps.model()}` : "for the model";
}

/**
 * Option `n` of the newest list: the others in the list end quietly (cancelled, then expired),
 * then its workflow hears yes and sends "You're in". False if that list has no option `n` still
 * `sent`, or the member has texted since the list (optionList), so the digit goes to the model as
 * any text does: a "2" answering something else never books a plan. The signal is last, so a turn
 * that throws before it finds option `n` still open when it runs again, and cancelling and
 * expiring twice change nothing; once the signal is heard there is nothing left to fail.
 * ponytail: a retried turn whose inbox has grown (["2", "hi"]) goes to the model, after a first
 * run that may have ended the other options already. Rare, and the model sees what is still open.
 */
async function pickOption(
  personId: string,
  n: number,
  sids: string[],
  deps: TurnDeps,
): Promise<boolean> {
  const list = await deps.db.optionList(personId, sids);
  const picked = list.find((o) => o.optionNo === n && o.status === "sent");
  if (!picked) return false;
  const others = list.filter((o) => o.id !== picked.id && o.status === "sent").map((o) => o.id);
  for (const id of others) await deps.cancel(passWorkflowId(id));
  await deps.db.expireOptions(personId, others);
  // Too late (the plan has started): the model hears the digit instead. The others are ended
  // already; ponytail: rare, as an option ends when its plan starts.
  return deps.signal(passWorkflowId(picked.id), "answer", [true]);
}

/**
 * A yes or no to an introduction (design 0004, section 8), from the fast path or the model's
 * answer_intro. The workflow hears it first; a yes then gets one fixed line, because the
 * workflow says nothing until both have answered, and a no gets the workflow's own. The answer
 * is saved last, which closes the question: a turn that runs again before that does it all
 * again, and the signal, the keyed text and the save are each safe to repeat. False if the
 * workflow is no longer listening.
 */
export async function answerIntro(
  personId: string,
  intro: Pick<OpenIntro, "introId" | "side">,
  yes: boolean,
  deps: { db: Pick<Db, "saveReply" | "saveIntroAnswer">; signal: TurnDeps["signal"] },
): Promise<boolean> {
  const { introId, side } = intro;
  if (!(await deps.signal(introWorkflowId(introId), "introAnswer", [side, yes]))) return false;
  if (yes) {
    await deps.db.saveReply({
      personId,
      body: copy.introYes(),
      kind: "reply",
      key: `intro:${introId}:${side}:yes`,
    });
  }
  await deps.db.saveIntroAnswer(introId, side, yes);
  return true;
}

/**
 * A yes or no to greeting a hosted session or to "still in?" (design 0006, section 6), from the
 * fast path or the model's answer_greeter and answer_still_in. The session's workflow records it
 * (a still-in no lets the place go) and a greeter's yes gets the names from it; every other answer
 * gets one fixed line here, keyed, so a turn that runs again sends it once. A yes to greeting
 * when someone else already said yes is told so. False if the workflow is no longer listening.
 * ponytail: two yeses within the second before the workflow records the first: the one it doesn't
 * pick hears nothing. And the signal goes before the line, so a save that throws after the
 * workflow recorded the answer loses the line on the rerun; a lost line beats a wrong one.
 */
export async function answerSession(
  personId: string,
  question: Pick<OpenQuestion, "passId" | "planId" | "kind">,
  yes: boolean,
  deps: { db: Pick<Db, "saveReply" | "greeterTaken">; signal: TurnDeps["signal"] },
): Promise<boolean> {
  const { passId, planId, kind } = question;
  const greeter = kind === "greeter";
  // A yes after someone else took greeting is still heard: the session keeps it as the backup,
  // should the greeter drop out before 6 pm.
  const signal = greeter ? "greeterAnswer" : "stillInAnswer";
  if (!(await deps.signal(sessionWorkflowId(planId), signal, [passId, yes]))) return false;
  let body: string | null;
  if (!greeter) body = yes ? copy.stillInYes() : copy.stillInNo();
  else if (!yes) body = copy.greeterNo();
  else body = (await deps.db.greeterTaken(planId, passId)) ? copy.greeterTaken() : null;
  // Keyed on the pass, not the answer: the session keeps the first answer, so the text does too.
  if (body)
    await deps.db.saveReply({ personId, body, kind: "reply", key: `answer:${kind}:${passId}` });
  return true;
}
