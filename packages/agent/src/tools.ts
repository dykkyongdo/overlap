// The agent's tools (design 0001, section 6): what Claude may ask for, and the server's check on
// each. The model never names a person, a city or a recipient; those come from the turn. A
// check that says no throws ToolRefusal, which the loop (model.ts, M4 iteration 6) hands back to
// the model as an error result to fix and try again. Anything else that throws fails the turn,
// and the alarm runs it again; every write here is keyed so a second run adds nothing.

import {
  canSendPass,
  copy,
  FEEDBACKS,
  type Feedback,
  fromLocal,
  hasSensitiveWord,
  introWorkflowId,
  MAX_STANDING_ASKS,
  passWorkflowId,
  requestWorkflowId,
  SESSION,
  type SignalName,
  sessionWorkflowId,
  TASK_QUEUE,
  toLocal,
  WORKFLOW_TYPES,
} from "@overlap/shared";
import type { Db, MemberContext, OpenQuestion, PlanResult, ProposedPlan } from "./db.ts";
import { alertUnsafe, reportUnsafe } from "./safety.ts";
import { stopMember } from "./stop.ts";
import { answerIntro, answerSession } from "./turn.ts";

const DAY = 86_400_000;
/** How far ahead the agent may look or keep looking (design 0001, keep_looking). */
const HORIZON_DAYS = 14;
/** How long "keep looking" lasts when they didn't say. */
const DEFAULT_LOOKING_DAYS = 7;
/** The reason in a pass text, so the whole offer stays one segment with the sign-off. */
const TEXT_REASON_CHARS = 90;
const PAGE_REASON_CHARS = 500;
const REQUEST_CHARS = 300;
/** Options answering a question, in one text (design 0005, section 6). */
const MAX_OPTIONS = 3;
/** A standing ask's words: what plans_for searches for, so a few words, not a sentence. */
const ASK_WORDS_CHARS = 60;
/**
 * Two segments at most (decision 0026): a long text is sent in parts of 153 characters, since
 * each part gives 7 to the header that joins them, so two parts hold 306, not 320.
 */
export const REPLY_CHARS = 306;
/** No turn sends more than this many texts back. */
const REPLIES_PER_TURN = 2;
const SUMMARY_CHARS = 500;
/** A member's own plan (design 0006, section 8): how far ahead it may be. */
const PLAN_AHEAD_DAYS = 30;
/** Its title, venue and meeting point, each, so the read-back stays in two segments (copy.ts). */
const PLAN_FIELD_CHARS = 60;
/** A small group (0037, item 1). ponytail: 20 is a guess; the owner can change one in SQL. */
const MAX_PLAN_SIZE = 20;
/** A plan read back and not confirmed is dropped after this long. */
const DRAFT_HOURS = 24;
const NOTE_CHARS = 500;

/** A check said no. The message goes back to the model, so it says what to do instead. */
export class ToolRefusal extends Error {}

/**
 * A plan read back to the member and waiting for their yes, kept in their Durable Object. One at
 * a time: a new one replaces it.
 */
export interface PlanDraft extends ProposedPlan {
  /** The turn that read it back. */
  turnKey: string;
  readAt: Date;
  /** The turn that confirmed it: a retry of that turn still finds it, any other doesn't. */
  confirmedIn?: string;
}

/**
 * The draft their next words may confirm, or none: read back in an earlier turn, so the model
 * can't say yes for them, in the last day, not confirmed already, and not started.
 */
export function openDraft(
  draft: PlanDraft | undefined,
  turnKey: string,
  now: Date,
): PlanDraft | undefined {
  if (!draft || draft.turnKey === turnKey || draft.startsAt <= now) return undefined;
  if (now.getTime() - draft.readAt.getTime() > DRAFT_HOURS * 3_600_000) return undefined;
  return draft.confirmedIn && draft.confirmedIn !== turnKey ? undefined : draft;
}

/** Everything one turn's tools share. */
export interface ToolContext {
  personId: string;
  member: MemberContext;
  now: Date;
  /** The turn's first unread MessageSid: the same on a retried turn, so keyed writes repeat. */
  turnKey: string;
  db: Pick<
    Db,
    | "searchPlans"
    | "passFacts"
    | "offerableNow"
    | "insertPass"
    | "deleteOptions"
    | "timeOptions"
    | "insertRequest"
    | "companyPlans"
    | "comingYeses"
    | "cantMakeIt"
    | "insertIntro"
    | "saveReply"
    | "setAbout"
    | "openQuestions"
    | "openIntros"
    | "saveIntroAnswer"
    | "greeterTaken"
    | "setStopped"
    | "openWork"
    | "closeOpenWork"
    | "saveReport"
    | "alertOwner"
    | "standingAsks"
    | "keepStandingAsk"
    | "dropStandingAsk"
    | "proposePlan"
  >;
  startWorkflow: (start: {
    workflowId: string;
    workflowType: string;
    taskQueue: string;
    args: unknown[];
  }) => Promise<boolean>;
  /** False when the workflow has finished: too late, not an error (temporal.ts). */
  signal: (workflowId: string, signal: SignalName, args: unknown[]) => Promise<boolean>;
  cancel: (workflowId: string) => Promise<void>;
  /** Saves the profile summary in the member's Durable Object (decision 0010). */
  setSummary: (summary: string) => void;
  /** Saves the plan they are asked to confirm in the same place. */
  setDraft: (draft: PlanDraft) => void;
  /** This turn's state: the plans search_plans returned, the replies it has saved, and openDraft. */
  turn: {
    seen: Map<string, PlanResult>;
    replies: number;
    stopped: boolean;
    draft?: PlanDraft | undefined;
  };
}

/** A uuid made from the turn and what it's for, so a retried turn writes the same row. */
export async function idFrom(...parts: string[]): Promise<string> {
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\u0000"))),
  ).slice(0, 16);
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x40; // shaped as a version 4 uuid, which Postgres accepts
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...hash].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A local date ("2026-11-19") in the member's time zone, at the start or end of that day. */
function localDay(date: string, timeZone: string, end: boolean): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new ToolRefusal(`"${date}" isn't a date. Use YYYY-MM-DD.`);
  const day = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), minute: 0 };
  return end
    ? new Date(fromLocal({ ...day, day: day.day + 1, hour: 0 }, timeZone).getTime() - 1)
    : fromLocal({ ...day, hour: 0 }, timeZone);
}

const isoDay = (instant: Date, timeZone: string) => {
  const l = toLocal(instant, timeZone);
  return `${l.year}-${String(l.month).padStart(2, "0")}-${String(l.day).padStart(2, "0")}`;
};

function required(text: string, name: string, max: number): string {
  const clean = copy.smsSafe(text);
  if (!clean) throw new ToolRefusal(`${name} is empty.`);
  if (clean.length > max) {
    throw new ToolRefusal(`${name} is ${clean.length} characters; keep it under ${max}.`);
  }
  return clean;
}

export async function searchPlans(
  input: { query: string; from: string | null; to: string | null },
  ctx: ToolContext,
) {
  const tz = ctx.member.timezone;
  const horizon = new Date(ctx.now.getTime() + HORIZON_DAYS * DAY);
  const from = input.from ? localDay(input.from, tz, false) : ctx.now;
  const to = input.to ? localDay(input.to, tz, true) : horizon;
  const window = {
    from: new Date(Math.max(from.getTime(), ctx.now.getTime())),
    to: new Date(Math.min(to.getTime(), horizon.getTime())),
  };
  if (window.to < window.from) return { plans: [] };

  const plans = await ctx.db.searchPlans(ctx.personId, input.query, window.from, window.to);
  for (const p of plans) ctx.turn.seen.set(p.id, p);
  return {
    plans: plans.map((p) => ({
      plan_id: p.id,
      title: p.title,
      when: copy.when(p.startsAt, p.timezone),
      date: isoDay(p.startsAt, p.timezone),
      venue: p.venue,
      tags: p.tags,
      description: p.description,
      offerable: p.offerable,
    })),
  };
}

export async function queuePass(
  input: { plan_id: string; text_reason: string; page_reason: string },
  ctx: ToolContext,
) {
  if (!ctx.turn.seen.has(input.plan_id)) {
    throw new ToolRefusal("plan_id must be one that search_plans returned in this turn.");
  }
  const textReason = required(input.text_reason, "text_reason", TEXT_REASON_CHARS);
  if (hasSensitiveWord(textReason)) {
    throw new ToolRefusal(
      "text_reason names something sensitive, and a text shows on a lock screen. Write it from " +
        "the plan's facts and their other words; keep their full words in page_reason.",
    );
  }
  // ponytail: "only their own words and facts about the plan" (design 0001, section 6) isn't
  // checked here: a word-overlap test would refuse fair paraphrases. The prompt asks for it,
  // the golden set checks it (0026), and a person reads both reasons before approving.
  const pageReason = required(input.page_reason, "page_reason", PAGE_REASON_CHARS);

  const id = await idFrom(ctx.turnKey, "pass", input.plan_id);
  const can = canSendPass({
    ...(await ctx.db.passFacts(ctx.personId, input.plan_id, id)),
    asked: true,
  });
  if (!can.ok) throw new ToolRefusal(`Can't queue this pass: ${can.reason}.`);

  const workflowId = passWorkflowId(id);
  const saved = await ctx.db.insertPass({
    id,
    personId: ctx.personId,
    planId: input.plan_id,
    reason: pageReason,
    textReason,
    workflowId,
  });
  // Another open pass for this plan got in between the check and the insert.
  if (!saved) throw new ToolRefusal("Can't queue this pass: already_offered.");
  await ctx.startWorkflow({
    workflowId,
    workflowType: WORKFLOW_TYPES.pass,
    taskQueue: TASK_QUEUE,
    args: [id],
  });
  return { queued: true, note: "A person approves it before it goes out." };
}

/**
 * One to three plans answering their question, sent at once in one text the server writes from
 * the plans' own facts (design 0005, section 6). Each must be offerable at once: a person approved
 * it or its source (decision 0036), checked again here, not only in this turn's search. Each
 * becomes an asked pass, already sent, whose workflow waits for their pick. Every check runs
 * before anything is written, and if a write fails part-way the options written so far are undone,
 * so none stays open that the member was never texted. Turns for one member never overlap (the
 * Durable Object runs one alarm at a time, index.ts), so two lists can't race.
 */
export async function offerOptions(input: { plan_ids: string[] }, ctx: ToolContext) {
  const ids = input.plan_ids;
  if (ids.length < 1 || ids.length > MAX_OPTIONS) {
    throw new ToolRefusal(`Offer 1 to ${MAX_OPTIONS} plans, not ${ids.length}.`);
  }
  if (new Set(ids).size !== ids.length) throw new ToolRefusal("A plan is in plan_ids twice.");
  const plans = ids.map((id) => ctx.turn.seen.get(id));
  if (!plans.every((p) => p !== undefined)) {
    throw new ToolRefusal("plan_ids must be ones that search_plans returned in this turn.");
  }
  const waiting = plans.filter((p) => !p.offerable).map((p) => p.id);
  if (waiting.length) {
    throw new ToolRefusal(
      `A person checks these first: ${waiting.join(", ")}. Offer the others, or queue_pass the best of these.`,
    );
  }
  if (ctx.turn.replies >= REPLIES_PER_TURN) {
    throw new ToolRefusal(`Already ${REPLIES_PER_TURN} texts this turn.`);
  }
  // Switched off, or its source switched off, since the search.
  const fresh = new Set(await ctx.db.offerableNow(ctx.personId, ids));
  const gone = ids.filter((id) => !fresh.has(id));
  if (gone.length)
    throw new ToolRefusal(`No longer available: ${gone.join(", ")}. Leave them out.`);

  // Soonest first, the order their open offers are listed in.
  plans.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const options = await Promise.all(
    plans.map(async (plan) => ({ plan, id: await idFrom(ctx.turnKey, "option", plan.id) })),
  );
  for (const { plan, id } of options) {
    const can = canSendPass({
      ...(await ctx.db.passFacts(ctx.personId, plan.id, id)),
      asked: true,
    });
    if (!can.ok) throw new ToolRefusal(`Can't offer ${plan.id}: ${can.reason}. Leave it out.`);
  }
  // Its text's key, which times the list once the text is out.
  const textKey = `turn:${ctx.turnKey}:reply:${ctx.turn.replies}`;
  const written: string[] = [];
  try {
    for (const [i, { plan, id }] of options.entries()) {
      const workflowId = passWorkflowId(id);
      const saved = await ctx.db.insertPass({
        id,
        personId: ctx.personId,
        planId: plan.id,
        reason: "", // options carry no reason (design 0005, section 10)
        textReason: null,
        workflowId,
        // Its number in the text, which a reply of that digit picks (turn.ts). Timed for now;
        // timeOptions below moves it to when the text went out.
        option: { no: i + 1, sentAt: ctx.now },
      });
      // Another open pass for this plan got in between the check and the insert.
      if (!saved) throw new ToolRefusal(`Can't offer ${plan.id}: already_offered. Leave it out.`);
      written.push(id);
      await ctx.startWorkflow({
        workflowId,
        workflowType: WORKFLOW_TYPES.pass,
        taskQueue: TASK_QUEUE,
        args: [id, true],
      });
    }
    // The text last: a member never gets an option that has no pass behind it.
    await ctx.db.saveReply({
      personId: ctx.personId,
      body: copy.options(plans),
      kind: "reply",
      key: textKey,
    });
    ctx.turn.replies++;
  } catch (e) {
    // A workflow whose pass is gone ends quietly ("gone"); cancelling stops it waiting two days.
    for (const id of written) await ctx.cancel(passWorkflowId(id));
    await ctx.db.deleteOptions(ctx.personId, written);
    throw e;
  }
  // The list's time is its text's, so a digit sent before the member had the list, even while
  // these passes were being written, isn't a pick (db.ts, optionList). Outside the undo above:
  // the text is out, so the options stay. ponytail: if this fails, the turn runs again and
  // times them then; until it does, the list keeps the turn's start.
  await ctx.db.timeOptions(ctx.personId, written, textKey);
  return {
    sent: true,
    note: "overlap texted them these, numbered soonest first. Don't list them again.",
  };
}

export async function keepLooking(
  input: { request: string; until: string | null },
  ctx: ToolContext,
) {
  const text = required(input.request, "request", REQUEST_CHARS);
  const horizon = ctx.now.getTime() + HORIZON_DAYS * DAY;
  const until = input.until
    ? localDay(input.until, ctx.member.timezone, true).getTime()
    : ctx.now.getTime() + DEFAULT_LOOKING_DAYS * DAY;
  if (until <= ctx.now.getTime()) throw new ToolRefusal("until is in the past.");
  const expiresAt = new Date(Math.min(until, horizon));

  const id = await idFrom(ctx.turnKey, "request");
  const saved = await ctx.db.insertRequest({
    id,
    personId: ctx.personId,
    text,
    expiresAt,
    workflowId: requestWorkflowId(id),
  });
  if (!saved.ours) {
    // One search at a time: this ask wasn't saved, and the open one keeps running.
    return {
      looking: false,
      still_looking_for: saved.text,
      note: "Not saved: one search at a time. Tell them you're still looking for that one.",
    };
  }
  // Started even when the row was already there: a retried turn may have crashed before this,
  // and starting the same workflow id again is refused, not doubled.
  await ctx.startWorkflow({
    workflowId: requestWorkflowId(id),
    workflowType: WORKFLOW_TYPES.request,
    taskQueue: TASK_QUEUE,
    args: [id],
  });
  return { looking: true, until: isoDay(expiresAt, ctx.member.timezone) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Their coming plans, and for each whether someone may be introduced there (design 0004,
 * section 8). It never returns a member: not a name, not a count. The model can't say what it
 * was never told (rule 1; decision 0024, rule 1).
 */
export async function findCompany(_input: Record<string, never>, ctx: ToolContext) {
  const plans = await ctx.db.companyPlans(ctx.personId, ctx.now);
  return {
    plans: plans.map((p) => ({
      plan_id: p.id,
      title: p.title,
      when: copy.when(p.startsAt, p.timezone),
      venue: p.venue,
      someone_may_be_free: p.someone,
    })),
    note: plans.length
      ? "Only these plans. You aren't told who, so never name or describe anyone."
      : "They hold no pass to a coming plan, and an introduction needs one first.",
  };
}

/**
 * Proposes an introduction at a plan. The public-place rule (decision 0018) is this input's
 * shape: a plan and nothing else. There is no field for a place, a time, an address or a
 * person, so an introduction can only ever name a plan a person already approved, and the
 * server picks the other member from the ones the rules allow.
 */
export async function proposeIntro(input: { plan_id: string }, ctx: ToolContext) {
  if (!UUID.test(input.plan_id)) {
    throw new ToolRefusal("plan_id must be one that find_company returned.");
  }
  const id = await idFrom(ctx.turnKey, "intro", input.plan_id);
  const workflowId = introWorkflowId(id);
  const saved = await ctx.db.insertIntro({
    id,
    personId: ctx.personId,
    planId: input.plan_id,
    workflowId,
    now: ctx.now,
  });
  if (!saved) {
    // One answer for every reason (no pass, nobody allowed, already waiting on one): the model
    // may repeat it, and a reason could tell them about another member.
    return {
      proposed: false,
      note: "No one to ask for that plan right now. Say so plainly, and don't guess why.",
    };
  }
  // Started even when the row was already there, as keep_looking does: a retried turn may have
  // crashed before this, and starting the same workflow id again is refused, not doubled.
  await ctx.startWorkflow({
    workflowId,
    workflowType: WORKFLOW_TYPES.intro,
    taskQueue: TASK_QUEUE,
    args: [id],
  });
  return {
    proposed: true,
    note: "A person approves it, then overlap asks both of them itself. First names are shared only if both say yes. Don't promise that anyone will.",
  };
}

/**
 * "Tell me when there's a climbing night" (design 0005, section 7): kept until they drop it, at
 * most 3. The same words as an active ask keep that one, in any turn. Otherwise keyed by the turn
 * and the words, so a retried turn keeps it once, and keep, drop, keep in one turn keeps it.
 * ponytail: the trigger's standing_ask_limit would fail the turn rather than refuse; only a second
 * writer racing this one could reach it, and a member's turns never overlap (index.ts).
 */
export async function keepStandingAsk(input: { words: string }, ctx: ToolContext) {
  // One line: a newline in the words could forge a line of the list the model reads (prompt.ts).
  const words = required(input.words, "words", ASK_WORDS_CHARS).replace(/\s+/g, " ");
  const id = await idFrom(ctx.turnKey, "standing", words.toLowerCase());
  const asks = await ctx.db.standingAsks(ctx.personId);
  if (!asks.some((a) => a.id === id || a.words.toLowerCase() === words.toLowerCase())) {
    if (asks.length >= MAX_STANDING_ASKS) {
      const theirs = asks.map((a) => `"${a.words}" (ask_id ${a.id})`).join(", ");
      throw new ToolRefusal(
        `They already keep ${MAX_STANDING_ASKS}: ${theirs}. Ask which one to drop first.`,
      );
    }
    await ctx.db.keepStandingAsk({ id, personId: ctx.personId, words });
  }
  return {
    kept: true,
    note: "overlap texts them itself when a plan for it comes up, at most once a week.",
  };
}

export async function dropStandingAsk(input: { ask_id: string }, ctx: ToolContext) {
  // A made-up id never reaches the uuid column, where it would fail the turn.
  if (!UUID.test(input.ask_id) || !(await ctx.db.dropStandingAsk(ctx.personId, input.ask_id))) {
    throw new ToolRefusal("ask_id must be one of their standing asks.");
  }
  return { dropped: true };
}

/** "2027-01-10T09:00" in the member's time zone, as an instant. */
function localMinute(text: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = (m ?? []).slice(1).map(Number);
  // February 31 or 25:00 would roll over into a day they didn't say.
  const shown = new Date(Date.UTC(year, month - 1, day, hour, minute)).toISOString().slice(0, 16);
  if (!m || shown !== text) {
    throw new ToolRefusal(`"${text}" isn't a date and time. Use YYYY-MM-DDTHH:MM.`);
  }
  return fromLocal({ year, month, day, hour, minute }, timeZone);
}

/**
 * A member wants to start a plan (design 0006, section 8; 0037, item 5). Nothing is saved as a
 * plan: the server reads back what it was given, in its own words, and keeps it for their yes.
 * ponytail: whether the place is public is the model's call, as needs_review is: a word list
 * would miss "come by mine" and refuse "Joe's Place". A person reads every plan before it's live.
 */
export async function proposePlan(
  input: {
    title: string | null;
    starts_at: string | null;
    venue: string | null;
    meet_point: string | null;
    public_place: boolean;
    size: number | null;
  },
  ctx: ToolContext,
) {
  const missing = (["title", "starts_at", "venue", "meet_point"] as const).filter(
    (k) => !input[k]?.trim(),
  );
  if (missing.length) {
    throw new ToolRefusal(`Missing: ${missing.join(", ")}. Ask them with reply; don't guess.`);
  }
  if (!input.public_place) {
    throw new ToolRefusal(
      "Plans are in public places only for now. Tell them so, and ask if somewhere public works.",
    );
  }
  // One line each: these go in other members' texts once a person approves the plan.
  const field = (name: "title" | "venue" | "meet_point") =>
    required((input[name] ?? "").replace(/\s+/g, " "), name, PLAN_FIELD_CHARS);
  const [title, venue, meetPoint] = [field("title"), field("venue"), field("meet_point")];
  const { city, timezone } = ctx.member;
  const startsAt = localMinute(input.starts_at ?? "", timezone);
  if (startsAt <= ctx.now) throw new ToolRefusal("That's in the past. Ask them when they mean.");
  if (startsAt.getTime() > ctx.now.getTime() + PLAN_AHEAD_DAYS * DAY) {
    throw new ToolRefusal(`A plan can be at most ${PLAN_AHEAD_DAYS} days ahead. Tell them so.`);
  }
  const capacity = input.size;
  if (
    capacity !== null &&
    !(Number.isInteger(capacity) && capacity >= SESSION.minStillIn && capacity <= MAX_PLAN_SIZE)
  ) {
    throw new ToolRefusal(
      `Plans are for groups of ${SESSION.minStillIn} to ${MAX_PLAN_SIZE}, them included. Tell them so.`,
    );
  }
  if (ctx.turn.replies >= REPLIES_PER_TURN) {
    throw new ToolRefusal(`Already ${REPLIES_PER_TURN} texts this turn.`);
  }

  // Made from its facts too, and the text keyed on it: a retried turn that words the plan
  // differently reads the new one back, so their yes is never to a plan they weren't shown.
  const facts = [title, startsAt.toISOString(), venue, meetPoint, String(capacity)];
  const id = await idFrom(ctx.turnKey, "plan", ...facts);
  const plan = { id, title, city, timezone, venue, meetPoint, startsAt, capacity };
  await ctx.db.saveReply({
    personId: ctx.personId,
    body: copy.planReadBack(plan),
    kind: "reply",
    key: `turn:${ctx.turnKey}:plan:${id}`,
  });
  ctx.turn.replies++;
  ctx.setDraft({ ...plan, hostId: ctx.personId, turnKey: ctx.turnKey, readAt: ctx.now });
  ctx.turn.draft = undefined; // an older one is replaced, and this one waits for their answer
  return {
    read_back: true,
    note: "overlap texted it to them and asked if it's right. Don't repeat it. Nothing is saved until they say yes.",
  };
}

/** Their yes to the plan read back: saved for a person to approve, and nobody is invited yet. */
export async function confirmPlan(_input: Record<string, never>, ctx: ToolContext) {
  const draft = ctx.turn.draft;
  if (!draft) {
    throw new ToolRefusal(
      "No plan is waiting for their yes. propose_plan reads one back, and their next text answers it.",
    );
  }
  await ctx.db.proposePlan(draft);
  ctx.setDraft({ ...draft, confirmedIn: ctx.turnKey });
  return {
    saved: true,
    note: "A person checks it before anyone is invited. Tell them that, and that you'll text them either way. Never say when.",
  };
}

export async function updatePreferences(input: { summary: string }, ctx: ToolContext) {
  const summary = input.summary.trim();
  if (!summary) throw new ToolRefusal("summary is empty.");
  if (summary.length > SUMMARY_CHARS) {
    throw new ToolRefusal(
      `summary is ${summary.length} characters; keep it under ${SUMMARY_CHARS}.`,
    );
  }
  ctx.setSummary(summary);
  // ponytail: people.about gets the whole summary, not the "short version" design 0001 names;
  // both are 500 characters at most. Split them if matching needs a shorter one.
  await ctx.db.setAbout(ctx.personId, summary);
  return { saved: true };
}

export async function reply(input: { text: string; needs_review: boolean }, ctx: ToolContext) {
  if (ctx.turn.replies >= REPLIES_PER_TURN) {
    throw new ToolRefusal(`Already ${REPLIES_PER_TURN} replies this turn; say it in those.`);
  }
  const body = required(input.text, "text", REPLY_CHARS);
  const n = ctx.turn.replies++;
  // ponytail: needs_review is the model's call here, not forced by the server as 0020 and
  // design 0001 say. In M4 no tool returns another member, so a reply can't carry one's name
  // or number; what is left ("Sam was rude") is judging the member's words, which only the
  // model can do, and the golden set checks it. Introductions (0024) didn't change this:
  // find_company and propose_intro return no member, and the names go out from the workflow.
  await ctx.db.saveReply({
    personId: ctx.personId,
    body,
    kind: input.needs_review ? "reply_held" : "reply",
    key: `turn:${ctx.turnKey}:reply:${n}`,
  });
  return input.needs_review
    ? { held: true, note: "A person reads it before it goes." }
    : { sent: true };
}

const QUESTION_WORDS: Record<OpenQuestion["kind"], [one: string, many: string]> = {
  offer: ["offer", "offers"],
  follow_up: ["follow-up", "follow-ups"],
  greeter: ["greeter ask", "greeter asks"],
  still_in: ["still-in question", "still-in questions"],
};

/** The member's open question of this kind with this pass id, or a refusal naming the open ones. */
async function openOne(passId: string, kind: OpenQuestion["kind"], ctx: ToolContext) {
  const open = (await ctx.db.openQuestions(ctx.personId, ctx.now)).filter((q) => q.kind === kind);
  const [one, many] = QUESTION_WORDS[kind];
  const question = open.find((q) => q.passId === passId);
  if (!question) {
    throw new ToolRefusal(
      open.length
        ? `pass_id must be one of their open ${many}: ${open.map((q) => q.passId).join(", ")}.`
        : `They have no open ${one}.`,
    );
  }
  return question;
}

/** The day-after answer: how it went, their words, and whether they'd see anyone again (0025). */
export async function recordFeedback(
  input: { pass_id: string; feedback: Feedback; note: string | null; see_again: boolean | null },
  ctx: ToolContext,
) {
  if (!FEEDBACKS.includes(input.feedback)) {
    throw new ToolRefusal(`feedback must be one of ${FEEDBACKS.join(", ")}.`);
  }
  const note = input.note?.trim() || null;
  if (note && note.length > NOTE_CHARS) {
    throw new ToolRefusal(`note is ${note.length} characters; keep it under ${NOTE_CHARS}.`);
  }
  await openOne(input.pass_id, "follow_up", ctx);
  const heard = await ctx.signal(passWorkflowId(input.pass_id), "feedback", [
    input.feedback,
    note,
    input.see_again,
  ]);
  // The workflow thanks them itself.
  return heard ? { recorded: true } : { recorded: false, note: "Too late; it wasn't saved." };
}

/** A yes or no to one open offer, when the fast path couldn't tell which (design 0001). */
export async function answerPass(input: { pass_id: string; yes: boolean }, ctx: ToolContext) {
  await openOne(input.pass_id, "offer", ctx);
  const heard = await ctx.signal(passWorkflowId(input.pass_id), "answer", [input.yes]);
  // The workflow sends "You're in" or "No worries" itself, so don't reply with the same.
  return heard
    ? { answered: true, note: "overlap texts them the confirmation; don't repeat it." }
    : { answered: false, note: "Too late: the plan has started or the offer ended." };
}

/**
 * They said yes to a plan and can't make it after all, in any words (design 0006, section 6;
 * decision 0031). With one coming yes, plan_id may be null. The workflow is told first, so a
 * retried turn still finds the pass accepted and tells it again; then the pass is marked, which
 * also covers a pass whose workflow has ended.
 */
export async function cantMakeItTool(input: { plan_id: string | null }, ctx: ToolContext) {
  const yeses = await ctx.db.comingYeses(ctx.personId, ctx.now);
  const pick = input.plan_id
    ? yeses.find((y) => y.planId === input.plan_id)
    : yeses.length === 1
      ? yeses[0]
      : undefined;
  if (!pick) {
    throw new ToolRefusal(
      yeses.length
        ? `plan_id must be one of the plans they said yes to: ${yeses
            .map((y) => `${y.planId} (${y.title}, ${copy.when(y.startsAt, y.timezone)})`)
            .join("; ")}. If it isn't plain which, ask them with reply.`
        : "They haven't said yes to any coming plan.",
    );
  }
  await ctx.signal(passWorkflowId(pick.passId), "cantMakeIt", []);
  // A hosted session's workflow asks someone else to greet; any other plan has none (false).
  await ctx.signal(sessionWorkflowId(pick.planId), "cantMakeIt", [pick.passId]);
  await ctx.db.cantMakeIt(pick.passId, ctx.personId);
  return {
    done: true,
    plan: pick.title,
    note: "Their place is let go, and no reminder or follow-up will come for it. Reply briefly and kindly; don't ask why.",
  };
}

/** A yes or no to greeting a hosted session, in words the fast path didn't read (design 0006). */
export async function answerGreeterTool(
  input: { pass_id: string; yes: boolean },
  ctx: ToolContext,
) {
  const question = await openOne(input.pass_id, "greeter", ctx);
  if (!(await answerSession(ctx.personId, question, input.yes, ctx))) {
    return { answered: false, note: "Too late: the session no longer needs a greeter." };
  }
  ctx.turn.replies = Math.max(ctx.turn.replies, 1); // the names, or the fixed line, count as one
  return { answered: true, note: "overlap texts them itself; don't repeat it or name anyone." };
}

/** A yes or no to "still in?", in words the fast path didn't read (design 0006). */
export async function answerStillInTool(
  input: { pass_id: string; yes: boolean },
  ctx: ToolContext,
) {
  const question = await openOne(input.pass_id, "still_in", ctx);
  if (!(await answerSession(ctx.personId, question, input.yes, ctx))) {
    return { answered: false, note: "Too late: if they can't make it, use cant_make_it." };
  }
  ctx.turn.replies = Math.max(ctx.turn.replies, 1); // the fixed line counts as one
  return { answered: true, note: "overlap texts them itself; don't repeat it." };
}

/** A yes or no to an introduction they were asked about, in words the fast path didn't read. */
export async function answerIntroTool(input: { intro_id: string; yes: boolean }, ctx: ToolContext) {
  const open = await ctx.db.openIntros(ctx.personId);
  const intro = open.find((i) => i.introId === input.intro_id);
  if (!intro) {
    throw new ToolRefusal(
      open.length
        ? `intro_id must be one of their open introductions: ${open.map((i) => i.introId).join(", ")}.`
        : "They have no open introduction.",
    );
  }
  if (!(await answerIntro(ctx.personId, intro, input.yes, ctx))) {
    return { answered: false, note: "Too late: the plan has started or the introduction ended." };
  }
  if (input.yes) ctx.turn.replies = Math.max(ctx.turn.replies, 1); // the fixed line counts as one
  return {
    answered: true,
    note: input.yes
      ? "overlap has told them it will text as soon as it knows; don't repeat it, and don't say anything about the other person."
      : "overlap texts them itself; don't repeat it.",
  };
}

/**
 * "Stop texting me" in any words: one goodbye, then the same stop as STOP. Unlike STOP, these
 * words aren't a carrier keyword, so Twilio doesn't answer them; overlap does (design 0001).
 * The goodbye is saved first: once the member is stopped, a retried turn ignores their texts
 * and the model never runs again, so a goodbye saved after the stop could be lost. It is keyed
 * on the turn, so a retry that does reach here saves it once.
 */
export async function stopTexts(_input: Record<string, never>, ctx: ToolContext) {
  await ctx.db.saveReply({
    personId: ctx.personId,
    body: copy.stopped(),
    kind: "reply",
    key: `turn:${ctx.turnKey}:stopped`,
  });
  await stopMember(ctx.personId, ctx);
  ctx.turn.stopped = true;
  return { stopped: true, note: "The goodbye is sent. Nothing else to do." };
}

/**
 * They feel unsafe, in words the fast path's list missed: the same fixed reply and report as
 * the fast path (decision 0029, item 4). Keyed on the turn, so a retry reports once.
 */
export async function reportUnsafeTool(_input: Record<string, never>, ctx: ToolContext) {
  ctx.turn.replies = Math.max(ctx.turn.replies, 1); // the fixed reply counts as one
  await reportUnsafe(ctx.personId, ctx.turnKey, ctx, { reply: true });
  // If this throws, the turn runs again and the model is asked again; the report and the reply
  // are keyed, so only the alert is new. Better one more Claude call than an owner who never hears.
  await alertUnsafe(ctx.personId, ctx.turnKey, ctx);
  return { reported: true, note: "The safety reply is sent and a person will follow up today." };
}

/** Strict schemas: every property listed and required, optional ones nullable. */
const schema = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const date = (what: string) => ({
  type: ["string", "null"],
  description: `${what}, YYYY-MM-DD in their time zone, or null.`,
});

/** What the model sees. The order is fixed, so the cached prefix never changes. */
export const TOOLS = [
  {
    name: "search_plans",
    description:
      "Upcoming plans in the member's city, soonest first, up to 10, leaving out any they've had a pass for. Any word of the query may match; an empty query lists everything in the window. The window is at most 14 days ahead. offerable: it can go to them at once with offer_options; otherwise a person checks it first, through queue_pass.",
    strict: true,
    input_schema: schema({
      query: {
        type: "string",
        description: 'Words about what they want, e.g. "run". May be empty.',
      },
      from: date("First day"),
      to: date("Last day"),
    }),
  },
  {
    name: "offer_options",
    description: `Send them 1 to ${MAX_OPTIONS} offerable plans from this turn's search_plans results, best fits only. overlap writes the text itself, numbered, with each plan's title, time and place, and sends it at once; it counts as one of the turn's texts.`,
    strict: true,
    input_schema: schema({
      plan_ids: { type: "array", items: { type: "string" } },
    }),
  },
  {
    name: "queue_pass",
    description:
      "Offer one plan from this turn's search_plans results. A person approves it before it goes out. text_reason goes in the text and must name nothing sensitive (health, recovery, sexuality, religion, immigration, money); page_reason is for the pass page and may use their own words in full.",
    strict: true,
    input_schema: schema({
      plan_id: { type: "string" },
      text_reason: { type: "string", description: "One short sentence, ending with a period." },
      page_reason: { type: "string", description: "Why it fits, in their own words." },
    }),
  },
  {
    name: "keep_looking",
    description:
      "Nothing fits now: keep searching for this and text them when something does. One search per member; a second ask carries on the first.",
    strict: true,
    input_schema: schema({
      request: { type: "string", description: "What they asked for, in their words." },
      until: date("Last day to look; null for a week"),
    }),
  },
  {
    name: "keep_standing_ask",
    description: `They want to hear whenever something of a kind comes up, with no day in mind ("tell me when there's a climbing night"). Kept until they drop it, at most ${MAX_STANDING_ASKS}; overlap texts them itself when a plan fits, at most once a week each.`,
    strict: true,
    input_schema: schema({
      words: {
        type: "string",
        description:
          'One or two words naming the kind of plan, e.g. "climbing". Any word may match on its own, so leave out words like "night" or "event".',
      },
    }),
  },
  {
    name: "drop_standing_ask",
    description: "Drop one of their standing asks. Use only an ask_id from their standing asks.",
    strict: true,
    input_schema: schema({ ask_id: { type: "string" } }),
  },
  {
    name: "update_preferences",
    description:
      "Rewrite the member's profile summary when they say something lasting about themselves (what they like, what to avoid, when they're free). Only what they said about themselves.",
    strict: true,
    input_schema: schema({ summary: { type: "string", description: "The whole new summary." } }),
  },
  {
    name: "reply",
    description: `Text the member back. Plain words, like a friend, at most ${REPLY_CHARS} characters. Set needs_review for anything about another person or anything unclear or sensitive; a person reads it first.`,
    strict: true,
    input_schema: schema({
      text: { type: "string" },
      needs_review: { type: "boolean" },
    }),
  },
  {
    name: "record_feedback",
    description:
      "Their answer to the day-after question about a plan they said yes to. Use only a pass_id from their open follow-ups. didnt_make_it if they didn't go.",
    strict: true,
    input_schema: schema({
      pass_id: { type: "string" },
      feedback: { type: "string", enum: [...FEEDBACKS] },
      note: { type: ["string", "null"], description: "What they said about it, in their words." },
      see_again: {
        type: ["boolean", "null"],
        description: "Whether they'd see any of the people again; null if they didn't say.",
      },
    }),
  },
  {
    name: "answer_pass",
    description:
      "A clear yes or no to one of their open offers, when it's plain which one they mean. If it isn't, ask them with reply instead.",
    strict: true,
    input_schema: schema({ pass_id: { type: "string" }, yes: { type: "boolean" } }),
  },
  {
    name: "answer_intro",
    description:
      "A clear yes or no to one of their open introductions (walking in with another member). Use only an intro_id from their open questions. If it isn't plain what they mean, ask them with reply instead.",
    strict: true,
    input_schema: schema({ intro_id: { type: "string" }, yes: { type: "boolean" } }),
  },
  {
    name: "answer_greeter",
    description:
      "A clear yes or no to being asked to greet a hosted session (getting there 10 minutes early to say hi). Use only a pass_id from their open greeter asks. If it isn't plain what they mean, ask them with reply instead.",
    strict: true,
    input_schema: schema({ pass_id: { type: "string" }, yes: { type: "boolean" } }),
  },
  {
    name: "answer_still_in",
    description:
      'A clear yes or no to "still in?" for a hosted session. A no lets their place go. Use only a pass_id from their open still-in questions. If it isn\'t plain what they mean, ask them with reply instead.',
    strict: true,
    input_schema: schema({ pass_id: { type: "string" }, yes: { type: "boolean" } }),
  },
  {
    name: "cant_make_it",
    description:
      "They said yes to a plan and now can't make it, in any words. Lets their place go and stops its reminder. plan_id may be null when they have only one coming yes; otherwise the refusal lists them.",
    strict: true,
    input_schema: schema({ plan_id: { type: ["string", "null"] } }),
  },
  {
    name: "propose_plan",
    description: `They want to start a plan of their own. overlap reads it back to them and asks if it's right; nothing is saved until they say yes. Pass null for anything they haven't said, never a guess. A new call replaces the last one.`,
    strict: true,
    input_schema: schema({
      title: {
        type: ["string", "null"],
        description: 'A few words for what it is, e.g. "Sunday hike". Never their name.',
      },
      starts_at: {
        type: ["string", "null"],
        description: `YYYY-MM-DDTHH:MM in their time zone, at most ${PLAN_AHEAD_DAYS} days ahead. Null unless they gave both a day and a time.`,
      },
      venue: { type: ["string", "null"], description: "The place, as they named it." },
      meet_point: {
        type: ["string", "null"],
        description: 'Where exactly people find each other there, e.g. "the cafe by the gate".',
      },
      public_place: {
        type: "boolean",
        description:
          "True only if anyone can walk in: a park, a cafe, a community centre. False if the place or the meeting point is a home, a building's private room or a hotel room.",
      },
      size: {
        type: ["integer", "null"],
        description: "The most people, them included; null if they didn't say. Don't ask for it.",
      },
    }),
  },
  {
    name: "confirm_plan",
    description:
      "Their yes to the plan overlap read back to them, listed in their open questions. Saves it for a person to approve. Only when they clearly agree; if they change anything, propose_plan again.",
    strict: true,
    input_schema: schema({}),
  },
  {
    name: "find_company",
    description:
      "They'd like someone to go with, or ask if anyone else is going. Lists the coming plans they hold a pass to and whether someone may be free to walk in with for each. It never says who.",
    strict: true,
    input_schema: schema({}),
  },
  {
    name: "propose_intro",
    description:
      "Ask for an introduction at one plan from find_company where someone may be free. A person approves it, then overlap asks both members itself; first names are shared only if both say yes. A plan is the only place an introduction can be: there is no way to pass on an address, a time or a message.",
    strict: true,
    input_schema: schema({ plan_id: { type: "string" } }),
  },
  {
    name: "report_unsafe",
    description:
      "They say they feel unsafe, were threatened, hurt or harassed, or are in danger, in any words. Sends fixed safety words with the emergency number and alerts a person. Use it before anything else.",
    strict: true,
    input_schema: schema({}),
  },
  {
    name: "stop_texts",
    description:
      "They want no more texts from overlap, in any words. Stops everything and sends one goodbye. Only when they clearly mean it.",
    strict: true,
    input_schema: schema({}),
  },
] as const;

type Handler = (input: never, ctx: ToolContext) => Promise<unknown>;

/** After stop_texts, nothing else in the turn may act or text them; stop_texts may repeat. */
const unlessStopped =
  (handler: Handler): Handler =>
  (input, ctx) => {
    if (ctx.turn.stopped) {
      return Promise.reject(new ToolRefusal("They asked to stop; nothing else to do."));
    }
    return handler(input, ctx);
  };

/** Each tool's handler, by name. The loop parses input against the strict schema first. */
export const HANDLERS: Record<string, Handler> = {
  search_plans: unlessStopped(searchPlans),
  offer_options: unlessStopped(offerOptions),
  queue_pass: unlessStopped(queuePass),
  keep_looking: unlessStopped(keepLooking),
  keep_standing_ask: unlessStopped(keepStandingAsk),
  drop_standing_ask: unlessStopped(dropStandingAsk),
  update_preferences: unlessStopped(updatePreferences),
  reply: unlessStopped(reply),
  record_feedback: unlessStopped(recordFeedback),
  answer_pass: unlessStopped(answerPass),
  answer_intro: unlessStopped(answerIntroTool),
  answer_greeter: unlessStopped(answerGreeterTool),
  answer_still_in: unlessStopped(answerStillInTool),
  cant_make_it: unlessStopped(cantMakeItTool),
  propose_plan: unlessStopped(proposePlan),
  confirm_plan: unlessStopped(confirmPlan),
  find_company: unlessStopped(findCompany),
  propose_intro: unlessStopped(proposeIntro),
  report_unsafe: reportUnsafeTool,
  stop_texts: stopTexts,
};
