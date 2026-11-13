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

function deps(person?: { id: string }, passStatus?: string) {
  const db = {
    findPersonByPhone: vi.fn(async () => person),
    saveInbound: vi.fn(async () => {}),
    passStatus: vi.fn(async () => passStatus),
  };
  const deliver = vi.fn(async () => {});
  const signal = vi.fn(async () => true);
  const d: Deps = {
    authToken: TOKEN,
    adminToken: ADMIN,
    db: () => db as unknown as Db,
    deliver,
    signal,
  };
  return { d, db, deliver, signal };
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
    expect(db.passStatus).not.toHaveBeenCalled();
    expect(signal).not.toHaveBeenCalled();
  }
});

test("an id that isn't a uuid, or a pass that doesn't exist, is 404", async () => {
  const { d, db, signal } = deps(undefined, undefined);
  expect((await handle(decide("approve", ADMIN, "not-a-uuid"), d)).status).toBe(404);
  expect(db.passStatus).not.toHaveBeenCalled();
  expect((await handle(decide("approve"), d)).status).toBe(404);
  expect(signal).not.toHaveBeenCalled();
});

test("a pass past suggested is 409 with its status, and nothing is signalled", async () => {
  const { d, signal } = deps(undefined, "sent");
  const res = await handle(decide("approve"), d);
  expect([res.status, await res.text()]).toEqual([409, "Already sent"]);
  expect(signal).not.toHaveBeenCalled();
});

test("a workflow that has finished is 409, too late", async () => {
  const { d, signal } = deps(undefined, "suggested");
  signal.mockResolvedValueOnce(false);
  const res = await handle(decide("approve"), d);
  expect(res.status).toBe(409);
  expect(await res.text()).toContain("Too late");
});

test("only POST reaches the admin routes, and only approve or reject", async () => {
  const { d } = deps(undefined, "suggested");
  const get = new Request(`http://localhost:8787/admin/passes/${PASS}/approve`, {
    headers: { authorization: `Bearer ${ADMIN}` },
  });
  expect((await handle(get, d)).status).toBe(404);
  expect((await handle(decide("delete"), d)).status).toBe(404);
});
