// Server Actions can be POSTed to directly (CLAUDE.md, rule 5), so these call them as such: no
// page, only whatever cookie the request carries.

import { beforeEach, expect, test, vi } from "vitest";
import { sessionCookie } from "./session.ts";

const jar = new Map<string, string>();
const flags = new Map<string, unknown>();
const agent = { fetch: vi.fn(async (_: Request) => Response.json({ reports: [] })) };

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: unknown) => {
      jar.set(name, value);
      flags.set(name, options);
    },
  }),
}));
vi.mock("@opennextjs/cloudflare", () => ({
  // Ends in a newline, as a secret piped in from `k` can.
  getCloudflareContext: async () => ({ env: { ADMIN_TOKEN: "secret\n", AGENT: agent } }),
}));

const { adminCall } = await import("./admin.ts");
const { login, logout } = await import("./app/actions.ts");
const COOKIE = "__Host-overlap-admin";

beforeEach(() => {
  jar.clear();
  flags.clear();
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
  // Without any one of these, a browser drops a __Host- cookie and the login silently fails.
  const kept = { httpOnly: true, secure: true, sameSite: "strict", path: "/" };
  expect(flags.get(COOKIE)).toEqual({ ...kept, maxAge: 7 * 86_400 });

  await adminCall("/admin/inbox");
  const sent = agent.fetch.mock.calls[0]?.[0];
  expect(sent?.headers.get("authorization")).toBe("Bearer secret");
  expect(new URL(sent?.url ?? "").pathname).toBe("/admin/inbox");
});

test("logout clears the cookie with the flags that let the browser drop it", async () => {
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  await logout();
  expect(jar.get(COOKIE)).toBe("");
  expect(flags.get(COOKIE)).toEqual({
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  await expect(adminCall("/admin/inbox")).rejects.toThrow("Not logged in");
});
