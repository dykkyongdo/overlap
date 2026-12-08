// Plays Sam's story (design 0001, section 1), the two-member story (design 0004, section 1) and
// a standing ask found by the daily import (design 0005, section 7) end to end, locally: days
// in about a minute.
//
//   Terminal 1:  pnpm --filter @overlap/agent dev:story   # wrangler dev, Temporal calls to :7244
//   Terminal 2:  pnpm story
//
// Real: the agent Worker and its Durable Objects, Claude (four turns, a few cents), Postgres, the
// workflows and their activities. Not real: Temporal. The workflows run on Temporal's
// time-skipping test server, so the reminder and the day-after question come in seconds, and
// this script answers the agent's three HTTP calls (start, signal, cancel) on its behalf.
// ponytail: a stand-in for Temporal's HTTP API, which M3 and M4 ran for real; the test server has
// no HTTP API of its own.
//
// Two clocks: only Temporal's skips. The Worker and Postgres stay on real time, so before Sam's
// last text the plan is moved to yesterday, or the agent would read "How was it?" about a plan
// that hasn't happened yet. The workflow has stopped reading the plan by then.
//
// Every step is checked in Postgres; the first miss stops the run with exit 1. What it leaves in
// Postgres stays for a look, and the next run deletes it first.
//
// The second member, Priya, is seeded already holding a pass to the same plan and wanting
// company. ponytail: her sign-up and her own ask aren't played; they'd be a browser and another
// Claude turn, and the sign-up page has its own tests.
//
// The import reads one feed, the story's own, supplied in place of fetch: every other source in
// the local database is recorded as "story: not fetched" until its next real import.
//
// It drives the agent from outside, as Twilio and the owner would: it runs the agent's
// fake-inbound script and reads ADMIN_TOKEN from packages/agent/.dev.vars, by path, and imports
// nothing from packages/agent. A local dev script only; nothing in production runs it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import {
  followUpTime,
  introWorkflowId,
  localDayAt,
  nextTextingTime,
  passWorkflowId,
  reminderTime,
  TASK_QUEUE,
} from "@overlap/shared";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, DefaultLogger, Runtime, Worker } from "@temporalio/worker";
import postgres from "postgres";
import { createActivities } from "../src/activities.ts";

const TZ = "America/Vancouver";
const PHONE = "+16045550100";
const PERSON = "00000000-0000-4000-8000-00000000500a";
const PLAN = "00000000-0000-4000-8000-00000000500b";
const PRIYA_PHONE = "+16045550101";
const PRIYA = "00000000-0000-4000-8000-00000000500c";
const SOURCE = "00000000-0000-4000-8000-00000000500d";
const FEED = "https://story.example/climbing.ics";
const TEMPORAL_PORT = 7244; // dev:story points the agent here
const AGENT = "http://localhost:8787";
const AGENT_DIR = new URL("../../agent/", import.meta.url);

const sql = postgres(
  process.env.DATABASE_URL ?? "postgres://overlap:overlap@localhost:5433/overlap",
  { transform: postgres.camel, onnotice: () => {} },
);

Runtime.install({ logger: new DefaultLogger("WARN") });
/** Set at the bottom, inside the try, so a failed start still tears down what did start. */
let env!: TestWorkflowEnvironment;
let server: Server | undefined;
/** Workflow ids the agent started through the stand-in, so a step can wait for its start. */
const started = new Set<string>();

/** Test-server time in Vancouver, for the log: "Mon 10:00". */
async function clock() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(await env.currentTimeMs());
}

async function step(what: string) {
  console.log(`[${await clock()}] ${what}`);
}

/** Polls `check` every half second until it gives a value; after `ms`, fails with `what`. */
async function until<T>(what: string, check: () => Promise<T | undefined>, ms = 120_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Moves Temporal's clock to `at`, if it's ahead. Safe in either order: a workflow timer made
 * after the jump works its time out from the new clock, so it fires at once or not at all.
 */
async function skipTo(at: Date) {
  const now = await env.currentTimeMs();
  if (at.getTime() > now) await env.sleep(at.getTime() - now + 1_000);
}

/** One text from a member, signed as Twilio signs it, through the existing fake-inbound script. */
function textFrom(phone: string, body: string) {
  const script = fileURLToPath(new URL("scripts/fake-inbound.ts", AGENT_DIR));
  execFileSync(process.execPath, [script, "--from", phone, "--", body], {
    stdio: ["ignore", "ignore", "inherit"],
  });
}
const sam = (body: string) => textFrom(PHONE, body);
const priya = (body: string) => textFrom(PRIYA_PHONE, body);

/** The owner's token: the environment, else packages/agent/.dev.vars. Never printed. */
function adminToken(): string {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  try {
    const vars = readFileSync(new URL(".dev.vars", AGENT_DIR), "utf8");
    const token = /^ADMIN_TOKEN=(.+)$/m.exec(vars)?.[1]?.trim();
    if (token) return token;
  } catch {}
  throw new Error("no ADMIN_TOKEN in packages/agent/.dev.vars or the environment");
}

/** A saved text of this kind to a member (Sam, unless told), once it exists. */
const saved =
  (kind: string, phone = PHONE) =>
  async () => {
    const [row] = await sql<{ body: string }[]>`
    select body from messages where phone = ${phone} and direction = 'out' and kind = ${kind}
    order by created_at desc, id desc limit 1`;
    return row?.body;
  };

/** Every text overlap has sent this member, oldest first. */
const sentTo = (phone: string) => sql<{ kind: string; body: string }[]>`
  select kind, body from messages where phone = ${phone} and direction = 'out'
  order by created_at, id`;

/** The newest text to a member, once there are more than `after` of them. */
const nextTo = (phone: string, after: number) => async () => {
  const rows = await sentTo(phone);
  return rows.length > after ? rows.at(-1)?.body : undefined;
};

/** Rule 1: the other member's first name is in the "introduced" text and in no other. */
async function namesOnlyWhenIntroduced() {
  for (const [phone, other] of [
    [PHONE, "Priya"],
    [PRIYA_PHONE, "Sam"],
  ] as const) {
    const leak = (await sentTo(phone)).find(
      (m) => m.kind !== "intro_introduced" && m.body.includes(other),
    );
    if (leak) throw new Error(`a ${leak.kind} text to ${phone} names ${other}`);
  }
}

interface PassRow {
  id: string;
  planId: string;
  status: string;
  asked: boolean;
  feedback: string | null;
  feedbackNote: string | null;
}
const passRow = async () => {
  const [row] = await sql<PassRow[]>`
    select id, plan_id, status, asked, feedback, feedback_note from passes where person_id = ${PERSON}`;
  return row;
};

async function seed() {
  await sql`delete from messages where phone in (${PHONE}, ${PRIYA_PHONE})`;
  // Reports outlive their member (decision 0021), so the last run's go by hand.
  await sql`delete from reports where person_id in (${PERSON}, ${PRIYA})`;
  // Passes, introductions and blocks cascade.
  await sql`delete from people where phone in (${PHONE}, ${PRIYA_PHONE}) or id in (${PERSON}, ${PRIYA})`;
  await sql`delete from plans where id = ${PLAN} or source_id = ${SOURCE}`;
  await sql`delete from sources where id = ${SOURCE} or url = ${FEED}`;
  // An approved source, so a plan from it may go out at once (decision 0036).
  await sql`
    insert into sources (id, name, url, city, timezone, status, approved_by, approved_at)
    values (${SOURCE}, 'Story climbing gym', ${FEED}, 'Vancouver', ${TZ}, 'approved', 'owner',
            now())`;
  const startsAt = localDayAt(new Date(), TZ, 3, 18);
  await sql`
    insert into people (id, phone, first_name, city, timezone, about)
    values (${PERSON}, ${PHONE}, 'Sam', 'Vancouver', ${TZ},
            'Wants an easy evening run crew. New to Vancouver.')`;
  await sql`
    insert into plans (id, title, description, tags, city, timezone, venue, meet_point, starts_at)
    values (${PLAN}, '5k run + coffee', 'An easy social 5k along the seawall, then coffee.',
            ${["running", "social"]}, 'Vancouver', ${TZ}, 'Kits Beach', 'the Kits pool steps',
            ${startsAt})`;
  // Priya already said yes to the same plan, and asked at sign-up for someone to go with.
  await sql`
    insert into people (id, phone, first_name, city, timezone, about, wants_company)
    values (${PRIYA}, ${PRIYA_PHONE}, 'Priya', 'Vancouver', ${TZ},
            'Runs a few times a week. Would rather not turn up alone.', true)`;
  await sql`
    insert into passes (person_id, plan_id, reason, fit, status, asked, sent_at, answered_at)
    values (${PRIYA}, ${PLAN}, 'You asked about an easy run.', 'good', 'accepted', true, now(), now())`;
  return startsAt;
}

async function story() {
  const startsAt = await seed();
  const weekday = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, weekday: "long" })
    .format(startsAt)
    .toLowerCase();
  await step(`Seeded Sam and "5k run + coffee", ${weekday} at 6 pm`);

  // 1. Sam asks; Claude searches, queues a pass and replies.
  sam(`anyone up for a run ${weekday} evening?`);
  const pass = await until("a pass (is wrangler dev running with dev:story?)", passRow);
  if (pass.planId !== PLAN) throw new Error(`Claude queued another plan: ${pass.planId}`);
  if (pass.status !== "suggested" || !pass.asked) {
    throw new Error(`the pass is ${pass.status}, asked ${pass.asked}; expected suggested, asked`);
  }
  const workflowId = passWorkflowId(pass.id);
  await until("the pass's workflow to start", async () => started.has(workflowId) || undefined);
  await step(`Agent replied: ${await until("the agent's reply", saved("reply"))}`);
  await step("A suggested pass, asked for, and its workflow running");

  // 2. The owner approves; the offer goes out within texting hours.
  const res = await fetch(`${AGENT}/admin/passes/${pass.id}/approve`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken()}` },
  });
  if (res.status !== 202) throw new Error(`approve answered ${res.status}: ${await res.text()}`);
  await step("Owner approved");
  const offer = await until("the offer", async () => {
    await skipTo(nextTextingTime(new Date(await env.currentTimeMs()), TZ));
    return saved("offer")();
  });
  await step(`Offer: ${offer}`);

  // 3. Sam says yes (the fast path, no Claude).
  sam("yes!");
  await until("the pass to be accepted", async () =>
    (await passRow())?.status === "accepted" ? true : undefined,
  );
  await step(`Sam: yes!  ->  ${await until("You're in", saved("youre_in"))}`);

  await introduction();

  // 4. The day before: the reminder.
  const reminder = await until("the reminder", async () => {
    const at = reminderTime(startsAt, TZ, new Date(await env.currentTimeMs()));
    if (at) await skipTo(at);
    return saved("reminder")();
  });
  await step(`Reminder: ${reminder}`);

  // 5. The day after: how was it?
  const followUp = await until("the day-after question", async () => {
    await skipTo(followUpTime(startsAt, TZ));
    return saved("follow_up")();
  });
  await step(`Day after: ${followUp}`);

  // 6. Sam answers in their own words; Claude records it. The plan moves to yesterday first.
  await sql`update plans set starts_at = ${localDayAt(new Date(), TZ, -1, 18)} where id = ${PLAN}`;
  sam("loved it, a bit fast though");
  const heard = await until("the feedback", async () => {
    const row = await passRow();
    return row?.feedback ? row : undefined;
  });
  if (heard.feedback !== "loved") throw new Error(`feedback is ${heard.feedback}, not loved`);
  if (!heard.feedbackNote) throw new Error("no note was recorded with the feedback");
  await step(`Feedback: ${heard.feedback}, "${heard.feedbackNote}"`);
  await step(`Thanks: ${await until("the thanks", saved("thanks"))}`);

  // Checked before the report: its "who" question names Sam to Priya, as it should by then.
  await namesOnlyWhenIntroduced();
  await report();
  await standingAsk();

  // The transcripts, as saved.
  for (const [name, phone] of [
    ["Sam", PHONE],
    ["Priya", PRIYA_PHONE],
  ] as const) {
    const rows = await sql<{ direction: string; kind: string; body: string }[]>`
      select direction, kind, body from messages where phone = ${phone} order by created_at, id`;
    console.log(`\n${name}'s messages:`);
    for (const r of rows) {
      const who = r.direction === "in" ? name.padEnd(5) : "     ";
      console.log(`  ${who} ${r.kind.padEnd(16)} ${r.body}`);
    }
  }
  console.log("\nThe story played out. The Worker's log (terminal 1) has the four turns' cost.");
}

/**
 * Design 0004, section 1: Sam asks for someone to go with, the owner approves, each is asked
 * with no name, both say yes, and only then do the first names go out.
 */
async function introduction() {
  // Sam asks; Claude looks for company and proposes the introduction. It never learns who.
  const heard = (await sentTo(PHONE)).length;
  sam("is anyone else going that I could walk in with?");
  const intro = await until("an introduction (did Claude call propose_intro?)", async () => {
    const [row] = await sql<{ id: string; otherId: string; status: string }[]>`
      select id, other_id, status from intros where asker_id = ${PERSON} and plan_id = ${PLAN}`;
    return row;
  });
  if (intro.otherId !== PRIYA) throw new Error(`the introduction is to ${intro.otherId}`);
  if (intro.status !== "suggested") throw new Error(`the introduction is ${intro.status}`);
  const workflowId = introWorkflowId(intro.id);
  await until("the introduction's workflow", async () => started.has(workflowId) || undefined);
  const status = async () =>
    (await sql<{ status: string }[]>`select status from intros where id = ${intro.id}`)[0]?.status;
  // Claude's reply comes after its tools, so wait for it: the owner can't be faster than the turn.
  await step(`Agent replied: ${await until("the reply about company", nextTo(PHONE, heard))}`);
  await step("An introduction waits for the owner. Priya has heard nothing");
  if ((await sentTo(PRIYA_PHONE)).length) throw new Error("Priya was texted before the approval");

  // The owner approves; each gets their own question, with no name in it.
  const res = await fetch(`${AGENT}/admin/intros/${intro.id}/approve`, {
    method: "POST",
    headers: { authorization: `Bearer ${adminToken()}` },
  });
  if (res.status !== 202) throw new Error(`approve answered ${res.status}: ${await res.text()}`);
  await step("Owner approved the introduction");
  await until("the introduction to be offered", async () => {
    await skipTo(nextTextingTime(new Date(await env.currentTimeMs()), TZ));
    return (await status()) === "offered" ? true : undefined;
  });
  await step(`To Sam: ${await until("Sam's question", saved("intro_offer"))}`);
  await step(`To Priya: ${await until("Priya's question", saved("intro_offer", PRIYA_PHONE))}`);
  await namesOnlyWhenIntroduced();

  // Both say yes (the fast path, no Claude). The first yes releases nothing.
  const before = (await sentTo(PHONE)).length;
  sam("yes");
  await step(`Sam: yes  ->  ${await until("the reply to Sam's yes", nextTo(PHONE, before))}`);
  if ((await status()) !== "offered") throw new Error("one yes was enough to end the question");
  priya("yes");
  await until("the introduction to be made", async () => {
    await skipTo(nextTextingTime(new Date(await env.currentTimeMs()), TZ));
    return (await status()) === "introduced" ? true : undefined;
  });
  const toSam = await until("Sam's introduction", saved("intro_introduced"));
  const toPriya = await until("Priya's introduction", saved("intro_introduced", PRIYA_PHONE));
  if (!toSam.includes("Priya") || !toPriya.includes("Sam")) {
    throw new Error("an introduction text is missing the other's first name");
  }
  if (!toSam.includes("the Kits pool steps") || !toPriya.includes("the Kits pool steps")) {
    throw new Error("an introduction text is missing the meeting point");
  }
  await step(`Priya: yes  ->  to Sam: ${toSam}`);
  await step(`                to Priya: ${toPriya}`);
}

/**
 * Afterwards Priya reports Sam. Picking him from the list keeps the two apart at once, before
 * anyone reads the report, and Sam is told nothing (decision 0024, rule 2).
 */
async function report() {
  const samHeard = (await sentTo(PHONE)).length;
  let heard = (await sentTo(PRIYA_PHONE)).length;
  for (const body of ["REPORT", "1", "1"]) {
    priya(body);
    const reply = await until(`the reply to Priya's "${body}"`, nextTo(PRIYA_PHONE, heard));
    heard = (await sentTo(PRIYA_PHONE)).length;
    await step(`Priya: ${body}  ->  ${reply}`);
  }
  const filed = await until("the report to name Sam", async () => {
    const [row] = await sql<{ kind: string; handled: boolean; apart: boolean }[]>`
      select kind, handled_at is not null as handled, kept_apart(${PERSON}, ${PRIYA}) as apart
      from reports where person_id = ${PRIYA} and about_person_id = ${PERSON}`;
    return row;
  });
  const [block] = await sql`
    select 1 from blocks where person_a = least(${PERSON}::uuid, ${PRIYA}::uuid)
      and person_b = greatest(${PERSON}::uuid, ${PRIYA}::uuid)`;
  if (!block || !filed.apart) throw new Error("the two aren't kept apart");
  if (filed.handled) throw new Error("the report is already handled");
  if (filed.kind !== "uncomfortable") throw new Error(`the report is ${filed.kind}`);
  if ((await sentTo(PHONE)).length !== samHeard) throw new Error("Sam was texted about the report");
  await step("Sam and Priya are kept apart; the report waits for the owner; Sam heard nothing");
}

/**
 * The story's feed: two climbing nights from the approved source, 10 and 11 days out on real
 * time, so both are still ahead of Temporal's clock, which has run days ahead by now.
 */
async function storyFeed(url: string): Promise<string> {
  if (url !== FEED) throw new Error("story: not fetched");
  const ics = (days: number) =>
    new Date(Date.now() + days * 86_400_000).toISOString().replace(/[-:]|\.\d+/g, "");
  const event = (uid: string, days: number) =>
    `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:${ics(days)}\r\nSUMMARY:Climbing night\r\nLOCATION:The Hive\r\nDESCRIPTION:Bouldering for all levels.\r\nEND:VEVENT\r\n`;
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${event("story-1", 10)}${event("story-2", 11)}END:VCALENDAR\r\n`;
}

/** Sam's passes to the story source's plans. */
const askPasses = () => sql<{ id: string; status: string }[]>`
  select p.id, p.status from passes p join plans pl on pl.id = p.plan_id
  where p.person_id = ${PERSON} and pl.source_id = ${SOURCE}`;

/**
 * Design 0005, section 7: Sam keeps a standing ask; the next import brings a climbing night from
 * an approved source, and it goes out at once, once. A second import the same week sends nothing,
 * though the feed has another climbing night.
 */
async function standingAsk() {
  const heard = (await sentTo(PHONE)).length;
  sam("tell me whenever there's a climbing night");
  const ask = await until("a standing ask (did Claude call keep_standing_ask?)", async () => {
    const [row] = await sql<{ words: string }[]>`
      select words from standing_asks where person_id = ${PERSON} and status = 'active'`;
    return row;
  });
  if (!/climb/i.test(ask.words)) throw new Error(`the standing ask is "${ask.words}"`);
  await step(`Agent replied: ${await until("the reply about the ask", nextTo(PHONE, heard))}`);
  await step(`Standing ask kept: "${ask.words}"`);

  const runImport = async () => {
    const result = await env.client.workflow.execute("ImportWorkflow", {
      workflowId: `story-import-${Date.now()}`,
      taskQueue: TASK_QUEUE,
    });
    // A feed that fails is recorded, not thrown, so check it here rather than time out later.
    const [src] = await sql<{ last_error: string | null }[]>`
      select last_error from sources where id = ${SOURCE}`;
    if (src?.last_error) throw new Error(`the story's feed: ${src.last_error}`);
    await step(`Import: ${result}`);
    return result;
  };
  await runImport();
  const [pass] = await until("the standing ask's pass", async () => {
    const rows = await askPasses();
    return rows.length ? rows : undefined;
  });
  if (!pass) throw new Error("no pass");
  const offer = await until("the standing ask's text", async () => {
    await skipTo(nextTextingTime(new Date(await env.currentTimeMs()), TZ));
    const [m] = await sql<{ body: string }[]>`
      select body from messages where pass_id = ${pass.id} and kind = 'offer'`;
    return m?.body;
  });
  if (!offer.includes("You asked me to tell you about")) throw new Error(`the text: ${offer}`);
  await step(`Offer, with no person in between: ${offer}`);

  const again = await runImport();
  if (!/\b0 standing asks$/.test(again)) throw new Error(`the second import: ${again}`);
  const [plans] = await sql<{ n: number }[]>`
    select count(*)::int as n from plans where source_id = ${SOURCE}`;
  if (plans?.n !== 2) throw new Error(`${plans?.n} story plans, not 2`);
  const passes = await askPasses();
  if (passes.length !== 1) throw new Error(`${passes.length} passes for one ask in one week`);
  await step("A second import the same week: nothing more for that ask");
}

/**
 * The agent's three calls to Temporal (packages/agent/src/temporal.ts), passed to the test
 * server's client, with the answers temporal.ts expects: 409 for a second start of an id, 404
 * for a workflow that can't be found.
 */
function serveTemporal() {
  const ROUTE =
    /^\/api\/v1\/namespaces\/[^/]+\/workflows\/([^/]+)(?:\/signal\/([^/]+)|\/(cancel))?$/;
  const read = async (req: IncomingMessage) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    return body ? JSON.parse(body) : {};
  };
  return createServer(async (req, res) => {
    const reply = (status: number, message = "") => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ message }));
    };
    const m = ROUTE.exec(req.url ?? "");
    if (req.method !== "POST" || !m) return reply(404, "no such route");
    const id = decodeURIComponent(m[1] ?? "");
    const body = await read(req);
    try {
      if (m[2]) {
        await env.client.workflow
          .getHandle(id)
          .signal(decodeURIComponent(m[2]), ...(body.input ?? []));
      } else if (m[3]) {
        await env.client.workflow.getHandle(id).cancel();
      } else {
        await env.client.workflow.start(body.workflowType.name, {
          workflowId: id,
          taskQueue: body.taskQueue.name,
          args: body.input ?? [],
          workflowIdReusePolicy: "REJECT_DUPLICATE",
        });
        started.add(id);
      }
      reply(200);
    } catch (error) {
      const name = (error as Error).name;
      if (name === "WorkflowExecutionAlreadyStartedError") {
        return reply(409, "WorkflowExecutionAlreadyStartedFailure");
      }
      if (name === "WorkflowNotFoundError") return reply(404, "not found");
      reply(500, String(error));
    }
  }).listen(TEMPORAL_PORT);
}

let failed = false;
try {
  env = await TestWorkflowEnvironment.createTimeSkipping();
  server = serveTemporal();
  const worker = await Worker.create({
    connection: env.nativeConnection,
    namespace: env.namespace ?? "default",
    taskQueue: TASK_QUEUE,
    workflowBundle: await bundleWorkflowCode({
      workflowsPath: fileURLToPath(new URL("../src/workflows.ts", import.meta.url)),
      logger: { log() {}, trace() {}, debug() {}, info() {}, warn() {}, error() {} },
    }),
    activities: createActivities(sql, undefined, storyFeed),
  });
  await worker.runUntil(story());
} catch (error) {
  failed = true;
  // A refused connection (Postgres isn't up) is an AggregateError with no message of its own.
  const cause = (error as AggregateError).errors?.[0] ?? error;
  console.error(`\nstory: ${(cause as Error).message || cause}`);
} finally {
  server?.close();
  await env?.teardown();
  await sql.end();
}
process.exit(failed ? 1 : 0);
