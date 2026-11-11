// The Worker's routes, kept apart from index.ts so plain Vitest can run them (index.ts imports
// cloudflare:workers). POST /twilio/inbound is the Twilio webhook (design 0001, section 3).

import type { Db } from "./db.ts";
import { isValidTwilioSignature } from "./twilio.ts";

export interface Deps {
  authToken: string | undefined;
  /** Opened only for a request that passed the signature check. */
  db: () => Db;
  /** Hands the text to the member's Durable Object, which ignores a sid it already has. */
  deliver: (personId: string, text: { sid: string; body: string }) => Promise<void>;
}

const EMPTY_TWIML = () => new Response("<Response/>", { headers: { "content-type": "text/xml" } });

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method !== "POST" || pathname !== "/twilio/inbound") {
    return new Response("Not found", { status: 404 });
  }

  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  const signature = request.headers.get("x-twilio-signature");
  if (!(await isValidTwilioSignature(request.url, params, signature, deps.authToken))) {
    return new Response("Forbidden", { status: 403 });
  }

  const { From: phone = "", Body: body = "", MessageSid: sid = "" } = params;
  const db = deps.db();
  const person = await db.findPersonByPhone(phone);
  if (!person || !sid) return EMPTY_TWIML(); // not a member: nothing stored, nothing sent

  await db.saveInbound({ personId: person.id, phone, body, sid, key: `in:${sid}` });
  // Always deliver, even when the row was a repeat: a retry after "saved, deliver failed" lands.
  await deps.deliver(person.id, { sid, body });
  return EMPTY_TWIML();
}
