// The REPORT and BLOCK conversation as pure steps (decisions 0018, 0024; design 0004, section 5).
// The agent's fast path keeps the open report in Postgres and asks this what to do with each
// text, so the words and the order can't drift from the tests, and no model is involved.

import * as copy from "./copy.ts";

/** A report's category, `reports.kind` in Postgres. `block` asks to be kept apart from someone. */
export const REPORT_KINDS = [
  "uncomfortable",
  "harassment",
  "no_show",
  "felt_unsafe",
  "other",
  "block",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** The question the member hasn't answered yet; null once the conversation is over. */
export type ReportStep = "category" | "who";

/** What to save and send after one text. */
export interface ReportMove {
  kind: ReportKind;
  step: ReportStep | null;
  /** This text says who or what happened: save its sid as the report's details. */
  details: boolean;
  /** They picked "felt unsafe": the caller also alerts a person today (decision 0029). */
  unsafe: boolean;
  /** Texts to send, in order. */
  replies: string[];
  /**
   * They picked someone overlap introduced them to: the caller blocks the two at once, before
   * anyone reviews it (decision 0024, rule 2).
   */
  about?: { personId: string; planId: string };
}

/** Someone overlap introduced the member to, in the order the "who" question numbers them. */
export type IntroducedTo = copy.Introduced & { personId: string; planId: string };

/** The numbers in copy.reportCategory, in its order. */
const BY_NUMBER: ReportKind[] = ["uncomfortable", "harassment", "no_show", "felt_unsafe", "other"];

/**
 * The texts a report in this state was last sent. A function of the state alone, so a turn that
 * runs again can send them again under the same keys.
 */
export function reportReplies(
  kind: ReportKind,
  step: ReportStep | null,
  introduced: IntroducedTo[] = [],
): string[] {
  if (step === "category") return [copy.reportCategory()];
  if (step === null) return [copy.reportThanks()];
  if (kind === "block") return [copy.blockWho(introduced)];
  // "Felt unsafe" gets the emergency words first, exactly as the fast path sends them.
  const who = copy.reportWho(introduced);
  return kind === "felt_unsafe" ? [copy.feltUnsafe(), who] : [who];
}

const move = (
  kind: ReportKind,
  step: ReportStep | null,
  details: boolean,
  introduced: IntroducedTo[] = [],
): ReportMove => ({
  kind,
  step,
  details,
  unsafe: kind === "felt_unsafe" && step === "who",
  replies: reportReplies(kind, step, introduced),
});

/**
 * The whole message is REPORT or BLOCK (readReply): the report to open and the first question.
 * REPORT is 'other' until they pick: the column is never empty, and an unanswered REPORT still
 * reaches a person as one.
 */
export function startReport(word: "report" | "block", introduced: IntroducedTo[] = []): ReportMove {
  return word === "block"
    ? move("block", "who", false, introduced)
    : move("other", "category", false);
}

/**
 * The next step for a member's text while their report is open.
 *
 * A number picks the category and asks who. Anything else at the category question is taken as
 * their own account: filed as `other`, with this text as the details, and the conversation ends.
 * So one question is never asked twice and a text can't get stuck here.
 *
 * `introduced` is who the "who" question listed, in its order: a number from that list names
 * the person, and anything else is their own description for a person to read.
 */
export function nextReportStep(
  report: { kind: ReportKind; step: ReportStep },
  text: string,
  introduced: IntroducedTo[] = [],
): ReportMove {
  const number = Number(/^\s*#?(\d)[.)]?\s*$/.exec(text)?.[1]);
  if (report.step === "who") {
    const about = introduced[number - 1];
    if (!about) return move(report.kind, null, true);
    return {
      ...move(report.kind, null, false),
      about: { personId: about.personId, planId: about.planId },
    };
  }
  const picked = number <= 5 ? BY_NUMBER[number - 1] : undefined;
  return picked ? move(picked, "who", false, introduced) : move(report.kind, null, true);
}
