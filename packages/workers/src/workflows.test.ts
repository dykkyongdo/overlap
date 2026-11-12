// The workflows against Temporal's time-skipping test server: days of waiting run in
// milliseconds. Activities are in-memory fakes; activities.test.ts covers the SQL.

import { followUpTime, localDayAt, WORKFLOW_TYPES } from "@overlap/shared";
import { ApplicationFailure } from "@temporalio/activity";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import {
  bundleWorkflowCode,
  DefaultLogger,
  Runtime,
  Worker,
  type WorkflowBundle,
} from "@temporalio/worker";
import { afterAll, beforeAll, expect, test } from "vitest";
import type { Activities, PassPlan, PassText } from "./activities.ts";
import { answer, approve, feedback, newPlan, PassWorkflow, RequestWorkflow } from "./workflows.ts";

const TZ = "America/Vancouver";
const DAY = 86_400_000;
const HOUR = 3_600_000;

let env: TestWorkflowEnvironment;
let bundle: WorkflowBundle;
let n = 0;

beforeAll(async () => {
  Runtime.install({ logger: new DefaultLogger("WARN") });
  env = await TestWorkflowEnvironment.createTimeSkipping();
  bundle = await bundleWorkflowCode({
    workflowsPath: new URL("./workflows.ts", import.meta.url).pathname,
    logger: { log() {}, trace() {}, debug() {}, info() {}, warn() {}, error() {} },
  });
}, 120_000);

afterAll(() => env?.teardown());

/** In-memory activities: one plan, and a log of what was sent and when (test-server time). */
function fakes(plan: PassPlan) {
  const log = {
    texts: [] as { kind: PassText | "request_expired"; at: number }[],
    statuses: [] as string[],
    feedback: undefined as [string, string | null, boolean | null] | undefined,
    searches: 0,
    published: false,
    queuedPass: undefined as string | undefined,
    foundAt: Number.NaN,
  };
  const at = () => env.currentTimeMs();
  const activities: Activities = {
    getPassPlan: async () => ({ ...plan }),
    canSend: async () => ({ ok: true }),
    setPassStatus: async (_id, status) => void log.statuses.push(status),
    sendPassText: async (_id, kind) => void log.texts.push({ kind, at: await at() }),
    recordFeedback: async (_id, f, note, seeAgain) => {
      log.feedback = [f, note, seeAgain];
    },
    getRequest: async () => ({ expiresAt: plan.startsAt }),
    queuePassForRequest: async (_id, passId) => {
      log.searches++;
      if (log.published) log.queuedPass = passId;
      return log.published;
    },
    setRequestStatus: async (_id, status) => {
      log.statuses.push(status);
      if (status === "found") log.foundAt = await at();
    },
    sendRequestExpired: async () =>
      void log.texts.push({ kind: "request_expired", at: await at() }),
  };
  return { log, activities };
}

/**
 * maxCachedWorkflows 0: no workflow stays in memory, so every step replays from history. That
 * checks the workflows are deterministic, and a stopped worker's queue holds nothing back.
 */
const worker = (activities: Activities, taskQueue: string) =>
  Worker.create({
    connection: env.nativeConnection,
    taskQueue,
    workflowBundle: bundle,
    activities,
    maxCachedWorkflows: 0,
  });

/** A plan `days` days from the test server's now, at 6 pm Vancouver time. */
async function planIn(days: number): Promise<PassPlan> {
  const now = new Date(await env.currentTimeMs());
  return { startsAt: localDayAt(now, TZ, days, 18).getTime(), timezone: TZ, status: "live" };
}

const kinds = (log: ReturnType<typeof fakes>["log"]) => log.texts.map((t) => t.kind);
const sentAt = (log: ReturnType<typeof fakes>["log"], kind: string) =>
  log.texts.find((t) => t.kind === kind)?.at ?? Number.NaN;

test("approve, yes, reminder, follow-up and feedback", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    });
    await h.signal(approve);
    await h.signal(answer, true);
    await h.signal(feedback, "loved", "a bit fast though", true);
    return h.result();
  });

  expect(result).toBe("done");
  expect(kinds(log)).toEqual(["offer", "youre_in", "reminder", "follow_up", "thanks"]);
  expect(log.statuses).toEqual(["approved", "sent", "accepted"]);
  expect(log.feedback).toEqual(["loved", "a bit fast though", true]);
  // 10 am the day before and the day after, Vancouver time.
  const start = new Date(plan.startsAt);
  expect(sentAt(log, "reminder")).toBeCloseTo(localDayAt(start, TZ, -1, 10).getTime(), -5);
  expect(sentAt(log, "follow_up")).toBeCloseTo(followUpTime(start, TZ).getTime(), -5);
});

test("a plan moved after they said yes moves the reminder", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  // The host moves it a day later right after Sam says yes.
  const send = activities.sendPassText;
  activities.sendPassText = async (id, kind) => {
    if (kind === "youre_in") plan.startsAt += DAY;
    return send(id, kind);
  };
  const taskQueue = `q${n++}`;
  await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    });
    await h.signal(approve);
    await h.signal(answer, true);
    return h.result();
  });

  const moved = new Date(plan.startsAt);
  expect(kinds(log)).toEqual(["offer", "youre_in", "reminder", "follow_up"]);
  expect(sentAt(log, "reminder")).toBeCloseTo(localDayAt(moved, TZ, -1, 10).getTime(), -5);
});

test("a no ends it kindly; no approval expires at the plan's start", async () => {
  const no = fakes(await planIn(2));
  const unapproved = fakes(await planIn(2));
  const q1 = `q${n++}`;
  const q2 = `q${n++}`;
  // One after the other: the test server's clock is shared, so one workflow's wait would skip
  // time under the other's running step and time it out.
  const declined = await (await worker(no.activities, q1)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${q1}`,
      taskQueue: q1,
    });
    await h.signal(approve);
    await h.signal(answer, false);
    return h.result();
  });
  const expired = await (await worker(unapproved.activities, q2)).runUntil(
    env.client.workflow.execute(PassWorkflow, {
      args: ["p2"],
      workflowId: `pass-${q2}`,
      taskQueue: q2,
    }),
  );

  expect(declined).toBe("declined");
  expect(kinds(no.log)).toEqual(["offer", "no_worries"]);
  expect(expired).toBe("not approved");
  expect(kinds(unapproved.log)).toEqual([]);
  expect(unapproved.log.statuses).toEqual(["expired"]);
});

test("a request finds a plan published later, woken by newPlan", async () => {
  // Its own test server: once a workflow has started an abandoned child, the time-skipping
  // server stopped skipping time for the tests after it (Temporal 1.24.0's test server).
  const shared = env;
  env = await TestWorkflowEnvironment.createTimeSkipping();
  try {
    const { log, activities } = fakes(await planIn(5));
    const taskQueue = `q${n++}`;
    const startedAt = await env.currentTimeMs();
    const result = await (await worker(activities, taskQueue)).runUntil(async () => {
      const h = await env.client.workflow.start(RequestWorkflow, {
        args: ["r1"],
        workflowId: `request-${taskQueue}`,
        taskQueue,
      });
      while (log.searches < 1) await new Promise((r) => setTimeout(r, 10)); // nothing fits yet
      log.published = true;
      await h.signal(newPlan);
      return h.result();
    });

    expect(result).toBe("found");
    expect(log.queuedPass).toBeDefined();
    // Found by the signal, not by the next 6-hourly look.
    expect(log.foundAt).toBeLessThan(startedAt + 6 * HOUR);
    expect(log.searches).toBe(2);
  } finally {
    await env.teardown();
    env = shared;
  }
}, 30_000);

test("a request with nothing found expires and says so", async () => {
  const { log, activities } = fakes(await planIn(2));
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(
    env.client.workflow.execute(RequestWorkflow, {
      args: ["r1"],
      workflowId: `request-${taskQueue}`,
      taskQueue,
    }),
  );
  expect(result).toBe("expired");
  expect(kinds(log)).toEqual(["request_expired"]);
  expect(log.searches).toBeGreaterThan(1);
});

test("stopping the worker mid-wait loses nothing", async () => {
  const { log, activities } = fakes(await planIn(3));
  const taskQueue = `q${n++}`;
  const workflowId = `pass-${taskQueue}`;

  // Worker 1 sends the offer, then stops while the workflow waits for an answer.
  await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId,
      taskQueue,
    });
    await h.signal(approve);
    // The offer waits for texting hours, so move the test server's clock until it's out.
    while (!kinds(log).includes("offer")) await env.sleep(HOUR);
  });

  // Worker 2, a fresh process as far as Temporal knows, replays the history and carries on.
  const h = env.client.workflow.getHandle(workflowId);
  await h.signal(answer, true);
  await h.signal(feedback, "fine");
  const result = await (await worker(activities, taskQueue)).runUntil(h.result());

  expect(result).toBe("done");
  // Each text exactly once: nothing re-sent on replay.
  expect(kinds(log)).toEqual(["offer", "youre_in", "reminder", "follow_up", "thanks"]);
});

test("a pass deleted mid-wait ends quietly instead of retrying forever", async () => {
  const { log, activities } = fakes(await planIn(2));
  activities.getPassPlan = async () => {
    throw ApplicationFailure.nonRetryable("no pass p1", "Gone");
  };
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(
    env.client.workflow.execute(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    }),
  );
  expect(result).toBe("gone");
  expect(kinds(log)).toEqual([]);
});

// The agent starts workflows by type name over HTTP; Temporal uses the export's name.
test("the workflow names the agent uses match the exports", async () => {
  const exports = await import("./workflows.ts");
  expect(Object.keys(exports)).toEqual(expect.arrayContaining(Object.values(WORKFLOW_TYPES)));
  expect(PassWorkflow.name).toBe(WORKFLOW_TYPES.pass);
  expect(RequestWorkflow.name).toBe(WORKFLOW_TYPES.request);
});
