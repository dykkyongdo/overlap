// Server Actions can be POSTed to directly (CLAUDE.md, rule 5), so these call them as such: no
// page, only whatever cookie the request carries.

import { beforeEach, expect, test, vi } from "vitest";
import { sessionCookie } from "./session.ts";

const jar = new Map<string, string>();
const agent = { fetch: vi.fn(async (_: Request) => Response.json({ reports: [] })) };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => ({ env: { ADMIN_TOKEN: "secret", AGENT: agent } }),
}));

const { adminCall } = await import("./admin.ts");
const { login } = await import("./app/actions.ts");
const COOKIE = "__Host-overlap-admin";

beforeEach(() => {
  jar.clear();
  agent.fetch.mockClear();
});

test("without the cookie, nothing reaches the agent", async () => {
  await expect(adminCall("/admin/inbox")).rejects.toThrow("Not logged in");
  jar.set(COOKIE, await sessionCookie("guessed", new Date()));
  await expect(adminCall("/admin/inbox")).rejects.toThrow("Not logged in");
  expect(agent.fetch).not.toHaveBeenCalled();
});

test("a wrong token sets no cookie; the right one does, and then calls carry the token", async () => {
  const form = (token: string) => {
    const f = new FormData();
    f.set("token", token);
    return f;
  };
  expect(await login("", form("nope"))).toBe("That isn't the admin token.");
  expect(jar.size).toBe(0);

  expect(await login("", form("secret"))).toBe("");
  expect(jar.get(COOKIE)).toMatch(/^\d+\.[0-9a-f]{64}$/);

  await adminCall("/admin/inbox");
  const sent = agent.fetch.mock.calls[0]?.[0];
  expect(sent?.headers.get("authorization")).toBe("Bearer secret");
  expect(new URL(sent?.url ?? "").pathname).toBe("/admin/inbox");
});
