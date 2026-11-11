// Twilio signs every webhook. We recompute the signature with the auth token; if it doesn't
// match, the request didn't come from Twilio and is rejected.
// https://www.twilio.com/docs/usage/webhooks/webhooks-security

const encoder = new TextEncoder();

/**
 * True if `signature` (the X-Twilio-Signature header) is Twilio's signature of this request:
 * HMAC-SHA1, keyed with the auth token, of the full URL as Twilio called it (query string
 * included) followed by each form param's name and value, sorted by name; Base64-encoded.
 * Inbound SMS never repeats a param name, so a plain record is enough.
 * Web Crypto's verify compares in constant time; a missing or malformed signature is false.
 */
export async function isValidTwilioSignature(
  url: string,
  params: Record<string, string>,
  signature: string | null | undefined,
  authToken: string | undefined,
): Promise<boolean> {
  if (!signature || !authToken) return false;
  let given: Uint8Array<ArrayBuffer>;
  try {
    given = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
  } catch {
    return false; // not Base64
  }
  const names = Object.keys(params).sort();
  const data = url + names.map((name) => name + params[name]).join("");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, given, encoder.encode(data));
}
