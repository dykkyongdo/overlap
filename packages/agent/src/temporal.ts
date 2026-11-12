// Temporal's HTTP API over fetch: the TypeScript client needs Node, so the Worker can't use it
// (research 11, section 1). Routes and shapes are from Temporal's openapiv3.yaml and the spike in
// research 13, section 1. Arguments go as plain JSON, which the workers read as they are.

import type { SignalName } from "@overlap/shared";

export interface TemporalEnv {
  TEMPORAL_URL: string;
  TEMPORAL_NAMESPACE: string;
  /** Temporal Cloud only; the local dev server needs none. */
  TEMPORAL_API_KEY?: string;
}

async function post(env: TemporalEnv, path: string, body: unknown): Promise<Response> {
  // Temporal Cloud answers 403 without the namespace header, even with a good key (research 13);
  // the dev server ignores it.
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "temporal-namespace": env.TEMPORAL_NAMESPACE,
  };
  if (env.TEMPORAL_API_KEY) headers.authorization = `Bearer ${env.TEMPORAL_API_KEY}`;
  const ns = encodeURIComponent(env.TEMPORAL_NAMESPACE);
  return fetch(`${env.TEMPORAL_URL}/api/v1/namespaces/${ns}/workflows/${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

/**
 * Starts a workflow once. A second start with the same id, running or finished, is refused by
 * the server (reject duplicate), so a retried start is safe. True if this call started it.
 */
export async function startWorkflow(
  env: TemporalEnv,
  start: { workflowId: string; workflowType: string; taskQueue: string; args: unknown[] },
): Promise<boolean> {
  const res = await post(env, encodeURIComponent(start.workflowId), {
    workflowType: { name: start.workflowType },
    taskQueue: { name: start.taskQueue },
    input: start.args,
    workflowIdReusePolicy: "WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE",
  });
  if (res.ok) return true;
  const text = await res.text();
  if (res.status === 409 && text.includes("WorkflowExecutionAlreadyStartedFailure")) return false;
  throw new Error(`Temporal start failed: ${res.status} ${text}`);
}

/**
 * Signals a running workflow. The server accepts any signal name, so names come from shared.
 * False if the workflow has finished or can't be found (404, as in cancel): too late, not an error.
 */
export async function signalWorkflow(
  env: TemporalEnv,
  workflowId: string,
  signal: SignalName,
  args: unknown[] = [],
): Promise<boolean> {
  const res = await post(env, `${encodeURIComponent(workflowId)}/signal/${signal}`, {
    input: args,
  });
  if (res.ok) return true;
  const text = await res.text();
  if (res.status === 404 && !text.includes("NamespaceNotFoundFailure")) return false;
  throw new Error(`Temporal signal ${signal} failed: ${res.status} ${text}`);
}

/**
 * Asks a workflow to cancel. The server answers 200 for one that already finished; one it can't
 * find (never started, or past retention) counts as done too, so stopping a member never fails.
 * Any 404 is "can't find it" except a missing namespace, which is a wrong setting and must show.
 */
export async function cancelWorkflow(env: TemporalEnv, workflowId: string): Promise<void> {
  const res = await post(env, `${encodeURIComponent(workflowId)}/cancel`, {});
  if (res.ok) return;
  const text = await res.text();
  if (res.status === 404 && !text.includes("NamespaceNotFoundFailure")) return;
  throw new Error(`Temporal cancel failed: ${res.status} ${text}`);
}
