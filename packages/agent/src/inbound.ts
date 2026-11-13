// The Worker's routes, kept apart from index.ts so plain Vitest can run them (index.ts imports
// cloudflare:workers). POST /twilio/inbound is the Twilio webhook (design 0001, section 3);
// POST /admin/passes/:id/approve and /reject are the owner's approval (section 8, item 1).

import { passWorkflowId, SIGNALS } from "@overlap/shared";
import type { Db } from "./db.ts";
import { isValidTwilioSignature } from "./twilio.ts";

export interface Deps {
  authToken: string | undefined;
  /** The owner's bearer token for /admin. Unset, every admin call is refused. */
  adminToken: string | undefined;
  /** Opened only for a request that passed the signature or token check. */
  db: () => Db;
  /** Hands the text to the member's Durable Object, which ignores a sid it already has. */
  deliver: (personId: string, text: { sid: string; body: string }) => Promise<void>;
  /** Signals a workflow; false if it has finished (temporal.ts). */
  signal: (
    workflowId: string,
    name: typeof SIGNALS.approve | typeof SIGNALS.reject,
  ) => Promise<boolean>;
}

const EMPTY_TWIML = () => new Response("<Response/>", { headers: { "content-type": "text/xml" } });
const ADMIN_PASS = /^\/admin\/passes\/([^/]+)\/(approve|reject)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method === "POST" && pathname === "/twilio/inbound") return inbound(request, deps);
  const admin = request.method === "POST" ? ADMIN_PASS.exec(pathname) : null;
  if (admin) return decide(request, deps, admin[1] ?? "", admin[2] === "approve");
  return new Response("Not found", { status: 404 });
}

async function inbound(request: Request, deps: Deps): Promise<Response> {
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

/**
 * The owner approves or rejects a `suggested` pass. Only a signal is sent: the workflow stays
 * the one writer of the pass's status, and keeps the first signal, so a second call is harmless.
 */
async function decide(request: Request, deps: Deps, passId: string, yes: boolean) {
  const given = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!given || !deps.adminToken || !(await sameToken(given, deps.adminToken))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!UUID.test(passId)) return new Response("No such pass", { status: 404 });

  const status = await deps.db().passStatus(passId);
  if (!status) return new Response("No such pass", { status: 404 });
  if (status !== "suggested") return new Response(`Already ${status}`, { status: 409 });

  const action = yes ? SIGNALS.approve : SIGNALS.reject;
  if (!(await deps.signal(passWorkflowId(passId), action))) {
    return new Response("Too late: its workflow has finished", { status: 409 });
  }
  console.log(`admin: ${action} pass ${passId}`);
  return new Response(`${action} sent`, { status: 202 });
}

/** Constant time: both sides are hashed first, so the comparison never depends on length. */
async function sameToken(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ (y[i] ?? 0)), 0) === 0;
}
