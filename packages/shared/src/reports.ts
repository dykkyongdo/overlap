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
}

/** The numbers in copy.reportCategory, in its order. */
const BY_NUMBER: ReportKind[] = ["uncomfortable", "harassment", "no_show", "felt_unsafe", "other"];

/** The whole message is REPORT or BLOCK (readReply): the report to open and the first question. */
export function startReport(word: "report" | "block"): ReportMove {
  return word === "block"
    ? { kind: "block", step: "who", details: false, unsafe: false, replies: [copy.blockWho()] }
    : // 'other' until they pick: the column is never empty, and an unanswered REPORT still
      // reaches a person as one.
      {
        kind: "other",
        step: "category",
        details: false,
        unsafe: false,
        replies: [copy.reportCategory()],
      };
}

/**
 * The next step for a member's text while their report is open.
 *
 * A number picks the category and asks who. Anything else at the category question is taken as
 * their own account: filed as `other`, with this text as the details, and the conversation ends.
 * So one question is never asked twice and a text can't get stuck here.
 */
export function nextReportStep(
  report: { kind: ReportKind; step: ReportStep },
  text: string,
): ReportMove {
  const done: ReportMove = {
    kind: report.kind,
    step: null,
    details: true,
    unsafe: false,
    replies: [copy.reportThanks()],
  };
  if (report.step === "who") return done;

  const picked = BY_NUMBER[Number(/^\s*#?([1-5])[.)]?\s*$/.exec(text)?.[1]) - 1];
  if (!picked) return done;
  const unsafe = picked === "felt_unsafe";
  return {
    kind: picked,
    step: "who",
    details: false,
    unsafe,
    // "Felt unsafe" gets the emergency words first, exactly as the fast path sends them.
    replies: unsafe ? [copy.feltUnsafe(), copy.reportWho()] : [copy.reportWho()],
  };
}
