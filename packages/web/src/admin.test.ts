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

const refresh = vi.fn();
vi.mock("next/cache", () => ({ refresh }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const { adminCall } = await import("./admin.ts");
const { decidePass, handleReport, heldReply, login, logout, resolveReport } = await import(
  "./app/actions.ts"
);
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

// The inbox's buttons (S2.5).
const ID = "11111111-1111-4111-8111-111111111111";
const PLAN = "22222222-2222-4222-8222-222222222222";
const WHO = "33333333-3333-4333-8333-333333333333";
const none = new FormData();
const sent = () => agent.fetch.mock.calls.map(([r]) => `${r.method} ${new URL(r.url).pathname}`);

test("every button, called directly without the cookie, is refused before the agent", async () => {
  const about = new FormData();
  about.set("about", `${PLAN}:${WHO}`);
  for (const call of [
    () => decidePass(ID, "approve", "", none),
    () => heldReply(ID, "send", "", none),
    () => resolveReport(ID, "", about),
    () => handleReport(ID, "", none),
  ]) {
    await expect(call()).rejects.toThrow("Not logged in");
  }
  // Nor does a form that would be refused anyway get its refusal: the login comes first.
  await expect(resolveReport(ID, "", none)).rejects.toThrow("Not logged in");
  await expect(decidePass("../inbox", "approve", "", none)).rejects.toThrow("Not logged in");
  expect(agent.fetch).not.toHaveBeenCalled();
});

test("logged in, each button is one POST to its route, and the agent's refusal is shown", async () => {
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  refresh.mockClear();
  expect(await decidePass(ID, "reject", "", none)).toBe("");
  expect(await heldReply(ID, "discard", "", none)).toBe("");
  expect(refresh).toHaveBeenCalledTimes(2);

  const about = new FormData();
  about.set("about", `${PLAN}:${WHO}`);
  expect(await resolveReport(ID, "", about)).toBe("");
  expect(await agent.fetch.mock.calls[2]?.[0].json()).toEqual({ aboutPersonId: WHO, planId: PLAN });
  await expect(handleReport(ID, "", none)).rejects.toThrow("redirect /");
  expect(sent()).toEqual([
    `POST /admin/passes/${ID}/reject`,
    `POST /admin/replies/${ID}/discard`,
    `POST /admin/reports/${ID}/resolve`,
    `POST /admin/reports/${ID}/handled`,
  ]);

  agent.fetch.mockResolvedValueOnce(new Response("Already sent", { status: 409 }));
  expect(await heldReply(ID, "send", "", none)).toBe("Already sent");
});

test("arguments from the browser never shape the path", async () => {
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  expect(await decidePass("../inbox", "approve", "", none)).not.toBe("");
  expect(await decidePass(ID, "approve/../../x", "", none)).not.toBe("");
  expect(await heldReply(ID, "approve", "", none)).not.toBe("");
  expect(await resolveReport(ID, "", none)).toBe("Pick who it was about first.");
  expect(agent.fetch).not.toHaveBeenCalled();
});
