// "Felt unsafe" (decision 0029, item 4): fixed words at once, then a person the same day. The
// fast path (turn.ts) and the model's report_unsafe tool both come here, so the words and the
// report can't drift apart.

import { copy } from "@overlap/shared";
import type { Db } from "./db.ts";

export interface SafetyDeps {
  db: Pick<Db, "saveReport" | "saveReply">;
}

/**
 * Saves the report for a person, then the fixed reply, each once per text. The log line names
 * the member, never their words. A stopped member gets the report but no text: they opted out,
 * and the carrier blocks it anyway (decision 0023).
 */
export async function reportUnsafe(
  personId: string,
  sid: string,
  deps: SafetyDeps,
  opts: { reply: boolean },
): Promise<void> {
  await deps.db.saveReport({ personId, kind: "felt_unsafe", sid });
  // ponytail: a log line is the only alert in M4; a text or email to the person on duty comes
  // with real sending (M6), and the admin inbox lists open reports after that.
  console.warn(`SAFETY: ${personId} said they feel unsafe; a person must follow up today`);
  if (opts.reply) {
    await deps.db.saveReply({
      personId,
      body: copy.feltUnsafe(),
      kind: "reply",
      key: `unsafe:${sid}`,
    });
  }
}
