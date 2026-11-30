// The owner's inbox, as routes (design 0004, section 6): reports, held replies and suggested
// passes waiting for a person. JSON only; packages/web draws the page and holds no behaviour, so
// what the page does and what `curl` does are the same code. inbound.ts checks the bearer token
// before anything here runs. No log line here carries a member's words.

import type { Db } from "./db.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT = /^\/admin\/reports\/([^/]+)(?:\/(resolve|handled))?$/;
const REPLY = /^\/admin\/replies\/([^/]+)\/(send|discard)$/;

const json = (body: unknown, status = 200) => Response.json(body, { status });
const refuse = (why: string, status: number) => new Response(why, { status });

/** The inbox routes, or null if the path isn't one of them. */
export async function inboxRoutes(request: Request, db: () => Db): Promise<Response | null> {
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
      const done = await db().handleReport(id);
      console.log(`admin: report ${id} handled`);
      return done ? json({ handled: true }) : refuse("No such report, or already handled", 409);
    }
    return null;
  }

  const reply = post ? REPLY.exec(pathname) : null;
  if (reply) {
    const [, id = "", action] = reply;
    if (!UUID.test(id)) return refuse("No such reply", 404);
    const held = await db().heldReply(id);
    if (!held) return refuse("No such held reply", 404);
    if (held.kind !== "reply_held") return refuse(`Already ${held.kind.slice(11)}`, 409);
    if (action === "send") {
      // Sent first, under a key of its own, then marked: if the send throws, it is still held
      // and the owner can press again, and the key keeps that to one text.
      await db().saveReply({
        personId: held.personId,
        body: held.body,
        kind: "reply",
        key: `held:${id}`,
      });
    }
    await db().closeHeldReply(id, action === "send" ? "sent" : "discarded");
    console.log(`admin: held reply ${id} ${action === "send" ? "sent" : "discarded"}`);
    return json({ [action === "send" ? "sent" : "discarded"]: true });
  }
  return null;
}

/**
 * The owner says who a report or block request is about, and at which plan. The two are kept
 * apart from now on (a row in `blocks`); nothing else happens to either, and the reported person
 * is told nothing (decision 0024, rules 2 and 4). Safe to repeat.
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
  if (result === "no report") return refuse("No such report, or its member is gone", 404);
  if (result === "same person")
    return refuse("A report can't be about the person who made it", 400);
  if (result === "no such person or plan") return refuse("No such person or plan", 400);
  console.log(`admin: report ${id} resolved, a block recorded`);
  return json({ blocked: true });
}
