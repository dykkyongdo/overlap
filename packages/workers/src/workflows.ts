// Workflows only wait and decide; activities do the side effects (design 0001, section 5).
// This code is replayed from history, so it must be deterministic: no network, no Math.random.
// Date.now() and uuid4() are safe here: Temporal replaces them with replay-safe versions.

import {
  FEEDBACKS,
  type Feedback,
  followUpTime,
  type IntroSide,
  nextGreeter,
  nextTextingTime,
  passWorkflowId,
  reminderTime,
  SESSION,
  SIGNALS,
  sessionTimes,
  sessionWorkflowId,
} from "@overlap/shared";
import {
  ActivityFailure,
  ApplicationFailure,
  condition,
  defineSignal,
  ParentClosePolicy,
  patched,
  proxyActivities,
  setHandler,
  sleep,
  startChild,
  uuid4,
  WorkflowIdReusePolicy,
} from "@temporalio/workflow";
import type { Activities, PassPlan } from "./activities.ts";

const act = proxyActivities<Activities>({
  startToCloseTimeout: "30 seconds",
  retry: { maximumInterval: "5 minutes" },
});

// A feed is asked once: importSource records a feed it can't read and returns. What's left to
// fail is the database, which is worth a few tries. Ten minutes covers the library's 20 pages at
// 20 seconds each, so a slow feed is recorded as failed and never retried from page one.
const importAct = proxyActivities<Activities>({
  startToCloseTimeout: "10 minutes",
  retry: { maximumAttempts: 3 },
});

const DAY = 86_400_000;
const HOUR = 3_600_000;

export const approve = defineSignal(SIGNALS.approve);
export const reject = defineSignal(SIGNALS.reject);
export const answer = defineSignal<[yes: boolean]>(SIGNALS.answer);
/** How it went, their words, and whether they'd see anyone again (null: they didn't say). */
export const feedback = defineSignal<
  [feedback: Feedback, note?: string | null, seeAgain?: boolean | null]
>(SIGNALS.feedback);
export const newPlan = defineSignal(SIGNALS.newPlan);
export const introAnswer = defineSignal<[side: IntroSide, yes: boolean]>(SIGNALS.introAnswer);
export const cantMakeIt = defineSignal(SIGNALS.cantMakeIt);
/** The same wire name as cantMakeIt, with the pass: a pass's workflow gets none, a session's gets which pass. */
export const sessionCantMakeIt = defineSignal<[passId: string]>(SIGNALS.cantMakeIt);
export const greeterAnswer = defineSignal<[passId: string, yes: boolean]>(SIGNALS.greeterAnswer);
export const stillInAnswer = defineSignal<[passId: string, yes: boolean]>(SIGNALS.stillInAnswer);

/** Sleeps until an instant (ms). A past instant returns at once. */
const sleepUntil = (at: number) => sleep(Math.max(0, at - Date.now()));

/** Waits for `done()` until `deadline` (ms). True if it happened in time. */
const waitUntil = (done: () => boolean, deadline: number) =>
  condition(done, Math.max(0, deadline - Date.now()));

/**
 * Sleeps until a time worked out from the plan, then reads the plan again: if its start moved
 * meanwhile, works the time out again and sleeps again. So a moved plan needs no signal.
 * `due` is false when there's nothing to wait for (no time, or the plan was cancelled). With
 * `stop`, the wait also ends when it turns true, and `stopped` says so.
 */
async function sleepUntilPlanTime(
  passId: string,
  plan: PassPlan,
  at: (plan: PassPlan) => Date | null,
  stop?: () => boolean,
): Promise<{ plan: PassPlan; due: boolean; stopped?: true }> {
  for (;;) {
    const time = at(plan);
    if (!time) return { plan, due: false };
    if (!stop) await sleepUntil(time.getTime());
    else if (await waitUntil(stop, time.getTime())) return { plan, due: false, stopped: true };
    const fresh = await act.getPassPlan(passId);
    if (fresh.status === "cancelled") return { plan: fresh, due: false };
    if (fresh.startsAt === plan.startsAt) return { plan: fresh, due: true };
    plan = fresh;
  }
}

/** Runs a workflow body; if an activity finds its pass or request deleted, ends with "gone". */
async function endIfGone(body: () => Promise<string>): Promise<string> {
  try {
    return await body();
  } catch (e) {
    const gone =
      e instanceof ActivityFailure &&
      e.cause instanceof ApplicationFailure &&
      e.cause.type === "Gone";
    if (gone) return "gone";
    throw e;
  }
}

/** How long options sent at once wait for a pick, if the plan isn't sooner (design 0005). */
const OPTION_OPEN_FOR = 2 * DAY;

/**
 * Where a pass starts. false: a person approves it first. "approved": offerable at once, a
 * standing ask's match (design 0005, section 7), so the workflow texts it within texting hours
 * with no approval. true: an option answering their question (section 6), already texted by the
 * agent, so it starts at their answer. The booleans stay as they were, so running passes replay.
 */
export type PassStart = boolean | "approved";

/** One pass, from the owner's approval to the member's feedback. Id: pass-<passId>. */
export const PassWorkflow = (passId: string, start: PassStart = false) =>
  endIfGone(() => pass(passId, start));

async function pass(passId: string, start: PassStart): Promise<string> {
  // Signals can arrive at any point; each is kept until the step that needs it, first one wins.
  let approved: boolean | undefined;
  let yes: boolean | undefined;
  let heard: { feedback: Feedback; note: string | null; seeAgain: boolean | null } | undefined;
  let cantCome = false;
  setHandler(approve, () => {
    approved ??= true;
  });
  setHandler(reject, () => {
    approved ??= false;
  });
  setHandler(answer, (y) => {
    yes ??= y;
  });
  setHandler(feedback, (f, note, seeAgain) => {
    if (FEEDBACKS.includes(f))
      heard ??= { feedback: f, note: note ?? null, seeAgain: seeAgain ?? null };
  });
  setHandler(cantMakeIt, () => {
    cantCome = true;
  });

  let plan = await act.getPassPlan(passId);
  let answerBy = Math.min(plan.startsAt, Date.now() + OPTION_OPEN_FOR);

  if (start !== true) {
    // 1. The owner approves it before the plan starts, unless its plan or source is approved.
    if (start === false) {
      if (!(await waitUntil(() => approved !== undefined, plan.startsAt)) || !approved) {
        await act.setPassStatus(passId, "expired");
        return "not approved";
      }
      await act.setPassStatus(passId, "approved");
    }

    // 2. Offer it within texting hours, if the plan and the rules still allow it by then.
    await sleepUntil(nextTextingTime(new Date(), plan.timezone).getTime());
    // Last time's people get theirs first (design 0006, section 7), a minute ahead: passes
    // approved together all reach this line at once. patched: a pass past it replays without.
    if (patched("last-time-first") && (await act.lastTimeGoesFirst(passId))) {
      await sleep("1 minute");
      await sleepUntil(nextTextingTime(new Date(), plan.timezone).getTime());
    }
    plan = await act.getPassPlan(passId);
    const can = await act.canSend(passId);
    if (!can.ok || plan.status !== "live" || Date.now() >= plan.startsAt) {
      await act.setPassStatus(passId, "expired");
      return can.ok ? "too late" : can.reason;
    }
    await act.sendPassText(passId, "offer");
    await act.setPassStatus(passId, "sent");
    answerBy = plan.startsAt;
  }

  // 3. Their answer, before the plan starts (an option: within two days).
  if (!(await waitUntil(() => yes !== undefined, answerBy))) {
    await act.setPassStatus(passId, "expired");
    return "no answer";
  }
  const status = await act.setPassStatus(passId, yes ? "accepted" : "declined");
  await act.sendPassText(passId, yes ? "youre_in" : "no_worries");
  if (!yes) return "declined";
  // A yes after the plan filled got "it's full" (design 0006, section 6): nothing more to do.
  // A pass that said yes before this deployed recorded no status, so it replays as before.
  if (status === "full" && patched("capacity-full")) return "full";

  // Until the day after, "can't make it" ends the pass: no reminder, no follow-up (design 0006,
  // section 6). patched: a pass already waiting here when this deploys replays without it, and
  // keeps its reminder; the agent still records that they can't come.
  const stop = patched("cant-make-it") ? () => cantCome : undefined;
  const cantMake = async () => {
    await act.setPassStatus(passId, "cant_make_it");
    return "can't make it";
  };

  // 4. A reminder the day before. ponytail: a cancelled plan ends quietly; telling people who
  // said yes belongs to the plan-cancel flow, which slice 1 doesn't have.
  const reminder = await sleepUntilPlanTime(
    passId,
    plan,
    (p) => reminderTime(new Date(p.startsAt), p.timezone, new Date()),
    stop,
  );
  if (reminder.stopped) return cantMake();
  if (reminder.plan.status === "cancelled") return "plan cancelled";
  if (reminder.due) await act.sendPassText(passId, "reminder");

  // 5. The day after, ask how it was.
  const after = await sleepUntilPlanTime(
    passId,
    reminder.plan,
    (p) => followUpTime(new Date(p.startsAt), p.timezone),
    stop,
  );
  if (after.stopped) return cantMake();
  if (!after.due) return "plan cancelled";
  await act.sendPassText(passId, "follow_up");

  // 6. Listen for four days.
  if (!(await waitUntil(() => heard !== undefined, Date.now() + 4 * DAY)) || !heard) {
    return "no feedback";
  }
  await act.recordFeedback(passId, heard.feedback, heard.note, heard.seeAgain);
  await act.sendPassText(passId, "thanks");
  return "done";
}

/** How long the two have to answer an introduction, if the plan isn't sooner. */
const INTRO_ANSWER_WITHIN = 2 * DAY;

/**
 * One introduction: two members and a plan (decision 0024; design 0004, section 8). Each is
 * asked on their own, with no name; first names go out only when both said yes. Id: intro-<id>.
 */
export const IntroWorkflow = (introId: string) => endIfGone(() => intro(introId));

async function intro(introId: string): Promise<string> {
  let approved: boolean | undefined;
  const said: { asker?: boolean; other?: boolean } = {};
  setHandler(approve, () => {
    approved ??= true;
  });
  setHandler(reject, () => {
    approved ??= false;
  });
  setHandler(introAnswer, (side, yes) => {
    if (side === "asker" || side === "other") said[side] ??= yes;
  });

  let plan = await act.getIntroPlan(introId);

  // 1. A person approves every introduction (rule 2), before the plan starts.
  if (!(await waitUntil(() => approved !== undefined, plan.startsAt)) || !approved) {
    await act.setIntroStatus(introId, approved === false ? "rejected" : "expired");
    return "not approved";
  }

  // 2. Ask each of them, within texting hours, if the rules still allow it by then.
  await sleepUntil(nextTextingTime(new Date(), plan.timezone).getTime());
  plan = await act.getIntroPlan(introId);
  if (!(await act.canIntroduce(introId, "offer")).ok || Date.now() >= plan.startsAt) {
    await act.setIntroStatus(introId, "cancelled");
    return "not available";
  }
  // An answer that arrived before the question isn't one.
  said.asker = undefined;
  said.other = undefined;
  await act.sendIntroText(introId, "asker", "offer");
  await act.sendIntroText(introId, "other", "offer");
  await act.setIntroStatus(introId, "offered");

  // 3. Two yeses, or the first no, or time runs out.
  const aNo = () => said.asker === false || said.other === false;
  const bothYes = () => said.asker === true && said.other === true;
  await waitUntil(
    () => aNo() || bothYes(),
    Math.min(plan.startsAt, Date.now() + INTRO_ANSWER_WITHIN),
  );
  // Fixed here: an answer that arrives during the steps below changes nothing.
  const answers = { asker: said.asker ?? null, other: said.other ?? null };
  const both = answers.asker === true && answers.other === true;

  // 4. The outcome goes out within texting hours (rule 7): one of them may have answered late
  // at night. A block or a report made while they were deciding still stops it here, before any
  // name is released. ponytail: the one who just answered waits until morning too.
  await sleepUntil(nextTextingTime(new Date(), plan.timezone).getTime());
  if (both && (await act.canIntroduce(introId, "release")).ok) {
    await act.setIntroStatus(introId, "introduced", answers);
    await act.sendIntroText(introId, "asker", "introduced");
    await act.sendIntroText(introId, "other", "introduced");
    return "introduced";
  }

  // A no ends it quietly for both (0024, rule 1): whoever said yes hears the same words
  // whatever the reason, and whoever hasn't answered hears nothing.
  const status = both
    ? "cancelled"
    : answers.asker === false || answers.other === false
      ? "declined"
      : "expired";
  await act.setIntroStatus(introId, status, answers);
  for (const side of ["asker", "other"] as const) {
    if (answers[side] === true) await act.sendIntroText(introId, side, "off");
    if (answers[side] === false) await act.sendIntroText(introId, side, "declined");
  }
  return status;
}

/**
 * Keeps looking for a plan that fits an open request until it expires. Id: request-<id>.
 * Looks every 6 hours, or at once on a newPlan signal (sent when a plan is published).
 * A plan offerable at once (design 0005, section 3, rule 1) is texted with no approval.
 */
export const RequestWorkflow = (requestId: string) => endIfGone(() => request(requestId));

async function request(requestId: string): Promise<string> {
  let woken = false;
  setHandler(newPlan, () => {
    woken = true;
  });

  // Made here, not in the activity, so a retried activity inserts the same pass, not a second.
  const passId = uuid4();
  const { expiresAt } = await act.getRequest(requestId);
  while (Date.now() < expiresAt) {
    // Reset before looking, so a plan published while we look still wakes the wait below.
    woken = false;
    // patched: a request running when this deploys replays its earlier looks, where true meant
    // a pass exists (decision 0009). Now null means none, and true offerable at once (0036).
    // A replayed look with no marker gets false here, a live one true (SDK 1.24 patchInternal).
    const newSearch = patched("request-offerable");
    const found = await act.queuePassForRequest(requestId, passId);
    if (newSearch ? found !== null : found) {
      // The pass outlives this workflow, which ends now.
      await startChild(PassWorkflow, {
        args: [passId, newSearch && found ? "approved" : false],
        workflowId: passWorkflowId(passId),
        parentClosePolicy: ParentClosePolicy.ABANDON,
      });
      await act.setRequestStatus(requestId, "found");
      return "found";
    }
    await waitUntil(() => woken, Math.min(expiresAt, Date.now() + 6 * HOUR));
  }
  await act.setRequestStatus(requestId, "expired");
  await act.sendRequestExpired(requestId);
  return "expired";
}

/**
 * The daily import (design 0005, section 5), started by the Schedule worker.ts creates. One
 * activity per source, so a feed that fails doesn't stop the others. Then plans that are over
 * are marked done, each series gets its next session, and standing asks are matched.
 */
export async function ImportWorkflow(): Promise<string> {
  const sources = await act.listImportSources();
  let plans = 0;
  let failed = 0;
  for (const id of sources) {
    try {
      const result = await importAct.importSource(id);
      plans += result.plans;
      if (result.error) failed++;
    } catch {
      failed++;
    }
  }
  const done = await act.finishPassedPlans();
  // overlap's own weekly plans (design 0006, section 5), before standing asks so they find them.
  const sessions = patched("series-sessions") ? await act.makeSessions() : { made: 0, failed: 0 };

  // Each hosted session still to come gets its SessionWorkflow, once: a session started before
  // isn't started again, even after its workflow has finished (design 0006, section 5).
  let started = 0;
  if (patched("session-workflows")) {
    for (const planId of await act.comingSessions()) {
      try {
        await startChild(SessionWorkflow, {
          args: [planId],
          workflowId: sessionWorkflowId(planId),
          parentClosePolicy: ParentClosePolicy.ABANDON,
          workflowIdReusePolicy: WorkflowIdReusePolicy.REJECT_DUPLICATE,
        });
        started++;
      } catch (e) {
        // Already started: every import lists every coming session. Anything else is a real
        // failure, and fails the import where it shows. Matched by name: @temporalio/workflow
        // doesn't export the class.
        if (!(e instanceof Error && e.name === "WorkflowExecutionAlreadyStartedError")) throw e;
      }
    }
  }

  // Then standing asks (design 0005, section 7), so today's plans are found. Each match is a pass
  // with its own workflow, which outlives this one. patched: an import running when this deploys
  // replays without it (decision 0009).
  let asks = 0;
  if (patched("standing-asks")) {
    for (const m of await act.matchStandingAsks()) {
      try {
        const offerable = await act.queueStandingAskPass(m.askId, m.planId, m.passId);
        if (offerable === null) continue;
        await startChild(PassWorkflow, {
          args: [m.passId, offerable ? "approved" : false],
          workflowId: passWorkflowId(m.passId),
          parentClosePolicy: ParentClosePolicy.ABANDON,
        });
        asks++;
      } catch {
        // One ask that keeps failing waits for tomorrow; the asks after it still go.
      }
    }
  }
  return `${sources.length} sources (${failed} failed), ${plans} plans, ${done} done, ${sessions.made} sessions (${sessions.failed} failed, ${started} started), ${asks} standing asks`;
}

/**
 * Tuesdays at 9 am (design 0006, section 7), started by the Schedule worker.ts creates: a
 * suggested pass for each member a coming hosted session fits, last time's people first, each
 * waiting in its own PassWorkflow for a person's approval (0029). One that fails is counted,
 * and the ones after it still go.
 */
export async function MatchWorkflow(): Promise<string> {
  let suggested = 0;
  let failed = 0;
  for (const m of await act.sessionMatches()) {
    try {
      if (!(await act.queueSessionPass(m))) continue;
      await startChild(PassWorkflow, {
        args: [m.passId, false],
        workflowId: passWorkflowId(m.passId),
        parentClosePolicy: ParentClosePolicy.ABANDON,
      });
      suggested++;
    } catch {
      // Only an error that isn't retried lands here: the database is retried until it answers,
      // and Temporal starts the pass unless its workflow already exists.
      failed++;
    }
  }
  return `${suggested} suggested (${failed} failed)`;
}

const GREETER_WAIT = SESSION.greeterWaitHours * HOUR;

/**
 * One hosted session (design 0006, section 6). Id: session-<planId>. From 10 am the day before,
 * members with a yes are asked one at a time to greet (nextGreeter), each given 2 hours; a no
 * asks the next at once. The first yes from anyone asked makes them the greeter, who gets the
 * first names; a greeter who can't make it before 6 pm means the next is asked. No ask starts at
 * or after 6 pm, and nobody saying yes changes nothing. Every answer that comes in is recorded.
 * Then everyone with a yes is asked "still in?" (9 am on the day, or 6 pm the day before for a
 * session before 3 pm), and at the call (noon, or 8:30 pm) callSession says on or off.
 */
export const SessionWorkflow = (planId: string) => endIfGone(() => session(planId));

async function session(planId: string): Promise<string> {
  const answers = new Map<string, boolean>(); // the first greeter answer from each pass
  const stillIn = new Map<string, boolean>(); // the first "still in?" answer from each pass
  const cantCome = new Set<string>();
  setHandler(greeterAnswer, (passId, yes) => {
    if (!answers.has(passId)) answers.set(passId, yes);
  });
  setHandler(stillInAnswer, (passId, yes) => {
    if (!stillIn.has(passId)) stillIn.set(passId, yes);
  });
  setHandler(sessionCantMakeIt, (passId) => {
    cantCome.add(passId);
  });

  // ponytail: times come from the plan as first read; a session moved after this keeps them.
  const plan = await act.getSessionPlan(planId);
  const times = sessionTimes(new Date(plan.startsAt), plan.timezone);
  const until = times.greeterUntil.getTime();
  await sleepUntil(times.greeterFrom.getTime());

  const asked: string[] = [];
  const recordedNo = new Set<string>();
  const saidYes = () => asked.find((id) => answers.get(id) === true && !cantCome.has(id));
  /** Writes each no not yet written, from whoever was asked, however late it came. */
  const recordNos = async () => {
    for (const id of asked) {
      if (answers.get(id) !== false || recordedNo.has(id)) continue;
      await act.answerGreeter(id, false);
      recordedNo.add(id);
    }
  };
  /** The first yes is the greeter: recorded, and given the names. ponytail: a later yes from
   * someone else is kept in `answers` only; the agent tells them someone's on it. */
  const takeGreeter = async (greeter: string) => {
    await act.answerGreeter(greeter, true);
    return greeter;
  };
  /** A yes that came after the asking stopped. */
  const lateGreeter = async () => {
    await recordNos();
    const late = saidYes();
    return late ? takeGreeter(late) : null;
  };

  let greeter: string | null = null;
  while (Date.now() < until) {
    if ((await act.getSessionPlan(planId)).status !== "live") return "plan cancelled";
    // The session may hear "can't make it" before the pass is marked: leave them out here too.
    const candidates = (await act.greeterCandidates(planId)).filter((c) => !cantCome.has(c.passId));
    // Someone asked earlier said yes meanwhile (a greeter dropped out): take them, ask nobody new.
    const next = saidYes()
      ? null
      : nextGreeter(candidates.map((c) => ({ ...c, acceptedAt: new Date(c.acceptedAt) })));
    if (next) {
      await act.askGreeter(next);
      asked.push(next);
    }
    // Nobody left to ask: look again in 2 hours, as a yes may come in meanwhile.
    const ended = () => next !== null && (answers.has(next) || cantCome.has(next));
    await waitUntil(
      () => saidYes() !== undefined || ended(),
      next ? Date.now() + GREETER_WAIT : Math.min(Date.now() + GREETER_WAIT, until),
    );
    await recordNos();
    const yes = saidYes();
    if (!yes) continue;
    const taken = await takeGreeter(yes);
    // ponytail: a greeter who can't make it after 6 pm isn't replaced: the session goes ahead
    // without one. Ask the next member on the day if the pilot shows it matters.
    if (!(await waitUntil(() => cantCome.has(taken), until))) {
      greeter = taken;
      break;
    }
  }
  greeter ??= await lateGreeter();

  // "Still in?" to everyone with a yes.
  await sleepUntil(times.stillInAt.getTime());
  if ((await act.getSessionPlan(planId)).status !== "live") return "plan cancelled";
  greeter ??= await lateGreeter();
  await act.askStillIn(planId);

  // Each answer is recorded as it comes, until the call. A no is "can't make it": the pass's own
  // follow-up skips a pass that isn't accepted, so its workflow needs no signal.
  const recorded = new Set<string>();
  const unrecorded = () => [...stillIn.keys()].filter((id) => !recorded.has(id));
  const call = times.callAt.getTime();
  while (await waitUntil(() => unrecorded().length > 0, call)) {
    for (const id of unrecorded()) {
      await act.answerStillIn(id, stillIn.get(id) === true);
      recorded.add(id);
    }
  }
  for (const id of unrecorded()) await act.answerStillIn(id, stillIn.get(id) === true);

  if ((await act.getSessionPlan(planId)).status !== "live") return "plan cancelled";
  // callSession gives the count only to a greeter whose yes still stands.
  return (await act.callSession(planId, greeter)) === "off" ? "called off" : "going ahead";
}
