import { afterEach, expect, test, vi } from "vitest";
import { cancelWorkflow, signalWorkflow, startWorkflow } from "./temporal.ts";

const env = { TEMPORAL_URL: "http://t", TEMPORAL_NAMESPACE: "default" };
const BASE = "http://t/api/v1/namespaces/default/workflows";

/** Stubs fetch with one response and returns the mock, to read back the request. */
const respond = (status: number, body = "{}") => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(body, { status }));
  vi.stubGlobal("fetch", f);
  return f;
};
const sent = (f: ReturnType<typeof respond>) => {
  const [url, init] = f.mock.calls[0] ?? [];
  return { url, body: JSON.parse(String(init?.body)), headers: init?.headers };
};

afterEach(() => vi.unstubAllGlobals());

test("start posts the type, queue and plain-JSON args, and rejects duplicate ids", async () => {
  const f = respond(200, '{"started":true}');
  const args = { workflowId: "pass-a b", workflowType: "PassWorkflow", taskQueue: "overlap" };
  expect(await startWorkflow(env, { ...args, args: ["a b"] })).toBe(true);
  expect(sent(f)).toEqual({
    url: `${BASE}/pass-a%20b`,
    body: {
      workflowType: { name: "PassWorkflow" },
      taskQueue: { name: "overlap" },
      input: ["a b"],
      workflowIdReusePolicy: "WORKFLOW_ID_REUSE_POLICY_REJECT_DUPLICATE",
    },
    headers: { "content-type": "application/json", "temporal-namespace": "default" },
  });
});

test("a start that already happened counts as success", async () => {
  respond(409, '{"code":6,"details":[{"@type":"...WorkflowExecutionAlreadyStartedFailure"}]}');
  const start = { workflowId: "pass-1", workflowType: "PassWorkflow", taskQueue: "q", args: [] };
  expect(await startWorkflow(env, start)).toBe(false);
  // Strict on purpose: any other 409 throws, so a start that didn't happen is never read as done.
  respond(409, '{"code":10,"message":"aborted"}');
  await expect(startWorkflow(env, start)).rejects.toThrow("409");
});

test("signal posts its args to the signal's route, with the key when set and the namespace", async () => {
  const f = respond(200);
  expect(await signalWorkflow({ ...env, TEMPORAL_API_KEY: "k" }, "pass-1", "answer", [true])).toBe(
    true,
  );
  expect(sent(f)).toMatchObject({
    url: `${BASE}/pass-1/signal/answer`,
    body: { input: [true] },
    headers: { authorization: "Bearer k", "temporal-namespace": "default" },
  });
});

test("a signal to a finished workflow is false, not an error", async () => {
  // The dev server's own body for a signal to a closed workflow (2026-11-11).
  respond(
    404,
    '{"code":5,"message":"workflow execution already completed","details":[{"@type":"type.googleapis.com/temporal.api.errordetails.v1.NotFoundFailure"}]}',
  );
  expect(await signalWorkflow(env, "pass-1", "answer", [true])).toBe(false);
});

test("cancel ignores a workflow the server can't find", async () => {
  // The dev server's own body for a missing workflow (2026-11-11).
  const f = respond(
    404,
    '{"code":5,"message":"workflow not found for ID: pass-1","details":[{"@type":"type.googleapis.com/temporal.api.errordetails.v1.NotFoundFailure"}]}',
  );
  await cancelWorkflow(env, "pass-1");
  expect(sent(f)).toMatchObject({ url: `${BASE}/pass-1/cancel`, body: {} });
  // A 404 worded any other way is still "gone".
  respond(404, "not found");
  await cancelWorkflow(env, "pass-1");
});

test("any other error throws with its status and body", async () => {
  respond(500, "boom");
  await expect(signalWorkflow(env, "pass-1", "approve")).rejects.toThrow("500 boom");
  respond(
    404,
    '{"code":5,"message":"Namespace nope is not found.","details":[{"@type":"type.googleapis.com/temporal.api.errordetails.v1.NamespaceNotFoundFailure","namespace":"nope"}]}',
  );
  await expect(cancelWorkflow(env, "pass-1")).rejects.toThrow("404");
});
