import { expect, test } from "vitest";
import { DAYS, sameToken, sessionCookie, validSession } from "./session.ts";

const NOW = new Date("2026-12-01T18:00:00Z");
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

test("a cookie is good until it expires, and only under its own secret", async () => {
  const cookie = await sessionCookie("secret", NOW);
  expect(await validSession("secret", cookie, later(DAYS - 0.01))).toBe(true);
  expect(await validSession("secret", cookie, later(DAYS))).toBe(false);
  expect(await validSession("another", cookie, NOW)).toBe(false);
  expect(await validSession(undefined, cookie, NOW)).toBe(false); // no ADMIN_TOKEN: nobody
});

test("a changed expiry, a changed signature or junk is refused", async () => {
  const cookie = await sessionCookie("secret", NOW);
  const [expires, signature = ""] = cookie.split(".");
  const flipped = (signature[0] === "a" ? "b" : "a") + signature.slice(1);
  for (const value of [
    `${Number(expires) + 86_400_000}.${signature}`,
    `${expires}.${flipped}`,
    `${expires}.`,
    "",
    undefined,
  ]) {
    expect(await validSession("secret", value, NOW)).toBe(false);
  }
});

test("the token check", async () => {
  expect(await sameToken("secret", "secret")).toBe(true);
  expect(await sameToken("secreT", "secret")).toBe(false);
  expect(await sameToken("", undefined)).toBe(false);
});
