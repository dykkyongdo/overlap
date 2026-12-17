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

const { adminCall, sharedPlanCall } = await import("./admin.ts");
const {
  addPlan,
  addSeries,
  addSource,
  decidePass,
  handleReport,
  heldReply,
  login,
  logout,
  planOff,
  resolveReport,
  seriesAction,
  sourceAction,
} = await import("./app/actions.ts");
const { instantOf } = await import("./app/format.ts");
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

// The catalogue's pages (slice 3, F1.5).
const fields = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
};
const PLAN_FORM = {
  title: "Board games",
  startsAt: "2026-12-05T19:00",
  venue: "The Cafe",
  meetPoint: "By the door",
  city: "Toronto",
  timezone: "America/Toronto",
  price: "12.50",
  capacity: "",
  tags: "games, , indoors",
  description: "",
};

test("a form's clock time is read in its zone, on both sides of the clock change", () => {
  // Toronto, whose winter and summer offsets every version of the zone data agrees on.
  expect(instantOf("2026-12-05T19:00", "America/Toronto")).toBe("2026-12-06T00:00:00.000Z");
  expect(instantOf("2026-07-05T19:00", "America/Toronto")).toBe("2026-07-05T23:00:00.000Z");
  expect(instantOf("2026-12-05T19:00", "UTC")).toBe("2026-12-05T19:00:00.000Z");
  expect(instantOf("2026-12-05T19:00", "Mars/Olympus")).toBeNull();
  expect(instantOf("tomorrow", "UTC")).toBeNull();
  expect(instantOf("2026-13-45T19:00", "UTC")).toBeNull();
  // Neither is rolled forward into a time nobody typed: a date that doesn't exist, and the hour
  // Toronto's clocks skip in spring. The hour they repeat in the fall is the first of the two.
  expect(instantOf("2026-02-30T10:00", "America/Toronto")).toBeNull();
  expect(instantOf("2026-03-08T02:30", "America/Toronto")).toBeNull();
  expect(instantOf("2026-11-01T01:30", "America/Toronto")).toBe("2026-11-01T05:30:00.000Z");
});

test("the catalogue's actions, called directly without the cookie, are refused before the agent", async () => {
  for (const call of [
    () => sourceAction(ID, "approve", "", none),
    () => planOff(ID, "", none),
    () => addSource("", none),
    () => addPlan("", fields(PLAN_FORM)),
    () => addPlan("", none), // would be refused anyway; the login still comes first
  ]) {
    await expect(call()).rejects.toThrow("Not logged in");
  }
  expect(agent.fetch).not.toHaveBeenCalled();
});

test("logged in: a source is added, approved and switched off; a plan is added with its offset", async () => {
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  const source = { name: "Luma", url: "https://example.com/a.ics", city: "Vancouver" };
  expect(await addSource("", fields({ ...source, timezone: "America/Vancouver" }))).toBe("");
  expect(await sourceAction(ID, "approve", "", none)).toBe("");
  expect(await sourceAction(ID, "delete", "", none)).not.toBe("");
  expect(await planOff("../sources", "", none)).not.toBe("");

  agent.fetch.mockResolvedValueOnce(Response.json({ off: true, closed: 1, saidYesMeanwhile: 2 }));
  expect(await planOff(ID, "", none)).toMatch(/^Off\. 2 said yes/);

  expect(await addPlan("", fields(PLAN_FORM))).toBe("");
  expect(sent()).toEqual([
    "POST /admin/sources",
    `POST /admin/sources/${ID}/approve`,
    `POST /admin/plans/${ID}/off`,
    "POST /admin/plans",
  ]);
  expect(await agent.fetch.mock.calls[3]?.[0].json()).toEqual({
    title: "Board games",
    description: "",
    tags: ["games", "indoors"],
    city: "Toronto",
    timezone: "America/Toronto",
    venue: "The Cafe",
    meetPoint: "By the door",
    startsAt: "2026-12-06T00:00:00.000Z",
    endsAt: null,
    capacity: null,
    priceCents: 1250,
  });
});

test("a plan form the agent would misread is stopped here, and its refusals are shown", async () => {
  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  expect(await addPlan("", fields({ ...PLAN_FORM, startsAt: "" }))).toMatch(/times/);
  expect(await addPlan("", fields({ ...PLAN_FORM, endsAt: "later" }))).toMatch(/times/);
  expect(await addPlan("", fields({ ...PLAN_FORM, timezone: "Mars/Olympus" }))).toMatch(/times/);
  // "free" would reach the agent as null, which means "price not known".
  expect(await addPlan("", fields({ ...PLAN_FORM, price: "free" }))).toMatch(/numbers/);
  expect(await addPlan("", fields({ ...PLAN_FORM, capacity: "Infinity" }))).toMatch(/numbers/);
  expect(agent.fetch).not.toHaveBeenCalled();

  // A capacity that isn't whole goes to the agent as typed, for it to refuse; it isn't rounded.
  await addPlan("", fields({ ...PLAN_FORM, capacity: "2.5" }));
  expect(await agent.fetch.mock.calls[0]?.[0].json()).toMatchObject({ capacity: 2.5 });

  agent.fetch.mockResolvedValueOnce(new Response("venue is needed", { status: 400 }));
  expect(await addPlan("", fields(PLAN_FORM))).toBe("venue is needed");
});

test("a forwarded link reaches the share route only, and only with a token's shape", async () => {
  for (const bad of [
    "../inbox",
    "..%2Finbox",
    "short",
    `${"A".repeat(22)}/x`,
    `${"A".repeat(23)}`,
  ]) {
    expect(await sharedPlanCall(bad)).toBeNull();
  }
  expect(agent.fetch).not.toHaveBeenCalled();

  // No login needed: a friend who was sent the link has none.
  const token = "Ab-_0123456789xyzXYZab";
  await sharedPlanCall(token);
  const sent = agent.fetch.mock.calls[0]?.[0];
  expect([sent?.method, new URL(sent?.url ?? "").pathname]).toEqual([
    "GET",
    `/admin/share/${token}`,
  ]);
  expect(sent?.headers.get("authorization")).toBe("Bearer secret");
});

const SERIES_FORM = {
  title: "Thursday run + coffee",
  weekday: "4",
  startsAt: "18:30",
  minutes: "90",
  capacity: "8",
  venue: "Kits Beach",
  meetPoint: "the pool steps",
  city: "Vancouver",
  timezone: "America/Vancouver",
  tags: "run, coffee",
  description: "",
};

test("series: refused without the cookie; logged in, added as the agent expects, then paused", async () => {
  for (const call of [
    () => seriesAction(ID, "pause", "", none),
    () => addSeries("", fields(SERIES_FORM)),
  ]) {
    await expect(call()).rejects.toThrow("Not logged in");
  }
  expect(agent.fetch).not.toHaveBeenCalled();

  jar.set(COOKIE, await sessionCookie("secret", new Date()));
  expect(await addSeries("", fields(SERIES_FORM))).toBe("");
  expect(await agent.fetch.mock.calls[0]?.[0].json()).toEqual({
    title: "Thursday run + coffee",
    description: "",
    tags: ["run", "coffee"],
    city: "Vancouver",
    timezone: "America/Vancouver",
    venue: "Kits Beach",
    meetPoint: "the pool steps",
    weekday: 4,
    startsAt: "18:30",
    minutes: 90,
    capacity: 8,
  });
  for (const verb of ["pause", "resume", "end"]) {
    expect(await seriesAction(ID, verb, "", none)).toBe("");
  }
  expect(await seriesAction(ID, "delete", "", none)).not.toBe("");
  expect(await seriesAction("../plans", "pause", "", none)).not.toBe("");
  expect(sent()).toEqual([
    "POST /admin/series",
    `POST /admin/series/${ID}/pause`,
    `POST /admin/series/${ID}/resume`,
    `POST /admin/series/${ID}/end`,
  ]);

  agent.fetch.mockResolvedValueOnce(new Response("This series is ended", { status: 409 }));
  expect(await seriesAction(ID, "resume", "", none)).toBe("This series is ended");
});
