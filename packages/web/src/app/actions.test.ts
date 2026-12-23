import { beforeEach, expect, test, vi } from "vitest";
import { COOKIE, sessionCookie } from "../session.ts";

const agent = { fetch: vi.fn(async (_: Request) => new Response("approve sent")) };
const jar = new Map<string, string>();
const refresh = vi.fn();
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: { ADMIN_TOKEN: "secret", AGENT: agent } }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/cache", () => ({ refresh }));

const { approvePasses } = await import("./actions.ts");
const IDS = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
const run = (ids: string[]) => approvePasses(ids, "", new FormData());
const asked = () => agent.fetch.mock.calls.map(([r]) => `${r.method} ${new URL(r.url).pathname}`);

beforeEach(async () => {
  agent.fetch.mockClear();
  refresh.mockClear();
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
});

test("approve all approves each pass on the page", async () => {
  expect(await run(IDS)).toBe("");
  expect(asked()).toEqual(IDS.map((id) => `POST /admin/passes/${id}/approve`));
  expect(refresh).toHaveBeenCalled();
});

test("one already decided doesn't stop the rest, and the owner is told", async () => {
  agent.fetch.mockResolvedValueOnce(new Response("Already expired", { status: 409 }));
  expect(await run(IDS)).toBe("Approved 2 of 3. Already expired");
  expect(asked()).toHaveLength(3);
});

test("Temporal or the agent not answering stops it, and the page shows what went", async () => {
  agent.fetch.mockResolvedValueOnce(new Response("ok"));
  agent.fetch.mockResolvedValueOnce(new Response("Temporal didn't answer.", { status: 502 }));
  expect(await run(IDS)).toBe("Approved 1 of 3. Temporal didn't answer.");
  expect(asked()).toHaveLength(2);
  agent.fetch.mockRejectedValueOnce(new Error("unreachable"));
  expect(await run(IDS)).toBe("Approved 0 of 3. The agent answered nothing.");
  expect(refresh).toHaveBeenCalledTimes(2);
});

test("no login, or an id that isn't one, reaches no agent route", async () => {
  expect(await run([IDS[0] ?? "", "../inbox"])).toContain("isn't something");
  jar.clear();
  await expect(run(IDS)).rejects.toThrow("Not logged in");
  expect(agent.fetch).not.toHaveBeenCalled();
});
