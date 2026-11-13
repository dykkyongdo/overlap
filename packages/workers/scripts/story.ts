// Plays Sam's story (design 0001, section 1) end to end, locally: four days in about a minute.
//
//   Terminal 1:  pnpm --filter @overlap/agent dev:story   # wrangler dev, Temporal calls to :7244
//   Terminal 2:  pnpm story
//
// Real: the agent Worker and its Durable Object, Claude (two turns, a few cents), Postgres, the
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
// It drives the agent from outside, as Twilio and the owner would: it runs the agent's
// fake-inbound script and reads ADMIN_TOKEN from packages/agent/.dev.vars, by path, and imports
// nothing from packages/agent. A local dev script only; nothing in production runs it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import {
  followUpTime,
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

/** One text from Sam, signed as Twilio signs it, through the existing fake-inbound script. */
function sam(body: string) {
  const script = fileURLToPath(new URL("scripts/fake-inbound.ts", AGENT_DIR));
  execFileSync(process.execPath, [script, "--from", PHONE, "--", body], {
    stdio: ["ignore", "ignore", "inherit"],
  });
}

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

/** A saved text of this kind to Sam, once it exists. */
const saved = (kind: string) => async () => {
  const [row] = await sql<{ body: string }[]>`
    select body from messages where phone = ${PHONE} and direction = 'out' and kind = ${kind}
    order by created_at desc, id desc limit 1`;
  return row?.body;
};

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
  await sql`delete from messages where phone = ${PHONE}`;
  await sql`delete from people where phone = ${PHONE} or id = ${PERSON}`; // passes cascade
  await sql`delete from plans where id = ${PLAN}`;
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

  // The transcript, as saved.
  const rows = await sql<{ direction: string; kind: string; body: string }[]>`
    select direction, kind, body from messages where phone = ${PHONE} order by created_at, id`;
  console.log("\nIn messages:");
  for (const r of rows) {
    console.log(`  ${r.direction === "in" ? "Sam " : "    "} ${r.kind.padEnd(9)} ${r.body}`);
  }
  console.log("\nThe story played out. The Worker's log (terminal 1) has the two turns' cost.");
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
    activities: createActivities(sql),
  });
  await worker.runUntil(story());
} catch (error) {
  failed = true;
  console.error(`\nstory: ${(error as Error).message}`);
} finally {
  server?.close();
  await env?.teardown();
  await sql.end();
}
process.exit(failed ? 1 : 0);
