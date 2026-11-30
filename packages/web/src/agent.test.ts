import { expect, test } from "vitest";
import { type AgentBinding, callAgent } from "./agent.ts";

function fake() {
  const seen: Request[] = [];
  const agent: AgentBinding = {
    fetch: async (request) => {
      seen.push(request);
      return new Response("ok");
    },
  };
  return { agent, seen };
}

test("a GET carries the path and, when given, the bearer token", async () => {
  const { agent, seen } = fake();
  await callAgent(agent, "/admin/inbox", { token: "t0k" });
  await callAgent(agent, "/admin/inbox");
  const [withToken, without] = seen;
  expect(new URL(withToken?.url ?? "").pathname).toBe("/admin/inbox");
  expect(withToken?.method).toBe("GET");
  expect(withToken?.headers.get("authorization")).toBe("Bearer t0k");
  expect(without?.headers.has("authorization")).toBe(false);
});

test("a POST sends its body as JSON", async () => {
  const { agent, seen } = fake();
  await callAgent(agent, "/admin/reports/x/resolve", {
    method: "POST",
    token: "t0k",
    body: { aboutPersonId: "p2" },
  });
  const [request] = seen;
  expect(request?.method).toBe("POST");
  expect(request?.headers.get("content-type")).toBe("application/json");
  expect(await request?.json()).toEqual({ aboutPersonId: "p2" });
});
