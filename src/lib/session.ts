import { createHmac, timingSafeEqual } from "node:crypto";

// Admin login is a signed cookie: "<expiry>.<signature>". No user table needed
// while you're the only admin. Used by both proxy.ts and server code.

export const ADMIN_COOKIE = "overlap_admin";
const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;

export function adminPassword(): string | null {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  // Convenience for local development only. Production requires ADMIN_PASSWORD.
  return process.env.NODE_ENV === "production" ? null : "overlap";
}

function secret(): string {
  return process.env.SESSION_SECRET || `overlap:${adminPassword() ?? "locked"}`;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function createSessionValue(): { value: string; expires: Date } {
  const exp = Date.now() + TWO_WEEKS;
  return { value: `${exp}.${sign(String(exp))}`, expires: new Date(exp) };
}

export function verifySessionValue(value: string | undefined | null): boolean {
  if (!value || !adminPassword()) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function passwordMatches(attempt: string): boolean {
  const real = adminPassword();
  if (!real) return false;
  const a = createHmac("sha256", "cmp").update(attempt).digest();
  const b = createHmac("sha256", "cmp").update(real).digest();
  return timingSafeEqual(a, b);
}
