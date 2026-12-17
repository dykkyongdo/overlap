// The owner's inbox, as routes (design 0004, section 6): reports, held replies and suggested
// passes waiting for a person. JSON only; packages/web draws the page and holds no behaviour, so
// what the page does and what `curl` does are the same code. inbound.ts checks the bearer token
// before anything here runs. No log line here carries a member's words.
//
// Below the inbox: the catalogue (design 0005, sections 4 and 5), which is sources, their plans,
// and plans a person types in; and series, overlap's own weekly plans (design 0006, section 5).

import {
  isBiblioCommons,
  passWorkflowId,
  type SeriesStatus,
  TEXTING_HOURS,
  toLocal,
} from "@overlap/shared";
import { type Db, HELD, type NewPlan, type NewSeries, type ResolveResult } from "./db.ts";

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

// The catalogue.

const SOURCE = /^\/admin\/sources\/([^/]+)\/(approve|off|plans)$/;
/** The forwarded link's token, as the migration makes it: 22 characters of base64url. */
const SHARE = /^\/admin\/share\/([A-Za-z0-9_-]{22})$/;
const PLAN_OFF = /^\/admin\/plans\/([^/]+)\/off$/;
const SERIES = /^\/admin\/series\/([^/]+)\/(pause|resume|end)$/;
/** Each action's status, and the statuses it moves a series from. An ended series stays ended. */
const MOVES: Record<string, [SeriesStatus, SeriesStatus[]]> = {
  pause: ["paused", ["active"]],
  resume: ["active", ["paused"]],
  end: ["ended", ["active", "paused"]],
};
/** One login, so one name. */
const OWNER = "owner";

/**
 * The catalogue's routes, or null if the path isn't one of them. `cancel` stops a pass's
 * workflow: switching a plan or a source off closes the offers nobody has answered.
 */
export async function catalogueRoutes(
  request: Request,
  db: () => Db,
  cancel: (workflowId: string) => Promise<void>,
  now = new Date(),
): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  const get = request.method === "GET";
  const post = request.method === "POST";

  if (get && pathname === "/admin/sources") return json(await db().listSources());
  if (post && pathname === "/admin/sources") return addSource(request, db());
  // Plans a person typed in; a source's plans are under the source.
  if (get && pathname === "/admin/plans") return json(await db().cataloguePlans(null));
  if (post && pathname === "/admin/plans") return addPlan(request, db(), now);
  if (get && pathname === "/admin/series") return json(await db().listSeries());
  if (post && pathname === "/admin/series") return addSeries(request, db());

  // Pausing or ending makes no new sessions; sessions already made go ahead (switch one off
  // under /admin/plans).
  const series = post ? SERIES.exec(pathname) : null;
  if (series) {
    const [, id = "", action = ""] = series;
    const [to, from] = MOVES[action] ?? [];
    if (!UUID.test(id) || !to || !from) return refuse("No such series", 404);
    const status = await db().setSeriesStatus(id, to, from);
    if (!status) return refuse("No such series", 404);
    if (status !== to) return refuse(`This series is ${status}`, 409);
    console.log(`admin: series ${id} ${status}`);
    return json({ status });
  }

  // The forwarded link (decision 0035, item 4): the web Worker's /p/<token> page asks here.
  const share = get ? SHARE.exec(pathname) : null;
  if (share) {
    const plan = await db().sharedPlan(share[1] ?? "");
    if (!plan) return refuse("No such plan", 404);
    if (plan === "over") return refuse("This plan is over", 410);
    return json(plan);
  }

  const source = SOURCE.exec(pathname);
  if (source) {
    const [, id = "", action] = source;
    if (!UUID.test(id)) return refuse("No such source", 404);
    if (get && action === "plans") return json(await db().cataloguePlans(id));
    if (post && action === "approve") {
      const result = await db().approveSource(id, OWNER);
      if (result === "none") return refuse("No such source", 404);
      if (result === "off") return refuse("This source is off; it can't be approved", 409);
      if (result === "approved") console.log(`admin: source ${id} approved`);
      return json({ approved: true });
    }
    if (post && action === "off") {
      // Off first, so nothing new is offered while the old offers are closed.
      if (!(await db().switchOffSource(id))) return refuse("No such source", 404);
      const closed = await closeOffers(db(), cancel, { sourceId: id });
      console.log(`admin: source ${id} off, ${closed.closed} offers closed`);
      return json({ off: true, ...closed });
    }
    return null;
  }

  const plan = post ? PLAN_OFF.exec(pathname) : null;
  if (plan) {
    const id = plan[1] ?? "";
    if (!UUID.test(id) || !(await db().switchOffPlan(id))) return refuse("No such plan", 404);
    const closed = await closeOffers(db(), cancel, { planId: id });
    console.log(`admin: plan ${id} off, ${closed.closed} offers closed`);
    return json({ off: true, ...closed });
  }
  return null;
}

/**
 * Cancels each unanswered offer's workflow, then expires the rows, in the order a STOP uses
 * (stop.ts): pressed again after a failure, it still finds the workflows to cancel. Nobody is
 * told (design 0005, section 10).
 *
 * A member can say yes between the list and the cancel. Their pass stays accepted but its
 * workflow is gone, so no reminder will come: `saidYesMeanwhile` counts them, for the owner to
 * tell, as they tell everyone who already said yes to a plan they switch off.
 */
async function closeOffers(
  db: Db,
  cancel: (workflowId: string) => Promise<void>,
  of: Parameters<Db["unansweredOffers"]>[0],
): Promise<{ closed: number; saidYesMeanwhile: number }> {
  const ids = await db.unansweredOffers(of);
  for (const id of ids) await cancel(passWorkflowId(id));
  const saidYesMeanwhile = await db.expireOffers(ids);
  if (saidYesMeanwhile > 0) console.warn(`admin: ${saidYesMeanwhile} said yes during a close`);
  return { closed: ids.length - saidYesMeanwhile, saidYesMeanwhile };
}

/** A trimmed string of 1 to `max` characters, or null. */
const words = (value: unknown, max: number): string | null => {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > 0 && text.length <= max ? text : null;
};

const isTimeZone = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
};

/**
 * A feed's address: https on the usual port, and a public-looking named host. The worker
 * fetches it from inside the private network, so a bare IP, a local name or another port is
 * refused here. A name can still point at a private address: the worker checks what it resolves
 * to before each fetch (fetchFeed in packages/workers).
 */
function feedUrl(value: unknown): string | null {
  const text = words(value, 500);
  if (!text || !URL.canParse(text)) return null;
  const url = new URL(text);
  const host = url.hostname;
  // A trailing dot ("localhost.") is the same host and would slip past the checks below.
  const named =
    host.includes(".") && !host.endsWith(".") && !/^[\d.]+$/.test(host) && !host.includes(":");
  if (url.protocol !== "https:" || !named || url.port || url.username || url.password) return null;
  if (/\.(local|localhost|internal|intranet|lan|corp|home|private|arpa)$/i.test(host)) return null;
  return url.href;
}

async function addSource(request: Request, db: Db): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const name = words(body?.name, 100);
  const url = feedUrl(body?.url);
  const city = words(body?.city, 100);
  const timezone = words(body?.timezone, 60);
  if (!name) return refuse("name is needed, up to 100 characters", 400);
  if (!url) return refuse("url must be an https address on a named host", 400);
  if (!city) return refuse("city is needed", 400);
  if (!timezone || !isTimeZone(timezone)) return refuse("timezone must be an IANA name", 400);
  // The library's feed is known by its host, so the form needs no kind (design 0005, F1.7).
  const kind = isBiblioCommons(url) ? "bibliocommons" : "ical";
  const id = await db.addSource({ name, url, city, timezone, kind });
  if (!id) return refuse("That address is already a source", 409);
  console.log(`admin: source ${id} added`);
  return json({ id }, 201);
}

/**
 * A time with its offset ("2026-12-05T19:00:00-08:00" or ending in Z), or an invalid date. A
 * time without one would be read as UTC here, hours away from what the person meant.
 */
const instant = (value: unknown): Date =>
  new Date(typeof value === "string" && /(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : Number.NaN);

// Up to what a Postgres integer holds.
const wholeNumber = (value: unknown, min: number): number | null | undefined =>
  value === undefined || value === null || value === ""
    ? null
    : typeof value === "number" && Number.isInteger(value) && value >= min && value <= 2 ** 31 - 1
      ? value
      : undefined; // given, and wrong

async function addPlan(request: Request, db: Db, now: Date): Promise<Response> {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const b = body ?? {};
  const title = words(b.title, 200);
  const city = words(b.city, 100);
  const timezone = words(b.timezone, 60);
  const venue = words(b.venue, 300);
  const meetPoint = words(b.meetPoint, 300);
  const description = typeof b.description === "string" ? b.description.trim() : "";
  const noTags = b.tags === undefined || b.tags === null;
  const tags = Array.isArray(b.tags) ? b.tags.map((t) => words(t, 40)) : noTags ? [] : [null];
  const startsAt = instant(b.startsAt);
  const noEnd = b.endsAt === undefined || b.endsAt === null;
  const endsAt = noEnd ? null : instant(b.endsAt);
  const capacity = wholeNumber(b.capacity, 1);
  const priceCents = wholeNumber(b.priceCents, 0);

  if (!title) return refuse("title is needed, up to 200 characters", 400);
  if (!venue) return refuse("venue is needed", 400);
  if (!meetPoint) return refuse("meetPoint is needed: where exactly people find each other", 400);
  if (!city) return refuse("city is needed", 400);
  if (!timezone || !isTimeZone(timezone)) return refuse("timezone must be an IANA name", 400);
  if (description.length > 4000) return refuse("description is up to 4000 characters", 400);
  if (tags.length > 10 || tags.includes(null)) {
    return refuse("tags must be a list of up to 10 short words", 400);
  }
  if (!(startsAt.getTime() > now.getTime())) {
    return refuse("startsAt must be a time still to come, with its offset", 400);
  }
  if (endsAt && !(endsAt.getTime() > startsAt.getTime())) {
    return refuse("endsAt must be after startsAt", 400);
  }
  if (capacity === undefined) return refuse("capacity must be a whole number, 1 or more", 400);
  if (priceCents === undefined) {
    return refuse("priceCents must be a whole number of cents, 0 for free", 400);
  }
  const plan: NewPlan = {
    title,
    description,
    tags: tags as string[],
    city,
    timezone,
    venue,
    meetPoint,
    startsAt,
    endsAt,
    capacity,
    priceCents,
  };
  const id = await db.addPlan(plan);
  console.log(`admin: plan ${id} added`);
  return json({ id }, 201);
}

const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const between = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** A weekly plan, entered once (design 0006, section 5). The import makes its sessions. */
async function addSeries(request: Request, db: Db): Promise<Response> {
  const b = ((await request.json().catch(() => null)) as Record<string, unknown> | null) ?? {};
  const title = words(b.title, 200);
  const city = words(b.city, 100);
  const timezone = words(b.timezone, 60);
  const venue = words(b.venue, 300);
  const meetPoint = words(b.meetPoint, 300);
  const description = typeof b.description === "string" ? b.description.trim() : "";
  const noTags = b.tags === undefined || b.tags === null;
  const tags = Array.isArray(b.tags) ? b.tags.map((t) => words(t, 40)) : noTags ? [] : [null];

  if (!title) return refuse("title is needed, up to 200 characters", 400);
  if (!venue) return refuse("venue is needed", 400);
  if (!meetPoint) return refuse("meetPoint is needed: where exactly people find each other", 400);
  if (!city) return refuse("city is needed", 400);
  if (!timezone || !isTimeZone(timezone)) return refuse("timezone must be an IANA name", 400);
  if (description.length > 4000) return refuse("description is up to 4000 characters", 400);
  if (tags.length > 10 || tags.includes(null)) {
    return refuse("tags must be a list of up to 10 short words", 400);
  }
  if (!between(b.weekday, 0, 6)) return refuse("weekday must be 0 (Sunday) to 6 (Saturday)", 400);
  if (typeof b.startsAt !== "string" || !LOCAL_TIME.test(b.startsAt)) {
    return refuse('startsAt must be a local time, "18:30"', 400);
  }
  if (!between(b.minutes, 1, 24 * 60)) return refuse("minutes must be 1 to 1440", 400);
  if (!between(b.capacity, 1, 2 ** 31 - 1)) {
    return refuse("capacity must be a whole number, 1 or more", 400);
  }
  const series: NewSeries = {
    title,
    description,
    tags: tags as string[],
    city,
    timezone,
    venue,
    meetPoint,
    weekday: b.weekday,
    startsAt: b.startsAt,
    minutes: b.minutes,
    capacity: b.capacity,
  };
  const id = await db.addSeries(series, OWNER);
  console.log(`admin: series ${id} added`);
  return json({ id }, 201);
}
