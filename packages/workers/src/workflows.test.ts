// The workflows against Temporal's time-skipping test server: days of waiting run in
// milliseconds. Activities are in-memory fakes; activities.test.ts covers the SQL.

import { readFileSync } from "node:fs";
import {
  type CanIntroduce,
  followUpTime,
  localDayAt,
  nextTextingTime,
  passWorkflowId,
  SESSION,
  toLocal,
  WORKFLOW_TYPES,
} from "@overlap/shared";
import { ApplicationFailure } from "@temporalio/activity";
import type { WorkflowHandle } from "@temporalio/client";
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
import {
  answer,
  approve,
  cantMakeIt,
  feedback,
  greeterAnswer,
  ImportWorkflow,
  IntroWorkflow,
  introAnswer,
  MatchWorkflow,
  newPlan,
  PassWorkflow,
  RequestWorkflow,
  reject,
  SessionWorkflow,
  sessionCantMakeIt,
  stillInAnswer,
} from "./workflows.ts";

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
    // An introduction: "asker:offer", "other:introduced", ...; and what the rules say when asked.
    intro: [] as string[],
    introAt: [] as number[],
    answers: undefined as { asker: boolean | null; other: boolean | null } | undefined,
    mayIntroduce: { offer: true, release: true },
    imports: [] as string[],
    // A session: members with a yes, who was asked to greet and when, and the answers recorded.
    candidates: [] as { passId: string; greetedBefore: boolean; acceptedAt: number }[],
    asks: [] as { passId: string; at: number }[],
    greeterAnswers: [] as [string, boolean][],
    sessions: [] as string[],
    // Then "still in?": when it was asked, the answers recorded, and the call's greeter and time.
    stillInAt: Number.NaN,
    stillIn: [] as [string, boolean][],
    called: [] as (string | null)[],
    calledAt: Number.NaN,
    full: false, // the plan fills before their yes
  };
  const at = () => env.currentTimeMs();
  const activities: Activities = {
    getPassPlan: async () => ({ ...plan }),
    lastTimeGoesFirst: async () => false,
    canSend: async () => ({ ok: true }),
    // As setPassStatus does when the plan is full: the yes becomes "full".
    setPassStatus: async (_id, status) => {
      const to = status === "accepted" && log.full ? "full" : status;
      log.statuses.push(to);
      return to;
    },
    sendPassText: async (_id, kind) => void log.texts.push({ kind, at: await at() }),
    recordFeedback: async (_id, f, note, seeAgain) => {
      log.feedback = [f, note, seeAgain];
    },
    getIntroPlan: async () => ({ ...plan }),
    canIntroduce: async (_id, before): Promise<CanIntroduce> =>
      log.mayIntroduce[before] ? { ok: true } : { ok: false, reason: "not_available" },
    setIntroStatus: async (_id, status, said) => {
      log.statuses.push(status);
      if (said) log.answers = said;
    },
    sendIntroText: async (_id, side, kind) => {
      log.intro.push(`${side}:${kind}`);
      log.introAt.push(await at());
    },
    getRequest: async () => ({ expiresAt: plan.startsAt }),
    queuePassForRequest: async (_id, passId) => {
      log.searches++;
      if (log.published) log.queuedPass = passId;
      return log.published ? false : null;
    },
    setRequestStatus: async (_id, status) => {
      log.statuses.push(status);
      if (status === "found") log.foundAt = await at();
    },
    sendRequestExpired: async () =>
      void log.texts.push({ kind: "request_expired", at: await at() }),
    listImportSources: async () => ["ok", "unreadable", "db-down", "ok-too"],
    importSource: async (id) => {
      log.imports.push(id);
      if (id === "db-down") throw new Error("connection refused");
      return id === "unreadable"
        ? { plans: 0, skipped: 0, error: "the feed answered 500" }
        : { plans: 2, skipped: 1, error: null };
    },
    finishPassedPlans: async () => 3,
    makeSessions: async () => ({ made: 2, failed: 0 }),
    matchStandingAsks: async () => [],
    queueStandingAskPass: async () => null,
    sessionMatches: async () => [],
    queueSessionPass: async () => false,
    comingSessions: async () => log.sessions,
    getSessionPlan: async () => ({ ...plan }),
    greeterCandidates: async () =>
      log.candidates.map((c) => ({
        ...c,
        host: false,
        asked: log.asks.some((a) => a.passId === c.passId),
      })),
    askGreeter: async (passId) => void log.asks.push({ passId, at: await at() }),
    answerGreeter: async (passId, yes) => void log.greeterAnswers.push([passId, yes]),
    askStillIn: async () => {
      log.stillInAt = await at();
    },
    answerStillIn: async (passId, yes) => void log.stillIn.push([passId, yes]),
    // As in callSession: every candidate counts unless they said no, and so does the greeter.
    callSession: async (_id, greeter) => {
      const no = (id: string) => log.stillIn.some(([p, yes]) => p === id && !yes);
      log.called.push(greeter && !no(greeter) ? greeter : null);
      log.calledAt = await at();
      const coming = log.candidates.filter((c) => !no(c.passId)).length;
      return coming < SESSION.minStillIn ? "off" : "on";
    },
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

test("last time's people first: another pass goes a minute later, still in texting hours", async () => {
  const send = async (lastTimeFirst: boolean) => {
    const { log, activities } = fakes(await planIn(3));
    const taskQueue = `q${n++}`;
    let ready = Number.NaN;
    activities.lastTimeGoesFirst = async () => {
      ready = await env.currentTimeMs();
      return lastTimeFirst;
    };
    await (await worker(activities, taskQueue)).runUntil(async () => {
      const h = await env.client.workflow.start(PassWorkflow, {
        args: ["p1"],
        workflowId: `pass-${taskQueue}`,
        taskQueue,
      });
      await h.signal(approve);
      await h.signal(answer, false);
      return h.result();
    });
    const at = sentAt(log, "offer");
    expect(nextTextingTime(new Date(at), TZ).getTime()).toBe(at);
    return at - ready;
  };
  expect(await send(true)).toBeGreaterThanOrEqual(60_000);
  expect(await send(false)).toBeLessThan(60_000);
});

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

test("can't make it before the reminder: no reminder, no follow-up, and the pass says so", async () => {
  const { log, activities } = fakes(await planIn(3));
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    });
    await h.signal(approve);
    await h.signal(answer, true);
    await h.signal(cantMakeIt);
    return h.result();
  });
  expect(result).toBe("can't make it");
  expect(kinds(log)).toEqual(["offer", "youre_in"]);
  expect(log.statuses).toEqual(["approved", "sent", "accepted", "cant_make_it"]);
});

test("a yes to a full plan: told so, and the pass ends there", async () => {
  const { log, activities } = fakes(await planIn(3));
  log.full = true;
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    });
    await h.signal(approve);
    await h.signal(answer, true);
    return h.result();
  });
  expect(result).toBe("full");
  expect(kinds(log)).toEqual(["offer", "youre_in"]); // sendPassText picks "it's full"
  expect(log.statuses).toEqual(["approved", "sent", "full"]);
});

test("can't make it after the reminder: no follow-up", async () => {
  const { log, activities } = fakes(await planIn(3));
  const taskQueue = `q${n++}`;
  const workflowId = `pass-${taskQueue}`;
  const send = activities.sendPassText;
  activities.sendPassText = async (id, kind) => {
    await send(id, kind);
    // Said on the day, after the reminder: the signal lands before the reminder's step ends.
    if (kind === "reminder") await env.client.workflow.getHandle(workflowId).signal(cantMakeIt);
  };
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1"],
      workflowId,
      taskQueue,
    });
    await h.signal(approve);
    await h.signal(answer, true);
    return h.result();
  });
  expect(result).toBe("can't make it");
  expect(kinds(log)).toEqual(["offer", "youre_in", "reminder"]);
});

// Recorded from PassWorkflow before "can't make it" (v0.3.0's code): a yes, then waiting for the
// reminder. A pass waiting there when this deploys must replay without a nondeterminism error.
test("a pass already waiting for its reminder replays", async () => {
  const history = JSON.parse(
    readFileSync(new URL("./fixtures/pass-waiting-for-reminder.json", import.meta.url), "utf8"),
  );
  await Worker.runReplayHistory({ workflowBundle: bundle }, history, "pass-p-replay");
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

test("an option sent at once: no approval, a yes goes on as a pass; no pick ends in two days", async () => {
  const picked = fakes(await planIn(3));
  const q1 = `q${n++}`;
  const q2 = `q${n++}`;
  const yes = await (await worker(picked.activities, q1)).runUntil(async () => {
    const h = await env.client.workflow.start(PassWorkflow, {
      args: ["p1", true],
      workflowId: `pass-${q1}`,
      taskQueue: q1,
    });
    await h.signal(answer, true);
    await h.signal(feedback, "fine");
    return h.result();
  });
  // After the first run: the test server's clock is shared, and that run moved it on.
  const ignored = fakes(await planIn(5));
  let expiredAt = Number.NaN;
  const setStatus = ignored.activities.setPassStatus;
  ignored.activities.setPassStatus = async (id, status) => {
    expiredAt = await env.currentTimeMs();
    return setStatus(id, status);
  };
  const startedAt = await env.currentTimeMs();
  const none = await (await worker(ignored.activities, q2)).runUntil(
    env.client.workflow.execute(PassWorkflow, {
      args: ["p2", true],
      workflowId: `pass-${q2}`,
      taskQueue: q2,
    }),
  );

  expect(yes).toBe("done");
  // The agent sent the offer itself.
  expect(kinds(picked.log)).toEqual(["youre_in", "reminder", "follow_up", "thanks"]);
  expect(picked.log.statuses).toEqual(["accepted"]);
  expect(none).toBe("no answer");
  expect(kinds(ignored.log)).toEqual([]);
  expect(ignored.log.statuses).toEqual(["expired"]);
  const waited = expiredAt - startedAt;
  expect(waited).toBeGreaterThan(2 * DAY - HOUR);
  expect(waited).toBeLessThan(2 * DAY + HOUR); // not the plan's start, five days out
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

test("a request's offerable find is texted with no approval", async () => {
  const shared = env; // its own test server, as above
  env = await TestWorkflowEnvironment.createTimeSkipping();
  try {
    const { log, activities } = fakes(await planIn(5));
    activities.queuePassForRequest = async () => true;
    const taskQueue = `q${n++}`;
    await (await worker(activities, taskQueue)).runUntil(async () => {
      await env.client.workflow.execute(RequestWorkflow, {
        args: ["r1"],
        workflowId: `request-${taskQueue}`,
        taskQueue,
      });
      // The abandoned pass runs on: past the next texting time, it has sent the offer unasked.
      await env.sleep(DAY);
    });
    expect(kinds(log)).toEqual(["offer"]);
    // Either order: the pass runs beside its parent, and inside texting hours it may send before
    // the request is marked found.
    expect([...log.statuses].sort()).toEqual(["found", "sent"]);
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

// An introduction (decision 0024; design 0004, section 8).

/** Starts an IntroWorkflow, runs `play` against it, and gives back its result and the log. */
async function intro(
  play: (
    h: Awaited<ReturnType<typeof env.client.workflow.start<typeof IntroWorkflow>>>,
    log: ReturnType<typeof fakes>["log"],
  ) => Promise<void>,
  days = 5,
) {
  const plan = await planIn(days);
  const { log, activities } = fakes(plan);
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(IntroWorkflow, {
      args: ["i1"],
      workflowId: `intro-${taskQueue}`,
      taskQueue,
    });
    await play(h, log);
    return h.result();
  });
  return { result, log, plan };
}

/** Waits (in test-server time) until both offers have gone out. */
async function offered(log: ReturnType<typeof fakes>["log"]) {
  while (log.intro.length < 2) await env.sleep("1 hour");
}

test("an introduction: both say yes, and only then does a name go out", async () => {
  const { result, log } = await intro(async (h, log) => {
    await h.signal(approve);
    await offered(log);
    await h.signal(introAnswer, "other", true);
    await env.sleep("3 hours");
    // One yes is not enough: nothing but the two offers so far.
    expect(log.intro).toEqual(["asker:offer", "other:offer"]);
    await h.signal(introAnswer, "asker", true);
  });
  expect(result).toBe("introduced");
  expect(log.intro).toEqual(["asker:offer", "other:offer", "asker:introduced", "other:introduced"]);
  expect(log.statuses).toEqual(["offered", "introduced"]);
  expect(log.answers).toEqual({ asker: true, other: true });
});

test("an introduction: one no ends it at once, and the other isn't told why", async () => {
  const { result, log } = await intro(async (h, log) => {
    await h.signal(approve);
    await offered(log);
    await h.signal(introAnswer, "asker", true);
    await h.signal(introAnswer, "other", false);
    await h.signal(introAnswer, "other", true); // a change of mind after a no: the first counts
  });
  expect(result).toBe("declined");
  // The same words the asker would get for silence or a block; no name ever goes out.
  expect(log.intro.slice(2)).toEqual(["asker:off", "other:declined"]);
  expect(log.statuses).toEqual(["offered", "declined"]);
  // It didn't wait out the two days.
  expect((log.introAt[2] ?? 0) - (log.introAt[1] ?? 0)).toBeLessThan(DAY);
});

test("an introduction: one never answers, so it times out after two days", async () => {
  const { result, log } = await intro(async (h, log) => {
    await h.signal(approve);
    await offered(log);
    await h.signal(introAnswer, "asker", true);
  });
  expect(result).toBe("expired");
  // The one who said yes is told; the one who never answered hears nothing more.
  expect(log.intro.slice(2)).toEqual(["asker:off"]);
  expect(log.statuses).toEqual(["offered", "expired"]);
  expect(log.answers).toEqual({ asker: true, other: null });
  const waited = (log.introAt[2] ?? 0) - (log.introAt[1] ?? 0);
  expect(waited).toBeGreaterThanOrEqual(2 * DAY);
  expect(waited).toBeLessThan(3 * DAY);
});

test("an introduction: a block made while they decide cancels it, and no name goes out", async () => {
  const { result, log } = await intro(async (h, log) => {
    await h.signal(approve);
    await offered(log);
    await h.signal(introAnswer, "asker", true);
    log.mayIntroduce.release = false; // one of them blocks or reports the other
    await h.signal(introAnswer, "other", true);
  });
  expect(result).toBe("cancelled");
  expect(log.intro.slice(2)).toEqual(["asker:off", "other:off"]);
  expect(log.intro.join()).not.toContain("introduced");
  expect(log.statuses).toEqual(["offered", "cancelled"]);
});

test("an introduction: rejected, never approved, or no longer allowed, nobody is texted", async () => {
  const rejected = await intro((h) => h.signal(reject));
  expect([rejected.result, rejected.log.statuses, rejected.log.intro]).toEqual([
    "not approved",
    ["rejected"],
    [],
  ]);

  const ignored = await intro(async () => {}, 1);
  expect([ignored.result, ignored.log.statuses, ignored.log.intro]).toEqual([
    "not approved",
    ["expired"],
    [],
  ]);

  // Approved, but one of them stopped or was blocked before the offer went out.
  const blocked = await intro(async (h, log) => {
    log.mayIntroduce.offer = false;
    await h.signal(approve);
  });
  expect([blocked.result, blocked.log.statuses, blocked.log.intro]).toEqual([
    "not available",
    ["cancelled"],
    [],
  ]);
});

test("an introduction's texts go out within texting hours", async () => {
  const { log } = await intro(async (h, log) => {
    await h.signal(approve);
    await offered(log);
    await h.signal(introAnswer, "asker", true);
    await h.signal(introAnswer, "other", true);
  });
  for (const at of log.introAt) {
    const hour = Number(
      new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(
        at,
      ),
    );
    expect(hour).toBeGreaterThanOrEqual(9);
    expect(hour).toBeLessThan(21);
  }
});

// The daily import (design 0005, section 5).

test("the import reads every source, and one that fails doesn't stop the others", async () => {
  const { log, activities } = fakes(await planIn(3));
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(
    env.client.workflow.execute(ImportWorkflow, { taskQueue, workflowId: `import-${n}` }),
  );
  expect(result).toBe(
    "4 sources (2 failed), 4 plans, 3 done, 2 sessions (0 failed, 0 started), 0 standing asks",
  );
  // A feed that can't be read is asked once; a failing database is tried three times.
  expect(log.imports).toEqual(["ok", "unreadable", "db-down", "db-down", "db-down", "ok-too"]);
  expect(ImportWorkflow.name).toBe(WORKFLOW_TYPES.import);
});

test("standing asks after the import: a pass for each match, none for a plan taken meanwhile", async () => {
  // Its own test server, as for the request above: the import starts abandoned children.
  const shared = env;
  env = await TestWorkflowEnvironment.createTimeSkipping();
  try {
    const { activities } = fakes(await planIn(3));
    const queued: string[] = [];
    activities.matchStandingAsks = async () => [
      { askId: "a1", planId: "approved", passId: "sa1" },
      { askId: "a2", planId: "unapproved", passId: "sa2" },
      { askId: "a3", planId: "taken meanwhile", passId: "sa3" },
    ];
    activities.queueStandingAskPass = async (_ask, planId, passId) => {
      queued.push(passId);
      return planId === "taken meanwhile" ? null : planId === "approved";
    };
    const taskQueue = `q${n++}`;
    const result = await (await worker(activities, taskQueue)).runUntil(
      env.client.workflow.execute(ImportWorkflow, { taskQueue, workflowId: `import-${n}` }),
    );
    expect(result).toBe(
      "4 sources (2 failed), 4 plans, 3 done, 2 sessions (0 failed, 0 started), 2 standing asks",
    );
    expect(queued).toEqual(["sa1", "sa2", "sa3"]);
  } finally {
    await env.teardown();
    env = shared;
  }
}, 30_000);

test("Tuesday's matching: a pass waiting for approval for each match, none for one taken meanwhile", async () => {
  // Its own test server: the passes are abandoned children waiting for approval.
  const shared = env;
  env = await TestWorkflowEnvironment.createTimeSkipping();
  try {
    const { activities } = fakes(await planIn(3));
    const queued: string[] = [];
    const match = (passId: string, returner: boolean) => ({
      passId,
      personId: `person-${passId}`,
      planId: "session",
      returner,
    });
    activities.sessionMatches = async () => [
      match("m1", true),
      match("m2", false),
      match("m3", false),
    ];
    activities.queueSessionPass = async (m) => {
      queued.push(m.passId);
      if (m.passId === "m2") throw ApplicationFailure.nonRetryable("no person", "Gone"); // skipped
      return m.passId !== "m3"; // taken meanwhile
    };
    const taskQueue = `q${n++}`;
    const result = await (await worker(activities, taskQueue)).runUntil(async () => {
      const done = await env.client.workflow.execute(MatchWorkflow, {
        taskQueue,
        workflowId: `match-${n}`,
      });
      // The one pass started waits for a person's approval.
      const pass = await env.client.workflow.getHandle(passWorkflowId("m1")).describe();
      expect(pass.status.name).toBe("RUNNING");
      return done;
    });
    expect(result).toBe("1 suggested (1 failed)");
    expect(queued).toEqual(["m1", "m2", "m3"]);
    expect(MatchWorkflow.name).toBe(WORKFLOW_TYPES.match);
  } finally {
    await env.teardown();
    env = shared;
  }
}, 30_000);

test("the import starts each coming session's workflow once", async () => {
  // Its own test server: the sessions are abandoned children still waiting for the day before.
  const shared = env;
  env = await TestWorkflowEnvironment.createTimeSkipping();
  try {
    const { log, activities } = fakes(await planIn(3));
    log.sessions = ["s1", "s2"];
    const taskQueue = `q${n++}`;
    const imported = (await worker(activities, taskQueue)).runUntil(async () => [
      await env.client.workflow.execute(ImportWorkflow, { taskQueue, workflowId: `import-${n}a` }),
      await env.client.workflow.execute(ImportWorkflow, { taskQueue, workflowId: `import-${n}b` }),
    ]);
    const [first, second] = await imported;
    expect(first).toContain("2 started");
    expect(second).toContain("0 started"); // already running
    expect(SessionWorkflow.name).toBe(WORKFLOW_TYPES.session);
  } finally {
    await env.teardown();
    env = shared;
  }
}, 30_000);

test("a standing ask's approved plan: texted within texting hours with no approval", async () => {
  const { log, activities } = fakes(await planIn(3));
  const taskQueue = `q${n++}`;
  const startedAt = await env.currentTimeMs();
  const result = await (await worker(activities, taskQueue)).runUntil(
    env.client.workflow.execute(PassWorkflow, {
      args: ["p1", "approved"],
      workflowId: `pass-${taskQueue}`,
      taskQueue,
    }),
  );
  // Nobody approved it and nobody answered: sent, then expired at the plan's start.
  expect(result).toBe("no answer");
  expect(kinds(log)).toEqual(["offer"]);
  expect(log.statuses).toEqual(["sent", "expired"]);
  const offerAt = sentAt(log, "offer");
  expect(offerAt).toBeGreaterThanOrEqual(nextTextingTime(new Date(startedAt), TZ).getTime());
  const hour = toLocal(new Date(offerAt), TZ).hour;
  expect(hour >= 9 && hour < 21).toBe(true);
});

// A hosted session's greeter and call (design 0006, section 6). The plan is 3 days out at 6 pm,
// so the greeter is asked from 10 am to 6 pm the day before, "still in?" at 9 am on the day and
// the call at noon. The fake's count is the candidates less those who said no.

async function runSession(
  activities: Activities,
  onAsk: (passId: string, session: WorkflowHandle) => Promise<void> = async () => {},
  onAnswer: (
    passId: string,
    yes: boolean,
    session: WorkflowHandle,
  ) => Promise<void> = async () => {},
  onStillIn: (session: WorkflowHandle) => Promise<void> = async () => {},
) {
  const taskQueue = `q${n++}`;
  const workflowId = `session-${taskQueue}`;
  const session = env.client.workflow.getHandle(workflowId);
  const ask = activities.askGreeter;
  activities.askGreeter = async (passId) => {
    await ask(passId);
    await onAsk(passId, session);
  };
  const answer = activities.answerGreeter;
  activities.answerGreeter = async (passId, yes) => {
    await answer(passId, yes);
    await onAnswer(passId, yes, session);
  };
  const stillIn = activities.askStillIn;
  activities.askStillIn = async (planId) => {
    await stillIn(planId);
    await onStillIn(session);
  };
  return (await worker(activities, taskQueue)).runUntil(
    env.client.workflow.execute(SessionWorkflow, { args: ["plan-1"], workflowId, taskQueue }),
  );
}

const yesAt = (passId: string, hour: number) => ({
  passId,
  greetedBefore: false,
  acceptedAt: hour * HOUR,
});

test("the greeter: no answer in 2 hours asks the next; nobody by 6 pm changes nothing", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("b", 2), yesAt("a", 1)];
  expect(await runSession(activities)).toBe("called off"); // two still in
  expect(log.called).toEqual([null]);
  const from = localDayAt(new Date(plan.startsAt), TZ, -1, 10).getTime();
  expect(log.asks.map((a) => a.passId)).toEqual(["a", "b"]); // the earliest yes first
  expect(log.asks[0]?.at).toBeCloseTo(from, -5);
  expect(log.asks[1]?.at).toBeCloseTo(from + 2 * HOUR, -5);
  expect(log.greeterAnswers).toEqual([]);
  expect(log.texts).toEqual([]);
  expect(log.statuses).toEqual([]);
});

test("the greeter: a no asks the next at once; a yes is the greeter, given the names", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2), yesAt("c", 3)];
  const result = await runSession(activities, (passId, session) =>
    session.signal(greeterAnswer, passId, passId === "b"),
  );
  expect(result).toBe("going ahead");
  expect(log.called).toEqual(["b"]);
  expect(log.asks.map((a) => a.passId)).toEqual(["a", "b"]);
  expect(log.asks[1]?.at).toBeCloseTo(log.asks[0]?.at ?? 0, -5);
  expect(log.greeterAnswers).toEqual([
    ["a", false],
    ["b", true],
  ]);
});

test("a greeter who can't make it before 6 pm: the next is asked", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2)];
  // a says yes, then can't make it. Only the signal says so: the fake still lists a's pass.
  const result = await runSession(
    activities,
    (passId, session) => session.signal(greeterAnswer, passId, true),
    async (passId, yes, session) => {
      if (passId === "a" && yes) await session.signal(sessionCantMakeIt, "a");
    },
  );
  expect(result).toBe("called off"); // a and b: two still in
  expect(log.called).toEqual(["b"]);
  expect(log.asks.map((a) => a.passId)).toEqual(["a", "b"]);
  expect(log.greeterAnswers).toEqual([
    ["a", true],
    ["b", true],
  ]);
});

test("can't make it before the ask: never asked, though the pass still reads accepted", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2)];
  const taskQueue = `q${n++}`;
  const result = await (await worker(activities, taskQueue)).runUntil(async () => {
    const h = await env.client.workflow.start(SessionWorkflow, {
      args: ["plan-1"],
      workflowId: `session-${taskQueue}`,
      taskQueue,
    });
    await h.signal(sessionCantMakeIt, "a");
    return h.result();
  });
  expect(result).toBe("called off");
  expect(log.called).toEqual([null]);
  expect(log.asks.map((a) => a.passId)).toEqual(["b"]);
});

test("a late no from someone asked earlier is recorded too", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2)];
  // a doesn't answer in time; while b is asked, a says no.
  let recordedAt = Number.NaN;
  const result = await runSession(
    activities,
    async (passId, session) => {
      if (passId === "b") await session.signal(greeterAnswer, "a", false);
    },
    async () => {
      recordedAt = await env.currentTimeMs();
    },
  );
  expect(result).toBe("called off");
  expect(log.greeterAnswers).toEqual([["a", false]]);
  // Written when b's wait ends at 2 pm, not left until the session's last look at 6 pm.
  const from = localDayAt(new Date(plan.startsAt), TZ, -1, 10).getTime();
  expect(recordedAt).toBeCloseTo(from + 4 * HOUR, -5);
});

test("still in? at 9 am, the call at noon: two still in calls it off", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2), yesAt("c", 3)];
  const result = await runSession(activities, undefined, undefined, async (session) => {
    await session.signal(stillInAnswer, "a", true);
    await session.signal(stillInAnswer, "c", false);
    await session.signal(stillInAnswer, "c", true); // only the first answer counts
  });
  expect(result).toBe("called off");
  expect(log.stillIn).toEqual([
    ["a", true],
    ["c", false],
  ]);
  expect(log.stillInAt).toBeCloseTo(localDayAt(new Date(plan.startsAt), TZ, 0, 9).getTime(), -5);
  expect(log.calledAt).toBeCloseTo(localDayAt(new Date(plan.startsAt), TZ, 0, 12).getTime(), -5);
});

test("three still in goes ahead, and nobody answering still counts", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2), yesAt("c", 3)];
  const result = await runSession(activities, async (passId, session) => {
    await session.signal(greeterAnswer, passId, true);
  });
  expect(result).toBe("going ahead");
  expect(log.called).toEqual(["a"]);
  expect(log.stillIn).toEqual([]);
});

test("a greeter who answers no to still in: it goes ahead without one, nobody new is asked", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2), yesAt("c", 3), yesAt("d", 4)];
  const result = await runSession(
    activities,
    (passId, session) => session.signal(greeterAnswer, passId, true),
    undefined,
    (session) => session.signal(stillInAnswer, "a", false),
  );
  expect(result).toBe("going ahead");
  expect(log.called).toEqual([null]);
  expect(log.asks.map((a) => a.passId)).toEqual(["a"]);
});

test("a cancelled plan is never asked still in or called", async () => {
  const plan = await planIn(3);
  const { log, activities } = fakes(plan);
  log.candidates = [yesAt("a", 1), yesAt("b", 2), yesAt("c", 3)];
  // Cancelled once the greeter phase is over.
  activities.getSessionPlan = async () =>
    (await env.currentTimeMs()) > localDayAt(new Date(plan.startsAt), TZ, -1, 18).getTime()
      ? { ...plan, status: "cancelled" }
      : { ...plan };
  expect(await runSession(activities)).toBe("plan cancelled");
  expect(log.stillInAt).toBeNaN();
  expect(log.called).toEqual([]);
});
