import { expect, test, vi } from "vitest";
import type { Db } from "./db.ts";
import { type Deps, handle } from "./inbound.ts";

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
