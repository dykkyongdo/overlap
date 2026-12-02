// "Felt unsafe" (decision 0029, item 4): fixed words at once, then a person the same day. The
// fast path (turn.ts) and the model's report_unsafe tool both come here, so the words and the
// report can't drift apart.

import {
  copy,
  nextReportStep,
  type QuickReply,
  type ReportKind,
  type ReportStep,
  reportReplies,
  startReport,
} from "@overlap/shared";
import type { Db } from "./db.ts";

export interface SafetyDeps {
  db: Pick<Db, "saveReport" | "saveReply">;
}

/**
 * Saves the report for a person, then the fixed reply, each once per text. A stopped member
 * gets the report but no text: they opted out, and the carrier blocks it anyway (decision 0023).
 * The caller then calls alertUnsafe, last: it can throw, and nothing else should wait on it.
 */
export async function reportUnsafe(
  personId: string,
  sid: string,
  deps: SafetyDeps,
  opts: { reply: boolean },
): Promise<void> {
  await deps.db.saveReport({ personId, kind: "felt_unsafe", sid });
  if (opts.reply) {
    await deps.db.saveReply({
      personId,
      body: copy.feltUnsafe(),
      kind: "reply",
      key: `unsafe:${sid}`,
    });
  }
}

/**
 * Tells a person today (decisions 0024, 0029): a log line that names the member, never their
 * words, and a text to the owner's phone that names nobody.
 *
 * Always the last thing a caller does: after the member's own reply and after a STOP in the same
 * turn. If Twilio can't be reached it throws, so the turn runs again and sends it; everything
 * before it is already done and keyed, and `about` keeps it to one text per report (the text's
 * sid on the fast path, the report's id in a REPORT conversation).
 */
export async function alertUnsafe(
  personId: string,
  about: string,
  deps: { db: Pick<Db, "alertOwner"> },
): Promise<void> {
  console.warn(`SAFETY: ${personId} said they feel unsafe; a person must follow up today`);
  const texted = await deps.db.alertOwner({
    body: copy.ownerAlertUnsafe(),
    key: `alert:unsafe:${about}`,
  });
  if (!texted) console.warn("SAFETY: OWNER_ALERT_TO isn't set, so nobody was texted");
}

export interface ReportDeps {
  db: Pick<
    Db,
    | "reportForText"
    | "openReport"
    | "startReport"
    | "moveReport"
    | "introducedTo"
    | "resolveReport"
    | "saveReply"
    | "alertOwner"
  >;
}

/**
 * REPORT and BLOCK (decision 0018; design 0004, section 5): a fixed conversation kept in
 * Postgres, with no model, so it works when Claude is down. True if any of the turn's texts
 * belonged to it; the turn then ends there.
 *
 * Each text is applied once: the step and the text's sid are written together, and a text whose
 * sid a report already holds only has its replies sent again, which their keys make harmless.
 *
 * The "who" question lists anyone overlap introduced them to by first name. A number from that
 * list blocks the two at once, before anyone reviews it (decision 0024, rule 2); the report
 * still reaches a person, and the other member is told nothing.
 *
 * ponytail: a turn with a report in it belongs to the report, so an unrelated text that lands
 * in the same turn goes unanswered. Turns start within a second of a text, so two texts sharing
 * one is rare; split the turn's texts if a member is ever missed this way.
 */
export async function reportTurn(
  personId: string,
  texts: string[],
  words: (QuickReply | null)[],
  sids: string[],
  deps: ReportDeps,
): Promise<boolean> {
  const { db } = deps;
  const introducedFor = async (step: ReportStep | null, reportId: string) =>
    step === "who" ? db.introducedTo(reportId) : [];
  const send = async (sid: string, report: string, kind: ReportKind, step: ReportStep | null) => {
    const bodies = reportReplies(kind, step, await introducedFor(step, report));
    for (const [n, body] of bodies.entries()) {
      await db.saveReply({ personId, body, kind: "reply", key: `report:${sid}:${n}` });
    }
  };

  let handled = false;
  let unsafeReport: string | undefined;
  for (const [i, text] of texts.entries()) {
    const sid = sids[i] ?? `${personId}:${i}`;
    const done = await db.reportForText(personId, sid);
    if (done) {
      await send(sid, done.id, done.kind, done.step);
      // A run that died before the alert. Keyed by the report, not the text: the text that
      // opened it and the one that picked "felt unsafe" both land here on a retry.
      if (done.kind === "felt_unsafe" && done.step === "who") unsafeReport = done.id;
      handled = true;
      continue;
    }
    const word = words[i];
    // The words first: REPORT or BLOCK always opens a new report, even with one open (to start
    // over, or to block a second person). db.startReport closes the older one as it stands.
    if (word === "report" || word === "block") {
      const first = startReport(word);
      const id = await db.startReport({ personId, kind: first.kind, step: first.step, sid });
      await send(sid, id, first.kind, first.step);
      handled = true;
      continue;
    }
    const open = await db.openReport(personId);
    if (!open) continue;
    const next = nextReportStep(open, text, await introducedFor(open.step, open.id));
    if (next.about) {
      // Before the step moves: a run that dies here blocks again on the retry, which changes
      // nothing. Refused only if a person got to the report first; theirs stands.
      const result = await db.resolveReport(open.id, next.about.personId, next.about.planId);
      console.log(`report ${open.id}: picked from the introductions, ${result}`);
    }
    await db.moveReport(open.id, { ...next, sid });
    await send(sid, open.id, next.kind, next.step);
    if (next.unsafe) unsafeReport = open.id;
    handled = true;
  }
  // Last, so every text of the turn is answered before anything that can throw.
  if (unsafeReport) await alertUnsafe(personId, unsafeReport, deps);
  return handled;
}

/**
 * REPORT or BLOCK from a member who stopped: the report is saved for a person with no question
 * asked, since they opted out of texts and the carrier blocks them anyway (decision 0023).
 */
export async function reportWhileStopped(
  personId: string,
  words: (QuickReply | null)[],
  sids: string[],
  deps: { db: Pick<Db, "reportForText" | "startReport"> },
): Promise<boolean> {
  let saved = false;
  for (const [i, word] of words.entries()) {
    if (word !== "report" && word !== "block") continue;
    const sid = sids[i] ?? `${personId}:${i}`;
    if (!(await deps.db.reportForText(personId, sid))) {
      await deps.db.startReport({ personId, kind: startReport(word).kind, step: null, sid });
    }
    saved = true;
  }
  return saved;
}
