// Stopping a member, in one place: STOP on the fast path (turn.ts) and "stop texting me" read by
// the model (the stop_texts tool) both come here, so they can't drift apart (design 0001,
// section 6, "Stopping").

import { passWorkflowId, requestWorkflowId } from "@overlap/shared";
import type { Db } from "./db.ts";

export interface StopDeps {
  db: Pick<Db, "setStopped" | "openWork" | "closeOpenWork">;
  cancel: (workflowId: string) => Promise<void>;
}

/**
 * The member is stopped first, so nothing else goes out; then each open workflow is cancelled;
 * then the rows are closed, so a retried turn still finds the workflows to cancel. Cancelling
 * one that already ended is fine.
 */
export async function stopMember(personId: string, deps: StopDeps): Promise<void> {
  await deps.db.setStopped(personId);
  const { passIds, requestIds } = await deps.db.openWork(personId);
  for (const id of passIds) await deps.cancel(passWorkflowId(id));
  for (const id of requestIds) await deps.cancel(requestWorkflowId(id));
  await deps.db.closeOpenWork(personId);
}
