// The owner's inbox, as routes (design 0004, section 6): reports, held replies and suggested
// passes waiting for a person. JSON only; packages/web draws the page and holds no behaviour, so
// what the page does and what `curl` does are the same code. inbound.ts checks the bearer token
// before anything here runs. No log line here carries a member's words.

import { TEXTING_HOURS, toLocal } from "@overlap/shared";
import { type Db, HELD, type ResolveResult } from "./db.ts";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT = /^\/admin\/reports\/([^/]+)(?:\/(resolve|handled))?$/;
const REPLY = /^\/admin\/replies\/([^/]+)\/(send|discard)$/;

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (why: string, status: number) => new Response(why, { status });

/** The inbox routes, or null if the path isn't one of them. */
export async function inboxRoutes(
  request: Request,
  db: () => Db,
  now = new Date(),
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const get = request.method === "GET";
  const post = request.method === "POST";

  if (get && pathname === "/admin/inbox") return json(await db().inbox());

  const report = REPORT.exec(pathname);
  if (report) {
    const [, id = "", action] = report;
    if (!UUID.test(id)) return refuse("No such report", 404);
    if (get && !action) {
      const detail = await db().reportDetail(id);
      return detail ? json(detail) : refuse("No such report", 404);
    }
    if (post && action === "resolve") return resolve(request, db(), id);
    if (post && action === "handled") {
      if (!(await db().handleReport(id))) return refuse("No such report, or already handled", 409);
      console.log(`admin: report ${id} handled`);
      return json({ handled: true });
    }
    return null;
  }

  const reply = post ? REPLY.exec(pathname) : null;
  if (reply) {
    const [, id = "", action] = reply;
    if (!UUID.test(id)) return refuse("No such reply", 404);
    return action === "send" ? sendHeld(db(), id, now) : discardHeld(db(), id);
  }
  return null;
}

const ALREADY = { [HELD.sent]: "sent", [HELD.discarded]: "discarded" } as const;
const already = (kind: keyof typeof ALREADY | typeof HELD.held) =>
  refuse(
    kind === HELD.held ? "Someone else is on it; look again" : `Already ${ALREADY[kind]}`,
    409,
  );

/**
 * Sends a held reply as the member's reply. It was written hours ago, so the rules a turn's own
 * reply is spared apply again: not to someone who has stopped since, and only between 9 am and
 * 9 pm where they are (CLAUDE.md, rule 7). The row is claimed first, so pressing twice, or send
 * and discard together, does one thing; a send that fails puts it back.
 */
async function sendHeld(db: Db, id: string, now: Date): Promise<Response> {
  const held = await db.heldReply(id);
  if (!held) return refuse("No such held reply", 404);
  if (held.kind !== HELD.held) return already(held.kind);
  if (held.status !== "active") {
    return refuse(`They are ${held.status} now, so nothing can be sent; discard it`, 409);
  }
  const { hour } = toLocal(now, held.timezone);
  if (hour < TEXTING_HOURS.start || hour >= TEXTING_HOURS.end) {
    return refuse(`It's outside 9 am to 9 pm for them (${held.timezone}); send it later`, 409);
  }
  if (!(await db.claimHeldReply(id, "sent"))) return already(HELD.held);
  let written: boolean;
  try {
    written = await db.sendHeldReply(id, held);
  } catch (error) {
    await db.unclaimHeldReply(id);
    throw error;
  }
  if (!written) {
    await db.unclaimHeldReply(id);
    return refuse("They stopped texts a moment ago, so nothing was sent; discard it", 409);
  }
  console.log(`admin: held reply ${id} sent`);
  return json({ sent: true });
}

async function discardHeld(db: Db, id: string): Promise<Response> {
  if (!(await db.claimHeldReply(id, "discarded"))) {
    const held = await db.heldReply(id);
    return held ? already(held.kind) : refuse("No such held reply", 404);
  }
  console.log(`admin: held reply ${id} discarded`);
  return json({ discarded: true });
}

const RESOLVE_REFUSALS: Record<Exclude<ResolveResult, "blocked">, [string, number]> = {
  "no report": ["No such report, or its member is gone", 404],
  "same person": ["A report can't be about the person who made it", 400],
  "no such person or plan": ["No such person or plan", 400],
  "already handled": ["This report is handled; it can't be changed", 409],
  "already resolved": ["This report is already about someone else", 409],
};

/**
 * The owner says who a report or block request is about, and at which plan. The two are kept
 * apart from now on (a row in `blocks`); nothing else happens to either, and the reported person
 * is told nothing (decision 0024, rules 2 and 4). Safe to repeat with the same person.
 *
 * Any member and any plan are accepted, not only the plans the page offers: who went and who
 * said yes aren't always the same people, and the owner is the one who knows.
 */
async function resolve(request: Request, db: Db, id: string): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    aboutPersonId?: unknown;
    planId?: unknown;
  } | null;
  const about = body?.aboutPersonId;
  const plan = body?.planId ?? null;
  if (typeof about !== "string" || !UUID.test(about)) {
    return refuse("aboutPersonId must be a person's id", 400);
  }
  if (plan !== null && (typeof plan !== "string" || !UUID.test(plan))) {
    return refuse("planId must be a plan's id, or left out", 400);
  }
  const result = await db.resolveReport(id, about, plan);
  if (result !== "blocked") return refuse(...RESOLVE_REFUSALS[result]);
  console.log(`admin: report ${id} resolved, a block recorded`);
  return json({ blocked: true });
}
