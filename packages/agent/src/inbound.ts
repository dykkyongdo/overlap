// The Worker's routes, kept apart from index.ts so plain Vitest can run them (index.ts imports
// cloudflare:workers). POST /twilio/inbound is the Twilio webhook (design 0001, section 3);
// POST /admin/passes/:id/approve and /reject are the owner's approval (section 8, item 1), and
// /admin/intros/:id/approve and /reject the same for an introduction (design 0004, section 6);
// the rest of /admin is the owner's inbox and the catalogue of sources and plans (admin.ts), and
// the sign-up form's route (signup.ts).
// Every /admin route needs the bearer token.

import { introWorkflowId, passWorkflowId, type SIGNALS } from "@overlap/shared";
import { catalogueRoutes, inboxRoutes, UUID } from "./admin.ts";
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

/** What the owner can do to a suggested pass or introduction: a signal name. */
export type Decision = typeof SIGNALS.approve | typeof SIGNALS.reject;
/** The status a pass's decision leads to. */
const LEADS_TO = { approve: "approved", reject: "expired" } as const;
type Decided = "passes" | "intros";
const NOUN = { passes: "pass", intros: "introduction" } as const;

const EMPTY_TWIML = () => new Response("<Response/>", { headers: { "content-type": "text/xml" } });
const ADMIN_DECIDE = /^\/admin\/(passes|intros)\/([^/]+)\/(approve|reject)$/;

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
    const decided = request.method === "POST" ? ADMIN_DECIDE.exec(pathname) : null;
    if (decided)
      return decide(deps, decided[1] as Decided, decided[2] ?? "", decided[3] as Decision);
    // The decisions stay here beside their workflow signal; the inbox's other routes need only
    // the database.
    const inbox = await inboxRoutes(request, deps.db);
    if (inbox) return inbox;
    const catalogue = await catalogueRoutes(request, deps.db, deps.cancel);
    if (catalogue) return catalogue;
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
 * The owner approves or rejects a `suggested` pass or introduction. The decision is recorded
 * first, only while it is still waiting, so of two quick calls only the first gets 202: a reject
 * right after an approve can't be silently dropped by the workflow, which keeps the first signal.
 * If the signal doesn't land, the record is undone and the owner can try again.
 */
async function decide(deps: Deps, kind: Decided, id: string, action: Decision) {
  const noun = NOUN[kind];
  if (!UUID.test(id)) return new Response(`No such ${noun}`, { status: 404 });

  const db = deps.db();
  const pass = kind === "passes";
  const claim = () => (pass ? db.claimPass(id, LEADS_TO[action]) : db.claimIntro(id, action));
  const unclaim = () => (pass ? db.unclaimPass(id, LEADS_TO[action]) : db.unclaimIntro(id, action));
  if (!(await claim())) {
    const now = await (pass ? db.passStatus(id) : db.introStatus(id));
    if (!now) return new Response(`No such ${noun}`, { status: 404 });
    return new Response(`Already ${now}`, { status: 409 });
  }

  let landed: boolean;
  try {
    landed = await deps.signal(pass ? passWorkflowId(id) : introWorkflowId(id), action);
  } catch (error) {
    await unclaim();
    console.error(`admin: ${action} ${noun} ${id} failed: ${error}`);
    return new Response("Temporal didn't answer; nothing was sent. Try again.", { status: 502 });
  }
  if (!landed) {
    await unclaim();
    return new Response(
      "Its workflow isn't running (not started yet, or already finished); nothing was sent.",
      { status: 409 },
    );
  }
  console.log(`admin: ${action} ${noun} ${id}`);
  return new Response(`${action} sent`, { status: 202 });
}

/** Constant time: both sides are hashed first, so the comparison never depends on length. */
async function sameToken(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, byte, i) => diff | (byte ^ (y[i] ?? 0)), 0) === 0;
}
