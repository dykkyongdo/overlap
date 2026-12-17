import { CONSENT_WORDING, copy, type SignUp } from "@overlap/shared";
import { expect, test, vi } from "vitest";
import { inboxRoutes } from "./admin.ts";
import type { Db } from "./db.ts";
import { type Deps, handle } from "./inbound.ts";
import { verifyTurnstile } from "./signup.ts";

const URL_ = "http://localhost:8787/twilio/inbound";
const TOKEN = "made-up";
const ADMIN = "owner-made-up-token";

/** Twilio's signature: HMAC-SHA1 of the URL plus sorted name+value pairs, Base64. */
async function sign(params: Record<string, string>) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(TOKEN),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const data =
    URL_ +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join("");
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return btoa(String.fromCharCode(...mac));
}

async function post(params: Record<string, string>, signature?: string) {
  const headers = { "x-twilio-signature": signature ?? (await sign(params)) };
  return new Request(URL_, { method: "POST", headers, body: new URLSearchParams(params) });
}

/** A fake database whose one pass starts at `passStatus` and moves as claimPass moves it. */
function deps(person?: { id: string }, passStatus?: string) {
  let status = passStatus;
  const db = {
    findPersonByPhone: vi.fn(async () => person),
    saveInbound: vi.fn(async () => {}),
    passStatus: vi.fn(async () => status),
    claimPass: vi.fn(async (_id: string, to: string) => {
      if (status !== "suggested") return false;
      status = to;
      return true;
    }),
    unclaimPass: vi.fn(async (_id: string, from: string) => {
      if (status === from) status = "suggested";
    }),
    // An introduction's decision is its own pair of calls; one test below uses them.
    introStatus: vi.fn(async () => (status === "suggested" ? "approved" : status)),
    claimIntro: vi.fn(async () => true),
    unclaimIntro: vi.fn(async () => {}),
    status: () => status,
    setStopped: vi.fn(async () => {}),
    openWork: vi.fn(async () => ({ passIds: ["a"], requestIds: [] })),
    closeOpenWork: vi.fn(async () => {}),
    restart: vi.fn(async () => {}),
  };
  const deliver = vi.fn(async () => {});
  const signal = vi.fn(async () => true);
  const cancel = vi.fn(async () => {});
  const d: Deps = {
    authToken: TOKEN,
    adminToken: ADMIN,
    db: () => db as unknown as Db,
    deliver,
    human: async () => true,
    signal,
    cancel,
  };
  return { d, db, deliver, signal, cancel };
}

const sms = { From: "+16045550100", To: "+16045550199", Body: "yes!", MessageSid: "SM1" };

test("a bad signature is 403 and touches nothing", async () => {
  const { d, db, deliver } = deps({ id: "p1" });
  const res = await handle(await post(sms, "bm9wZQ=="), d);
  expect(res.status).toBe(403);
  expect(db.findPersonByPhone).not.toHaveBeenCalled();
  expect(deliver).not.toHaveBeenCalled();
});

test("an unknown number gets empty TwiML and nothing is stored or delivered", async () => {
  const { d, db, deliver } = deps(undefined);
  const res = await handle(await post(sms), d);
  expect([res.status, await res.text()]).toEqual([200, "<Response/>"]);
  expect(db.saveInbound).not.toHaveBeenCalled();
  expect(deliver).not.toHaveBeenCalled();
});

test("a member's text is stored once by its sid and delivered to their object", async () => {
  const { d, db, deliver } = deps({ id: "p1" });
  const res = await handle(await post(sms), d);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("text/xml");
  expect(db.saveInbound).toHaveBeenCalledWith({
    personId: "p1",
    phone: "+16045550100",
    body: "yes!",
    sid: "SM1",
    key: "in:SM1",
  });
  expect(deliver).toHaveBeenCalledWith("p1", { sid: "SM1", body: "yes!" });
});

test("a repeated sid is delivered again: the object dedupes, not the webhook", async () => {
  const { d, deliver } = deps({ id: "p1" });
  await handle(await post(sms), d);
  await handle(await post(sms), d);
  expect(deliver).toHaveBeenCalledTimes(2);
});

test("a failed deliver rejects after the text is saved, so Twilio retries", async () => {
  const { d, db, deliver } = deps({ id: "p1" });
  const down = new Error("object unreachable");
  deliver.mockRejectedValueOnce(down);
  await expect(handle(await post(sms), d)).rejects.toBe(down);
  expect(db.saveInbound).toHaveBeenCalledOnce();
  expect(db.saveInbound.mock.invocationCallOrder[0]).toBeLessThan(
    deliver.mock.invocationCallOrder[0] ?? 0,
  );
});

test("an opt-out Twilio matched stops or restarts them here, and never reaches the turn", async () => {
  const stop = deps({ id: "p1" });
  await handle(await post({ ...sms, Body: "ARRET", OptOutType: "STOP" }), stop.d);
  expect(stop.db.saveInbound).toHaveBeenCalledOnce();
  expect(stop.db.setStopped).toHaveBeenCalledWith("p1");
  expect(stop.cancel).toHaveBeenCalledWith("pass-a");
  expect(stop.deliver).not.toHaveBeenCalled();

  const start = deps({ id: "p1" });
  await handle(await post({ ...sms, Body: "START", OptOutType: "START" }), start.d);
  expect(start.db.restart).toHaveBeenCalledWith("p1");
  expect(start.deliver).not.toHaveBeenCalled();

  const help = deps({ id: "p1" });
  await handle(await post({ ...sms, Body: "HELP", OptOutType: "HELP" }), help.d);
  expect(
    [help.db.setStopped, help.db.restart, help.deliver].map((f) => f.mock.calls.length),
  ).toEqual([0, 0, 0]);
});

test("anything but POST /twilio/inbound is 404", async () => {
  const { d } = deps();
  expect((await handle(new Request(URL_), d)).status).toBe(404);
  expect((await handle(new Request("http://localhost/x", { method: "POST" }), d)).status).toBe(404);
});

const PASS = "00000000-0000-4000-8000-000000000003";
const decide = (action: string, token: string | null = ADMIN, id = PASS) =>
  new Request(`http://localhost:8787/admin/passes/${id}/${action}`, {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

test("approve and reject each send their signal to the pass's workflow, and answer 202", async () => {
  for (const action of ["approve", "reject"] as const) {
    const { d, signal } = deps(undefined, "suggested");
    const res = await handle(decide(action), d);
    expect(res.status).toBe(202);
    expect(signal).toHaveBeenCalledWith(`pass-${PASS}`, action);
  }
});

test("no token, a wrong token, or none set on the Worker: 403, and the database isn't opened", async () => {
  const cases: [string | null, string | undefined][] = [
    [null, ADMIN], // no authorization header
    ["wrong", ADMIN],
    [ADMIN.slice(0, -1), ADMIN],
    ["anything", undefined], // the Worker has no ADMIN_TOKEN: it fails closed
  ];
  for (const [given, set] of cases) {
    const { d, db, signal } = deps(undefined, "suggested");
    d.adminToken = set;
    expect((await handle(decide("approve", given), d)).status).toBe(403);
    expect(db.claimPass).not.toHaveBeenCalled();
    expect(signal).not.toHaveBeenCalled();
  }
});

test("an id that isn't a uuid, or a pass that doesn't exist, is 404", async () => {
  const { d, db, signal } = deps(undefined, undefined);
  expect((await handle(decide("approve", ADMIN, "not-a-uuid"), d)).status).toBe(404);
  expect(db.claimPass).not.toHaveBeenCalled();
  expect((await handle(decide("approve"), d)).status).toBe(404);
  expect(signal).not.toHaveBeenCalled();
});

test("a pass past suggested is 409 with its status, and nothing is signalled", async () => {
  const { d, signal } = deps(undefined, "sent");
  const res = await handle(decide("approve"), d);
  expect([res.status, await res.text()]).toEqual([409, "Already sent"]);
  expect(signal).not.toHaveBeenCalled();
});

test("an introduction is approved the same way: claimed, then its own workflow signalled", async () => {
  const intro = (action: string) =>
    new Request(`http://localhost:8787/admin/intros/${PASS}/${action}`, {
      method: "POST",
      headers: { authorization: `Bearer ${ADMIN}` },
    });
  const { d, db, signal } = deps(undefined, "suggested");
  expect((await handle(intro("approve"), d)).status).toBe(202);
  expect(db.claimIntro).toHaveBeenCalledWith(PASS, "approve");
  expect(signal).toHaveBeenCalledWith(`intro-${PASS}`, "approve");
  expect(db.claimPass).not.toHaveBeenCalled();

  // Decided already: refused with what it is now, and no second signal.
  db.claimIntro.mockResolvedValueOnce(false);
  const second = await handle(intro("reject"), d);
  expect([second.status, await second.text()]).toEqual([409, "Already approved"]);
  expect(signal).toHaveBeenCalledOnce();

  // The signal didn't land: the claim is undone.
  signal.mockResolvedValueOnce(false);
  expect((await handle(intro("reject"), d)).status).toBe(409);
  expect(db.unclaimIntro).toHaveBeenCalledWith(PASS, "reject");
});

test("approve then a quick reject: only the first gets 202, and the pass stays approved", async () => {
  const { d, db, signal } = deps(undefined, "suggested");
  expect((await handle(decide("approve"), d)).status).toBe(202);
  const second = await handle(decide("reject"), d);
  expect([second.status, await second.text()]).toEqual([409, "Already approved"]);
  expect(signal).toHaveBeenCalledOnce();
  expect(db.status()).toBe("approved");
});

test("a reject records expired, the status the workflow gives a rejected pass", async () => {
  const { d, db } = deps(undefined, "suggested");
  expect((await handle(decide("reject"), d)).status).toBe(202);
  expect(db.status()).toBe("expired");
});

test("a workflow that isn't running is 409, and the pass is suggested again", async () => {
  const { d, db, signal } = deps(undefined, "suggested");
  signal.mockResolvedValueOnce(false);
  const res = await handle(decide("approve"), d);
  expect(res.status).toBe(409);
  expect(await res.text()).toContain("isn't running");
  expect(db.status()).toBe("suggested");
});

test("Temporal down is 502 'nothing was sent', and the pass is suggested again", async () => {
  const { d, db, signal } = deps(undefined, "suggested");
  signal.mockRejectedValueOnce(new Error("connection refused"));
  const res = await handle(decide("approve"), d);
  expect(res.status).toBe(502);
  expect(await res.text()).toContain("nothing was sent");
  expect(db.status()).toBe("suggested");
  // And the owner can try again.
  expect((await handle(decide("approve"), d)).status).toBe(202);
});

test("the Bearer scheme is read in any case", async () => {
  const { d } = deps(undefined, "suggested");
  const req = new Request(`http://localhost:8787/admin/passes/${PASS}/approve`, {
    method: "POST",
    headers: { authorization: `bearer  ${ADMIN}` },
  });
  expect((await handle(req, d)).status).toBe(202);
});

test("only POST reaches the admin routes, and only approve or reject", async () => {
  const { d } = deps(undefined, "suggested");
  const get = new Request(`http://localhost:8787/admin/passes/${PASS}/approve`, {
    headers: { authorization: `Bearer ${ADMIN}` },
  });
  expect((await handle(get, d)).status).toBe(404);
  expect((await handle(decide("delete"), d)).status).toBe(404);
});

// The inbox routes (admin.ts). The queries themselves run on Postgres in db.test.ts.

const REPORT = "00000000-0000-4000-8000-000000000004";
const REPLY = "00000000-0000-4000-8000-000000000005";
const OTHER = "00000000-0000-4000-8000-000000000006";
const admin = (path: string, init: RequestInit = {}, token: string | null = ADMIN) =>
  new Request(`http://localhost:8787/admin/${path}`, {
    ...init,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
/** The member a held reply would go to: active, in Vancouver. */
const HELD_REPLY = {
  personId: "p1",
  body: "About Sam...",
  kind: "reply_held",
  status: "active",
  timezone: "America/Vancouver",
} as const;
const NOON = new Date("2026-11-30T20:00:00Z"); // midday in Vancouver
const LATE = new Date("2026-11-30T07:00:00Z"); // 11 pm or midnight the night before

/** A database with only the inbox's queries, each a spy; one held reply that moves as claimed. */
function inbox(sendHeldReply = vi.fn(async (): Promise<boolean> => true)) {
  let kind: string = HELD_REPLY.kind;
  const db = {
    inbox: vi.fn(async () => ({ reports: [], held: [], passes: [] })),
    reportDetail: vi.fn(async () => ({ report: { id: REPORT }, texts: [], plans: [] })),
    resolveReport: vi.fn(async (): Promise<string> => "blocked"),
    handleReport: vi.fn(async () => true),
    heldReply: vi.fn(
      async (): Promise<Record<string, string> | undefined> => ({ ...HELD_REPLY, kind }),
    ),
    claimHeldReply: vi.fn(async (_id: string, how: string) => {
      if (kind !== "reply_held") return false;
      kind = `reply_held_${how}`;
      return true;
    }),
    unclaimHeldReply: vi.fn(async () => {
      kind = "reply_held";
    }),
    sendHeldReply,
  };
  const opened = vi.fn(() => db as unknown as Db);
  const d: Deps = { ...deps().d, db: opened };
  return { d, db, opened };
}
const send = (d: Deps, now = NOON) =>
  inboxRoutes(admin(`replies/${REPLY}/send`, { method: "POST" }), d.db, now);
const discard = (d: Deps) =>
  inboxRoutes(admin(`replies/${REPLY}/discard`, { method: "POST" }), d.db);

test("every inbox route is 403 without the token, and the database isn't opened", async () => {
  const requests = [
    admin("inbox", {}, null),
    admin(`reports/${REPORT}`, {}, "wrong"),
    admin(`reports/${REPORT}/resolve`, { method: "POST" }, null),
    admin(`reports/${REPORT}/handled`, { method: "POST" }, null),
    admin(`replies/${REPLY}/send`, { method: "POST" }, null),
    admin(`replies/${REPLY}/discard`, { method: "POST" }, null),
    admin("nothing-here", {}, null), // unknown paths too: no token, no map of what exists
  ];
  for (const request of requests) {
    const { d, opened } = inbox();
    expect((await handle(request, d)).status).toBe(403);
    expect(opened).not.toHaveBeenCalled();
  }
});

test("the inbox and a report come back as JSON; an unknown report or path is 404", async () => {
  const { d, db } = inbox();
  const list = await handle(admin("inbox"), d);
  expect(list.status).toBe(200);
  expect(await list.json()).toEqual({ reports: [], held: [], passes: [] });
  expect(await (await handle(admin(`reports/${REPORT}`), d)).json()).toMatchObject({
    report: { id: REPORT },
  });

  db.reportDetail.mockResolvedValue(undefined as never);
  expect((await handle(admin(`reports/${REPORT}`), d)).status).toBe(404);
  expect((await handle(admin("reports/not-a-uuid"), d)).status).toBe(404);
  expect((await handle(admin("nothing-here"), d)).status).toBe(404);
  expect((await handle(admin("inbox", { method: "POST" }), d)).status).toBe(404);
});

test("resolving a report records who it was about; a bad body changes nothing", async () => {
  const body = (b: unknown) => ({ method: "POST", body: JSON.stringify(b) });
  const { d, db } = inbox();
  const ok = await handle(admin(`reports/${REPORT}/resolve`, body({ aboutPersonId: OTHER })), d);
  expect(ok.status).toBe(200);
  expect(db.resolveReport).toHaveBeenCalledWith(REPORT, OTHER, null);
  await handle(admin(`reports/${REPORT}/resolve`, body({ aboutPersonId: OTHER, planId: PASS })), d);
  expect(db.resolveReport).toHaveBeenLastCalledWith(REPORT, OTHER, PASS);

  db.resolveReport.mockClear();
  for (const bad of [{}, { aboutPersonId: "sam" }, { aboutPersonId: OTHER, planId: 7 }]) {
    expect((await handle(admin(`reports/${REPORT}/resolve`, body(bad)), d)).status).toBe(400);
  }
  const noJson = admin(`reports/${REPORT}/resolve`, { method: "POST", body: "nope" });
  expect((await handle(noJson, d)).status).toBe(400);
  expect(db.resolveReport).not.toHaveBeenCalled();

  for (const [result, status] of [
    ["no report", 404],
    ["same person", 400],
    ["no such person or plan", 400],
    ["already handled", 409],
    ["already resolved", 409],
  ] as const) {
    db.resolveReport.mockResolvedValueOnce(result);
    const res = await handle(admin(`reports/${REPORT}/resolve`, body({ aboutPersonId: OTHER })), d);
    expect(res.status).toBe(status);
  }
});

test("a report is marked handled once", async () => {
  const { d, db } = inbox();
  expect((await handle(admin(`reports/${REPORT}/handled`, { method: "POST" }), d)).status).toBe(
    200,
  );
  db.handleReport.mockResolvedValue(false);
  expect((await handle(admin(`reports/${REPORT}/handled`, { method: "POST" }), d)).status).toBe(
    409,
  );
});

test("a held reply is claimed, sent once, and says so when pressed again", async () => {
  const { d, db } = inbox();
  const res = await send(d);
  expect(res?.status).toBe(200);
  expect(db.claimHeldReply).toHaveBeenCalledWith(REPLY, "sent");
  expect(db.sendHeldReply).toHaveBeenCalledWith(REPLY, expect.objectContaining(HELD_REPLY));

  const again = await send(d);
  expect([again?.status, await again?.text()]).toEqual([409, "Already sent"]);
  const tooLate = await discard(d);
  expect([tooLate?.status, await tooLate?.text()]).toEqual([409, "Already sent"]);
  expect(db.sendHeldReply).toHaveBeenCalledTimes(1);
});

test("send and discard at once: one wins, and a discarded reply is never sent", async () => {
  const { d, db } = inbox();
  // Both read it as held; the claim decides.
  const [sent, discarded] = await Promise.all([send(d), discard(d)]);
  expect([sent?.status, discarded?.status].sort()).toEqual([200, 409]);
  const reply = await discard(inbox().d);
  expect(await reply?.json()).toEqual({ discarded: true });
  expect(db.sendHeldReply.mock.calls.length).toBe(sent?.status === 200 ? 1 : 0);
});

test("a held reply isn't sent outside 9 to 9 where the member is, or to one who stopped", async () => {
  const late = inbox();
  const res = await send(late.d, LATE);
  expect(res?.status).toBe(409);
  expect(await res?.text()).toMatch(/outside 9 am to 9 pm/);
  expect(late.db.claimHeldReply).not.toHaveBeenCalled();

  const stopped = inbox();
  stopped.db.heldReply.mockResolvedValue({ ...HELD_REPLY, status: "stopped" });
  expect((await send(stopped.d))?.status).toBe(409);
  expect(stopped.db.sendHeldReply).not.toHaveBeenCalled();
  // It can still be thrown away, at any hour.
  expect((await discard(stopped.d))?.status).toBe(200);
});

test("a send that fails, or writes nothing, puts the reply back in the inbox", async () => {
  const failing = inbox(
    vi.fn(async (): Promise<boolean> => {
      throw new Error("Twilio is down");
    }),
  );
  await expect(send(failing.d)).rejects.toThrow("Twilio is down");
  expect(failing.db.unclaimHeldReply).toHaveBeenCalledWith(REPLY);
  expect((await failing.db.heldReply())?.kind).toBe("reply_held");

  // They sent STOP between the check and the send: nothing went, and it says so.
  const stoppedJustNow = inbox(vi.fn(async () => false));
  expect((await send(stoppedJustNow.d))?.status).toBe(409);
  expect(stoppedJustNow.db.unclaimHeldReply).toHaveBeenCalled();

  const gone = inbox();
  gone.db.heldReply.mockResolvedValue(undefined);
  expect((await send(gone.d))?.status).toBe(404);
});

// The sign-up form's route (signup.ts). Its two queries run on Postgres in db.test.ts.
const FORM = {
  words: "easy evening runs",
  freeTimes: ["Weekend days"],
  wantsCompany: false,
  wantsIntro: false,
  firstName: "Sam",
  phone: "604 555 0142",
  adult: true,
  consent: true,
  consentText: CONSENT_WORDING,
  human: "a-turnstile-token",
};
function signup(saved: string | null = "p9") {
  const db = {
    signUp: vi.fn(async (_form: SignUp, _now: Date) => saved),
    sendConfirm: vi.fn(async (_text: { personId: string; body: string; key: string }) => {}),
  };
  const human = vi.fn(async (_token: string) => true);
  const opened = vi.fn(() => db as unknown as Db);
  const d: Deps = { ...deps().d, db: opened, human };
  const post = (body: unknown, token: string | null = ADMIN) =>
    handle(admin("signup", { method: "POST", body: JSON.stringify(body) }, token), d);
  return { db, human, opened, post };
}

test("sign-up saves a pending member and sends one confirmation, keyed by the day", async () => {
  const { db, human, post } = signup();
  const res = await post(FORM);
  expect([res.status, await res.json()]).toEqual([
    200,
    { ok: true, text: copy.confirmNumber("Sam") },
  ]);
  expect(human).toHaveBeenCalledWith("a-turnstile-token");
  expect(db.signUp.mock.calls[0]?.[0]).toMatchObject({ phone: "+16045550142", firstName: "Sam" });
  const [text] = db.sendConfirm.mock.calls[0] ?? [];
  expect(text).toMatchObject({ personId: "p9", body: copy.confirmNumber("Sam") });
  expect(text?.key).toMatch(/^confirm:p9:\d{4}-\d{2}-\d{2}$/);
});

test("without the 18+ box or the consent, nothing is saved and Turnstile isn't asked", async () => {
  for (const missing of [{ adult: false }, { consent: false }, { consentText: "Text me." }]) {
    const { db, human, opened, post } = signup();
    const res = await post({ ...FORM, ...missing });
    expect(res.status).toBe(400);
    expect(human).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
    expect(db.signUp).not.toHaveBeenCalled();
  }
});

test("Turnstile says no, or there's no token: 403, and the database isn't opened", async () => {
  const none = signup();
  expect((await none.post({ ...FORM, human: "" })).status).toBe(403);
  expect(none.human).not.toHaveBeenCalled();

  const bot = signup();
  bot.human.mockResolvedValue(false);
  expect((await bot.post(FORM)).status).toBe(403);
  expect(bot.opened).not.toHaveBeenCalled();
});

test("a number that is already a member gets the same answer and no text", async () => {
  const { db, post } = signup(null);
  const res = await post(FORM);
  expect([res.status, await res.json()]).toEqual([
    200,
    { ok: true, text: copy.confirmNumber("Sam") },
  ]);
  expect(db.sendConfirm).not.toHaveBeenCalled();
});

test("sign-up needs the admin token like every admin route", async () => {
  const { opened, human, post } = signup();
  expect((await post(FORM, null)).status).toBe(403);
  expect(human).not.toHaveBeenCalled();
  expect(opened).not.toHaveBeenCalled();
});

test("Turnstile's check: closed without a secret, and only `success: true` passes", async () => {
  const answer = (body: unknown, status = 200) =>
    vi.fn(async (_url: unknown, _init?: RequestInit) => Response.json(body, { status }));
  expect(await verifyTurnstile(undefined, "t", answer({ success: true }))).toBe(false);
  expect(await verifyTurnstile("s", "t", answer({ success: false }))).toBe(false);
  expect(await verifyTurnstile("s", "t", answer({ success: true }, 500))).toBe(false);
  const down = vi.fn(async () => {
    throw new Error("timed out");
  });
  expect(await verifyTurnstile("s", "t", down as unknown as typeof fetch)).toBe(false);
  const html = vi.fn(async () => new Response("<html>"));
  expect(await verifyTurnstile("s", "t", html as unknown as typeof fetch)).toBe(false);
  const ok = answer({ success: true });
  expect(await verifyTurnstile("s", "t", ok as unknown as typeof fetch)).toBe(true);
  expect(String(ok.mock.calls[0]?.[1]?.body)).toBe("secret=s&response=t");
});

// The catalogue's routes (admin.ts; design 0005). The queries run on Postgres in db.test.ts.

const SOURCE = "00000000-0000-4000-8000-000000000007";
const PLAN = "00000000-0000-4000-8000-000000000008";
const posted = (path: string, data: unknown) =>
  admin(path, { method: "POST", body: JSON.stringify(data) });
const A_SOURCE = {
  name: "Roundhouse",
  url: "https://www.roundhouse.ca/events/?ical=1",
  city: "Vancouver",
  timezone: "America/Vancouver",
};
const A_PLAN = {
  title: "Board games",
  venue: "The Cafe, 1 Main St",
  meetPoint: "the big table at the back",
  city: "Vancouver",
  timezone: "America/Vancouver",
  startsAt: "2999-01-01T19:00:00-08:00",
};

const SERIES = "00000000-0000-4000-8000-000000000009";
const A_SERIES = {
  title: "Thursday run + coffee",
  venue: "Kits Beach",
  meetPoint: "the pool steps",
  city: "Vancouver",
  timezone: "America/Vancouver",
  weekday: 4,
  startsAt: "18:30",
  minutes: 90,
  capacity: 8,
};

const SHARED = "AAAAAAAAAAAAAAAAAAAAAA";
const OVER = "BBBBBBBBBBBBBBBBBBBBBB";

/** A database with only the catalogue's queries, each a spy. */
function catalogue() {
  let approved = false;
  const db = {
    listSources: vi.fn(async () => [{ id: SOURCE }]),
    addSource: vi.fn(async (): Promise<string | null> => SOURCE),
    approveSource: vi.fn(async (): Promise<"approved" | "already" | "off" | "none"> => {
      if (approved) return "already";
      approved = true;
      return "approved";
    }),
    switchOffSource: vi.fn(async () => true),
    cataloguePlans: vi.fn(async (sourceId: string | null) => [{ id: PLAN, sourceId }]),
    addPlan: vi.fn(async () => PLAN),
    switchOffPlan: vi.fn(async () => true),
    listSeries: vi.fn(async () => [{ id: SERIES }]),
    addSeries: vi.fn(async () => SERIES),
    setSeriesStatus: vi.fn(async (_id: string, to: string): Promise<string | null> => to),
    unansweredOffers: vi.fn(async () => ["pass-a", "pass-b"]),
    expireOffers: vi.fn(async () => 0),
    sharedPlan: vi.fn(async (token: string) =>
      token === SHARED ? { title: "Intro to bouldering" } : token === OVER ? "over" : undefined,
    ),
  };
  const opened = vi.fn(() => db as unknown as Db);
  const base = deps();
  return { d: { ...base.d, db: opened } as Deps, db, opened, cancel: base.cancel };
}

test("every catalogue route is 403 without the token, and the database isn't opened", async () => {
  const requests = [
    admin("sources", {}, null),
    admin("sources", { method: "POST", body: JSON.stringify(A_SOURCE) }, "wrong"),
    admin(`sources/${SOURCE}/approve`, { method: "POST" }, null),
    admin(`sources/${SOURCE}/off`, { method: "POST" }, null),
    admin(`sources/${SOURCE}/plans`, {}, null),
    admin("plans", {}, null),
    admin("plans", { method: "POST", body: JSON.stringify(A_PLAN) }, null),
    admin(`plans/${PLAN}/off`, { method: "POST" }, null),
    admin(`share/${SHARED}`, {}, null),
    admin("series", {}, null),
    admin("series", { method: "POST", body: JSON.stringify(A_SERIES) }, "wrong"),
    admin(`series/${SERIES}/pause`, { method: "POST" }, null),
    admin(`series/${SERIES}/resume`, { method: "POST" }, null),
    admin(`series/${SERIES}/end`, { method: "POST" }, null),
  ];
  for (const request of requests) {
    const { d, opened } = catalogue();
    expect((await handle(request, d)).status).toBe(403);
    expect(opened).not.toHaveBeenCalled();
  }
});

test("a source is added as given, and only from an https address on a named host", async () => {
  const { d, db } = catalogue();
  const ok = await handle(posted("sources", { ...A_SOURCE, name: "  Roundhouse " }), d);
  expect([ok.status, await ok.json()]).toEqual([201, { id: SOURCE }]);
  expect(db.addSource).toHaveBeenCalledWith({ ...A_SOURCE, kind: "ical" });
  // The library's feed is known by its host.
  const vpl = "https://gateway.bibliocommons.com/v2/libraries/vpl/rss/events";
  await handle(posted("sources", { ...A_SOURCE, url: vpl }), d);
  expect(db.addSource).toHaveBeenLastCalledWith({ ...A_SOURCE, url: vpl, kind: "bibliocommons" });

  for (const url of [
    "http://www.roundhouse.ca/events/?ical=1",
    "https://10.0.0.5/feed.ics",
    "https://[::1]/feed.ics",
    "https://localhost/feed.ics",
    "https://db.internal/feed.ics",
    "https://user:pw@example.com/feed.ics",
    "https://localhost./feed.ics",
    "https://metadata.google.internal./feed.ics",
    "https://example.com:6379/feed.ics",
    "https://nas.lan/feed.ics",
    "https://wiki.corp/feed.ics",
    "file:///etc/passwd",
    "not an address",
  ]) {
    expect((await handle(posted("sources", { ...A_SOURCE, url }), d)).status, url).toBe(400);
  }
  expect((await handle(posted("sources", { ...A_SOURCE, name: "" }), d)).status).toBe(400);
  expect(
    (await handle(posted("sources", { ...A_SOURCE, timezone: "Mars/Olympus" }), d)).status,
  ).toBe(400);
  expect((await handle(admin("sources", { method: "POST", body: "not json" }), d)).status).toBe(
    400,
  );
  expect(db.addSource).toHaveBeenCalledTimes(2);

  db.addSource.mockResolvedValueOnce(null);
  expect((await handle(posted("sources", A_SOURCE), d)).status).toBe(409);
});

test("approving a source twice is fine; an unknown one is 404", async () => {
  const { d, db } = catalogue();
  const approve = () => handle(admin(`sources/${SOURCE}/approve`, { method: "POST" }), d);
  expect((await approve()).status).toBe(200);
  expect((await approve()).status).toBe(200);
  expect(db.approveSource).toHaveBeenCalledWith(SOURCE, "owner");
  db.approveSource.mockResolvedValueOnce("none");
  expect((await approve()).status).toBe(404);
  db.approveSource.mockResolvedValueOnce("off"); // switched off: it stays off
  expect((await approve()).status).toBe(409);
  expect((await handle(admin("sources/not-a-uuid/approve", { method: "POST" }), d)).status).toBe(
    404,
  );
  expect((await handle(admin(`sources/${SOURCE}/approve`), d)).status).toBe(404); // a GET
});

test("the lists: sources, a source's plans, and the plans a person typed in", async () => {
  const { d } = catalogue();
  expect(await (await handle(admin("sources"), d)).json()).toEqual([{ id: SOURCE }]);
  expect(await (await handle(admin(`sources/${SOURCE}/plans`), d)).json()).toEqual([
    { id: PLAN, sourceId: SOURCE },
  ]);
  expect(await (await handle(admin("plans"), d)).json()).toEqual([{ id: PLAN, sourceId: null }]);
});

test("switching a plan or a source off cancels its unanswered offers, then expires them", async () => {
  for (const [path, of] of [
    [`plans/${PLAN}/off`, { planId: PLAN }],
    [`sources/${SOURCE}/off`, { sourceId: SOURCE }],
  ] as const) {
    const { d, db, cancel } = catalogue();
    const res = await handle(admin(path, { method: "POST" }), d);
    expect(await res.json()).toEqual({ off: true, closed: 2, saidYesMeanwhile: 0 });
    expect(db.unansweredOffers).toHaveBeenCalledWith(of);
    expect(cancel.mock.calls).toEqual([["pass-pass-a"], ["pass-pass-b"]]);
    expect(db.expireOffers).toHaveBeenCalledWith(["pass-a", "pass-b"]);
    // Cancelled before expired, so a second press after a failure still finds them.
    expect(cancel.mock.invocationCallOrder[1]).toBeLessThan(
      db.expireOffers.mock.invocationCallOrder[0] ?? 0,
    );
  }
  // One of the two said yes between the list and the cancel: reported, not counted as closed.
  const raced = catalogue();
  raced.db.expireOffers.mockResolvedValueOnce(1);
  const res = await handle(admin(`plans/${PLAN}/off`, { method: "POST" }), raced.d);
  expect(await res.json()).toEqual({ off: true, closed: 1, saidYesMeanwhile: 1 });

  // A cancel that fails: nothing is expired, so pressing again still finds both offers.
  const failing = catalogue();
  failing.cancel.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Temporal"));
  await expect(handle(admin(`plans/${PLAN}/off`, { method: "POST" }), failing.d)).rejects.toThrow(
    "Temporal",
  );
  expect(failing.db.expireOffers).not.toHaveBeenCalled();

  const { d, db, cancel } = catalogue();
  db.switchOffPlan.mockResolvedValueOnce(false);
  expect((await handle(admin(`plans/${PLAN}/off`, { method: "POST" }), d)).status).toBe(404);
  expect(cancel).not.toHaveBeenCalled();
});

test("a plan typed in needs a title, a place, a meeting point and a time still to come", async () => {
  const { d, db } = catalogue();
  const ok = await handle(posted("plans", { ...A_PLAN, priceCents: 0, tags: ["games"] }), d);
  expect([ok.status, await ok.json()]).toEqual([201, { id: PLAN }]);
  expect(db.addPlan).toHaveBeenCalledWith({
    ...A_PLAN,
    description: "",
    tags: ["games"],
    startsAt: new Date(A_PLAN.startsAt),
    endsAt: null,
    capacity: null,
    priceCents: 0,
  });

  for (const wrong of [
    { title: "" },
    { venue: undefined },
    { meetPoint: " " },
    { timezone: "Vancouver" },
    { startsAt: "2020-01-01T19:00:00-08:00" },
    { startsAt: "saturday" },
    { startsAt: "2999-01-01T19:00:00" }, // no offset: it would be read as UTC
    { endsAt: "2999-01-01T21:00:00" },
    { endsAt: "" },
    { capacity: 1e10 },
    { tags: "games" },
    { endsAt: "2998-01-01T19:00:00-08:00" },
    { capacity: 0 },
    { priceCents: -1 },
    { priceCents: "free" },
    { tags: ["ok", 5] },
    { description: "x".repeat(4001) },
  ]) {
    const res = await handle(posted("plans", { ...A_PLAN, ...wrong }), d);
    expect(res.status, JSON.stringify(wrong).slice(0, 60)).toBe(400);
  }
  expect(db.addPlan).toHaveBeenCalledTimes(1);
});

test("a forwarded link: the plan's facts, 410 once it's over, 404 for anything else", async () => {
  const { d, db } = catalogue();
  const ok = await handle(admin(`share/${SHARED}`), d);
  expect([ok.status, await ok.json()]).toEqual([200, { title: "Intro to bouldering" }]);
  expect((await handle(admin(`share/${OVER}`), d)).status).toBe(410);
  expect((await handle(admin("share/CCCCCCCCCCCCCCCCCCCCCC"), d)).status).toBe(404);
  // Not a token's shape: never reaches the database.
  db.sharedPlan.mockClear();
  for (const bad of ["short", `${SHARED}A`, "AAAAAAAAAAAAAAAAAAAA%2F"]) {
    expect((await handle(admin(`share/${bad}`), d)).status).toBe(404);
  }
  expect((await handle(admin(`share/${SHARED}`, { method: "POST" }), d)).status).toBe(404);
  expect(db.sharedPlan).not.toHaveBeenCalled();
});

test("a series is added as given, by the owner; a bad field is 400 and nothing is saved", async () => {
  const { d, db } = catalogue();
  const ok = await handle(posted("series", { ...A_SERIES, title: " Thursday run + coffee " }), d);
  expect([ok.status, await ok.json()]).toEqual([201, { id: SERIES }]);
  expect(db.addSeries).toHaveBeenCalledWith({ ...A_SERIES, description: "", tags: [] }, "owner");
  expect(await (await handle(admin("series"), d)).json()).toEqual([{ id: SERIES }]);

  for (const bad of [
    { weekday: 7 },
    { weekday: -1 },
    { weekday: "4" },
    { startsAt: "6:30pm" },
    { startsAt: "24:00" },
    { startsAt: "18:30:00" },
    { minutes: 0 },
    { minutes: 1.5 },
    { capacity: 0 },
    { capacity: undefined },
    { meetPoint: "" },
    { timezone: "Mars/Olympus" },
    { tags: ["run", ""] },
    { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) },
    { tags: "run" },
    { title: "Thursday\u0000run" }, // Postgres refuses a NUL: a 400 here, not a 500 there
    { description: "a\u0000b" },
  ]) {
    const res = await handle(posted("series", { ...A_SERIES, ...bad }), d);
    expect(res.status, JSON.stringify(bad)).toBe(400);
  }
  expect(db.addSeries).toHaveBeenCalledTimes(1);
});

test("pause, resume and end move a series; pressing twice is fine; an ended one stays ended", async () => {
  const { d, db } = catalogue();
  const press = (action: string, id = SERIES) =>
    handle(admin(`series/${id}/${action}`, { method: "POST" }), d);
  expect(await (await press("pause")).json()).toEqual({ status: "paused" });
  expect(db.setSeriesStatus).toHaveBeenLastCalledWith(SERIES, "paused", ["active"]);
  await press("resume");
  expect(db.setSeriesStatus).toHaveBeenLastCalledWith(SERIES, "active", ["paused"]);
  await press("end");
  expect(db.setSeriesStatus).toHaveBeenLastCalledWith(SERIES, "ended", ["active", "paused"]);

  db.setSeriesStatus.mockResolvedValueOnce("ended");
  const res = await press("resume");
  expect([res.status, await res.text()]).toEqual([409, "This series is ended"]);
  db.setSeriesStatus.mockResolvedValueOnce(null);
  expect((await press("pause")).status).toBe(404);
  expect((await press("pause", "not-a-uuid")).status).toBe(404);
  expect((await press("delete")).status).toBe(404);
  expect((await handle(admin(`series/${SERIES}/pause`), d)).status).toBe(404); // a GET
});
