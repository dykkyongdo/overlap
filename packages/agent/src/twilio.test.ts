import { expect, test } from "vitest";
import { isValidTwilioSignature } from "./twilio.ts";

// The vector from twilio-node's own tests (spec/validation.spec.js).
const token = "12345";
const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
const params = {
  CallSid: "CA1234567890ABCDE",
  Caller: "+14158675309",
  Digits: "1234",
  From: "+14158675309",
  To: "+18005551212",
};
const signature = "RSOYDt4T1cUTdK1PDd93/VVr8B8=";

/** Signs the way Twilio's docs describe, separately from the code under test. */
async function sign(authToken: string, u: string, p: Record<string, string>) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const data =
    u +
    Object.entries(p)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flat()
      .join("");
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return btoa(String.fromCharCode(...mac));
}

test("Twilio's published vector passes", async () => {
  expect(await isValidTwilioSignature(url, params, signature, token)).toBe(true);
});

test("an inbound text signed with our token passes", async () => {
  const sms = { From: "+16045550100", To: "+16045550199", Body: "yes!", MessageSid: "SM1" };
  const u = "https://agent.example/twilio/inbound";
  expect(await isValidTwilioSignature(u, sms, await sign("tok", u, sms), "tok")).toBe(true);
});

test("a changed param, URL or token fails", async () => {
  const changed = { ...params, Digits: "1235" };
  expect(await isValidTwilioSignature(url, changed, signature, token)).toBe(false);
  expect(await isValidTwilioSignature(`${url}&x=1`, params, signature, token)).toBe(false);
  expect(await isValidTwilioSignature(url, params, signature, "54321")).toBe(false);
});

test("a missing or garbage signature, or no token, is false and never throws", async () => {
  for (const bad of [null, undefined, "", "not base64!", "AAAA"]) {
    expect(await isValidTwilioSignature(url, params, bad, token)).toBe(false);
  }
  expect(await isValidTwilioSignature(url, params, signature, "")).toBe(false);
  expect(await isValidTwilioSignature(url, params, signature, undefined)).toBe(false);
});
