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
    headers: { "content-type": "application/json" },
  });
});

test("a start that already happened counts as success", async () => {
  respond(409, '{"code":6,"details":[{"@type":"...WorkflowExecutionAlreadyStartedFailure"}]}');
  const start = { workflowId: "pass-1", workflowType: "PassWorkflow", taskQueue: "q", args: [] };
  expect(await startWorkflow(env, start)).toBe(false);
});

test("signal posts its args to the signal's route, with the key only when set", async () => {
  const f = respond(200);
  await signalWorkflow({ ...env, TEMPORAL_API_KEY: "k" }, "pass-1", "answer", [true]);
  expect(sent(f)).toMatchObject({
    url: `${BASE}/pass-1/signal/answer`,
    body: { input: [true] },
    headers: { authorization: "Bearer k" },
  });
});

test("cancel ignores a workflow the server can't find", async () => {
  const f = respond(404, '{"code":5,"details":[{"@type":"...errordetails.v1.NotFoundFailure"}]}');
  await cancelWorkflow(env, "pass-1");
  expect(sent(f)).toMatchObject({ url: `${BASE}/pass-1/cancel`, body: {} });
});

test("any other error throws with its status and body", async () => {
  respond(500, "boom");
  await expect(signalWorkflow(env, "pass-1", "approve")).rejects.toThrow("500 boom");
  respond(404, '{"details":[{"@type":"...errordetails.v1.NamespaceNotFoundFailure"}]}');
  await expect(cancelWorkflow(env, "pass-1")).rejects.toThrow("404");
});
