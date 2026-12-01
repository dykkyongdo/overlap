// The Worker's routes, kept apart from index.ts so plain Vitest can run them (index.ts imports
// cloudflare:workers). POST /twilio/inbound is the Twilio webhook (design 0001, section 3);
// POST /admin/passes/:id/approve and /reject are the owner's approval (section 8, item 1); the
// rest of /admin is the owner's inbox (admin.ts) and the sign-up form's route (signup.ts). Every
// /admin route needs the bearer token.

import { passWorkflowId, type SIGNALS } from "@overlap/shared";
import { inboxRoutes, UUID } from "./admin.ts";
import type { Db } from "./db.ts";
import { signUp } from "./signup.ts";
import { stopMember } from "./stop.ts";
import { isValidTwilioSignature } from "./twilio.ts";

export interface Deps {
  authToken: string | undefined;
  /** The owner's bearer token for /admin. Unset, every admin call is refused. */
  adminToken: string | undefined;
  /** Opened only for a request that passed the signature or token check. */
  db: () => Db;
  /** Hands the text to the member's Durable Object, which ignores a sid it already has. */
  deliver: (personId: string, text: { sid: string; body: string }) => Promise<void>;
  /** Signals a workflow; false if it isn't running, not started yet or finished (temporal.ts). */
  signal: (workflowId: string, name: Decision) => Promise<boolean>;
  /** Cancels a workflow, for an opt-out Twilio already matched (temporal.ts). */
  cancel: (workflowId: string) => Promise<void>;
  /** Turnstile's check of a sign-up's token (signup.ts). */
  human: (token: string) => Promise<boolean>;
}

/** What the owner can do to a suggested pass: a signal name, and the status it leads to. */
export type Decision = typeof SIGNALS.approve | typeof SIGNALS.reject;
const LEADS_TO = { approve: "approved", reject: "expired" } as const;

const EMPTY_TWIML = () => new Response("<Response/>", { headers: { "content-type": "text/xml" } });
const ADMIN_PASS = /^\/admin\/passes\/([^/]+)\/(approve|reject)$/;

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method === "POST" && pathname === "/twilio/inbound") return inbound(request, deps);
  if (pathname.startsWith("/admin/")) {
    // One check for every admin route, before the database is opened or a path is matched, so
    // a caller without the token learns nothing about what exists.
    const given = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!given || !deps.adminToken || !(await sameToken(given, deps.adminToken))) {
      return new Response("Forbidden", { status: 403 });
    }
    if (request.method === "POST" && pathname === "/admin/signup") return signUp(request, deps);
    const pass = request.method === "POST" ? ADMIN_PASS.exec(pathname) : null;
    if (pass) return decide(deps, pass[1] ?? "", pass[2] as Decision);
    // The pass decision stays here beside its workflow signal; the inbox's other routes need
    // only the database.
    const inbox = await inboxRoutes(request, deps.db);
    if (inbox) return inbox;
  }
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
  // Advanced Opt-Out matched a keyword (French ones too, research 17), has already replied and
  // blocks or unblocks sends itself, so this stops or restarts them here and the turn never sees
  // it: a turn would answer too. HELP needs nothing more. Safe to repeat on a redelivery.
  const optOut = params.OptOutType;
  if (optOut) {
    if (optOut === "STOP") await stopMember(person.id, { db, cancel: deps.cancel });
    if (optOut === "START") await db.restart(person.id);
    return EMPTY_TWIML();
  }
  // Always deliver, even when the row was a repeat: a retry after "saved, deliver failed" lands.
  await deps.deliver(person.id, { sid, body });
  return EMPTY_TWIML();
}

/**
 * The owner approves or rejects a `suggested` pass. The decision is recorded first, only while
 * the pass is still `suggested`, so of two quick calls only the first gets 202: a reject right
 * after an approve can't be silently dropped by the workflow, which keeps the first signal. If the
 * signal doesn't land, the record is undone and the owner can try again.
 */
async function decide(deps: Deps, passId: string, action: Decision) {
  if (!UUID.test(passId)) return new Response("No such pass", { status: 404 });

  const db = deps.db();
  const status = LEADS_TO[action];
  if (!(await db.claimPass(passId, status))) {
    const now = await db.passStatus(passId);
    if (!now) return new Response("No such pass", { status: 404 });
    return new Response(`Already ${now}`, { status: 409 });
  }

  let landed: boolean;
  try {
    landed = await deps.signal(passWorkflowId(passId), action);
  } catch (error) {
    await db.unclaimPass(passId, status);
    console.error(`admin: ${action} pass ${passId} failed: ${error}`);
    return new Response("Temporal didn't answer; nothing was sent. Try again.", { status: 502 });
  }
  if (!landed) {
    await db.unclaimPass(passId, status);
    return new Response(
      "Its workflow isn't running (not started yet, or already finished); nothing was sent.",
      { status: 409 },
    );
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
