import { expect, test, vi } from "vitest";
import type { Db } from "./db.ts";
import { type Deps, handle } from "./inbound.ts";

const URL_ = "http://localhost:8787/twilio/inbound";
const TOKEN = "made-up";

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

function deps(person?: { id: string }) {
  const db = { findPersonByPhone: vi.fn(async () => person), saveInbound: vi.fn(async () => {}) };
  const deliver = vi.fn(async () => {});
  const d: Deps = { authToken: TOKEN, db: () => db as unknown as Db, deliver };
  return { d, db, deliver };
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
