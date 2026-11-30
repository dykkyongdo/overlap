// The owner's login (design 0004, section 6): the admin token once, then a signed cookie. The
// cookie's key is the admin token itself, so rotating the token logs every browser out, and there
// is no second secret to keep. No state: the cookie carries its own expiry and signature.

export const COOKIE = "__Host-overlap-admin";
export const DAYS = 7;

const text = new TextEncoder();
const key = (secret: string) =>
  crypto.subtle.importKey("raw", text.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

/** A cookie value good for DAYS: `<expiry ms>.<HMAC of it, hex>`. */
export async function sessionCookie(secret: string, now: Date): Promise<string> {
  const expires = now.getTime() + DAYS * 86_400_000;
  const signature = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    text.encode(`admin:${expires}`),
  );
  return `${expires}.${hex(signature)}`;
}

/** True for a cookie this secret signed that hasn't expired. No secret, no session. */
export async function validSession(
  secret: string | undefined,
  value: string | undefined,
  now: Date,
): Promise<boolean> {
  const parts = value?.match(/^(\d+)\.([0-9a-f]{64})$/);
  if (!secret || !parts) return false;
  const [, expires = "", signature = ""] = parts;
  if (Number(expires) <= now.getTime()) return false;
  const bytes = Uint8Array.from(signature.match(/../g) ?? [], (h) => Number.parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await key(secret), bytes, text.encode(`admin:${expires}`));
}

/** The typed token against the real one, in constant time. A copy of `sameToken` in
 * packages/agent/src/inbound.ts, since web imports nothing from the agent. */
export async function sameToken(given: string, secret: string | undefined): Promise<boolean> {
  if (!secret) return false;
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", text.encode(s)));
  const [x, y] = await Promise.all([hash(given), hash(secret)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ (y[i] ?? 0)), 0) === 0;
}
