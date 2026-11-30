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
  db: Pick<Db, "saveReport" | "saveReply" | "alertOwner">;
}

/**
 * Saves the report for a person, then the fixed reply, then the owner's alert, each once per
 * text. A stopped member gets the report but no text: they opted out, and the carrier blocks it
 * anyway (decision 0023).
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
  await alertUnsafe(personId, sid, deps);
}

/**
 * Tells a person today (decisions 0024, 0029): a log line that names the member, never their
 * words, and a text to the owner's phone that names nobody. After the member's own reply, so
 * trouble sending the alert can't hold up the emergency words; if it throws, the turn runs again
 * and the key keeps it to one text.
 */
async function alertUnsafe(
  personId: string,
  sid: string,
  deps: { db: Pick<Db, "alertOwner"> },
): Promise<void> {
  console.warn(`SAFETY: ${personId} said they feel unsafe; a person must follow up today`);
  const texted = await deps.db.alertOwner({
    body: copy.ownerAlertUnsafe(),
    key: `alert:unsafe:${sid}`,
  });
  if (!texted) console.warn("SAFETY: OWNER_ALERT_TO isn't set, so nobody was texted");
}

export interface ReportDeps {
  db: Pick<
    Db,
    "reportForText" | "openReport" | "startReport" | "moveReport" | "saveReply" | "alertOwner"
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
  const send = async (sid: string, kind: ReportKind, step: ReportStep | null) => {
    const bodies = reportReplies(kind, step);
    for (const [n, body] of bodies.entries()) {
      await db.saveReply({ personId, body, kind: "reply", key: `report:${sid}:${n}` });
    }
  };

  let handled = false;
  for (const [i, text] of texts.entries()) {
    const sid = sids[i] ?? `${personId}:${i}`;
    const done = await db.reportForText(personId, sid);
    if (done) {
      await send(sid, done.kind, done.step);
      // A run that died before the alert: this text is the one that picked "felt unsafe".
      if (done.kind === "felt_unsafe" && done.step === "who") {
        await alertUnsafe(personId, sid, deps);
      }
      handled = true;
      continue;
    }
    const word = words[i];
    // The words first: REPORT or BLOCK always opens a new report, even with one open (to start
    // over, or to block a second person). db.startReport closes the older one as it stands.
    if (word === "report" || word === "block") {
      const first = startReport(word);
      await db.startReport({ personId, kind: first.kind, step: first.step, sid });
      await send(sid, first.kind, first.step);
      handled = true;
      continue;
    }
    const open = await db.openReport(personId);
    if (!open) continue;
    const next = nextReportStep(open, text);
    await db.moveReport(open.id, { ...next, sid });
    await send(sid, next.kind, next.step);
    if (next.unsafe) await alertUnsafe(personId, sid, deps);
    handled = true;
  }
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
