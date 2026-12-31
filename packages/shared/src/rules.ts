// Product rules as pure functions. Callers load the facts (counts, statuses) and pass them in;
// the rule decides. Every place that sends a pass asks canSendPass, so the limit holds
// everywhere ("one place for behaviour").

import type { GENDERS, PAIR_WITH } from "./signup.ts";
import { fromLocal, localDayAt, toLocal } from "./time.ts";
import type { PersonStatus } from "./types.ts";

/** At most this many passes per person in any 7 days ("calm, not compulsive"). */
export const MAX_PASSES_PER_WEEK = 2;

/** Texts go out only between these local hours: 9 am up to, not including, 9 pm. */
export const TEXTING_HOURS = { start: 9, end: 21 } as const;

/** Reminders and follow-ups go out at this local hour. */
export const NUDGE_HOUR = 10;

const HOUR = 3_600_000;

export type CanSendPass =
  | { ok: true }
  | { ok: false; reason: "not_active" | "weekly_limit" | "already_offered" | "not_available" };

export function canSendPass(facts: {
  personStatus: PersonStatus;
  /** Unasked passes sent to this person in the 7 days before now. */
  passesSentInLast7Days: number;
  /** The member asked for it ("anything Saturday?"), so the weekly limit doesn't apply (0029). */
  asked: boolean;
  /** Whether this person already has an open pass for this plan. */
  hasOpenPassForPlan: boolean;
  /**
   * Someone across a block from this person holds a pass to the plan (decision 0018). The reason
   * it gives says nothing about why, because the model may repeat it to the member.
   */
  blockedAtPlan: boolean;
}): CanSendPass {
  if (facts.personStatus !== "active") return { ok: false, reason: "not_active" };
  if (facts.blockedAtPlan) return { ok: false, reason: "not_available" };
  if (facts.hasOpenPassForPlan) return { ok: false, reason: "already_offered" };
  if (!facts.asked && facts.passesSentInLast7Days >= MAX_PASSES_PER_WEEK) {
    return { ok: false, reason: "weekly_limit" };
  }
  return { ok: true };
}

type PairWith = (typeof PAIR_WITH)[number];
type Gender = (typeof GENDERS)[number] | null;

/** Whether someone with this pairing limit may be paired with someone of this gender (0030). */
export function pairsWith(pairWith: PairWith, gender: Gender): boolean {
  if (pairWith === "anyone") return true;
  // A limit and no answer: no. The limit is a promise, so not knowing isn't a yes.
  return gender === (pairWith === "women" ? "woman" : "man");
}

export type CanIntroduce =
  | { ok: true }
  | { ok: false; reason: "not_active" | "no_pass" | "not_available" };

/**
 * Whether two members may be introduced at a plan (decisions 0024, 0030; design 0004, section
 * 8). The SQL function company_for is the same rule as one query; the agent's db.test.ts checks
 * the two agree. The asker's own side gets a reason the agent can act on. Whatever is wrong on
 * the other member's side, or between the two, is "not_available" and nothing more: the model
 * may repeat a reason, and no member learns another's limits, reports, week or earlier no.
 */
export function canIntroduce(facts: {
  /** The member who asked for someone to go with. */
  asker: {
    status: PersonStatus;
    pairWith: PairWith;
    gender: Gender;
    /** As for the other: an introduction is two passes to the same plan (0024). */
    hasPassForPlan: boolean;
  };
  other: {
    status: PersonStatus;
    pairWith: PairWith;
    gender: Gender;
    /** They said at sign-up that they'd like someone to go with. */
    wantsCompany: boolean;
    /** They hold a pass to the plan that was sent to them or that they said yes to. */
    hasPassForPlan: boolean;
    /** Passes and introductions they didn't ask for, sent in the 7 days before now. */
    unaskedInLast7Days: number;
  };
  /** The plan is live and hasn't started: the only place an introduction can name (0018). */
  planIsOpen: boolean;
  /** A block between them, or a report by either about the other (0024, rule 2). */
  keptApart: boolean;
  /** These two were already offered this plan together, however it ended. */
  alreadyOffered: boolean;
}): CanIntroduce {
  const { asker, other } = facts;
  if (asker.status !== "active") return { ok: false, reason: "not_active" };
  if (!asker.hasPassForPlan) return { ok: false, reason: "no_pass" };
  if (
    !facts.planIsOpen ||
    facts.keptApart ||
    other.status !== "active" ||
    !other.wantsCompany ||
    !other.hasPassForPlan ||
    !pairsWith(asker.pairWith, other.gender) ||
    !pairsWith(other.pairWith, asker.gender) ||
    facts.alreadyOffered ||
    other.unaskedInLast7Days >= MAX_PASSES_PER_WEEK
  ) {
    return { ok: false, reason: "not_available" };
  }
  return { ok: true };
}

/**
 * Standing asks a member may keep at once (decision 0035). The migration's trigger holds the same
 * limit in SQL, so a fourth is refused however it is written.
 */
export const MAX_STANDING_ASKS = 3;

/**
 * Whether a standing ask may text again: at most once a week each (0035), outside the Tuesday
 * rhythm. The SQL function standing_ask_due is the same rule; the workers' tests check they agree.
 */
export function standingAskDue(lastSentAt: Date | null, now: Date): boolean {
  return lastSentAt === null || now.getTime() - lastSentAt.getTime() >= 7 * 24 * HOUR;
}

/** The earliest moment at or after `instant` that falls within texting hours. */
export function nextTextingTime(instant: Date, timeZone: string): Date {
  const { hour } = toLocal(instant, timeZone);
  if (hour < TEXTING_HOURS.start) return localDayAt(instant, timeZone, 0, TEXTING_HOURS.start);
  if (hour >= TEXTING_HOURS.end) return localDayAt(instant, timeZone, 1, TEXTING_HOURS.start);
  return instant;
}

/**
 * When to remind someone who said yes: 10 am the day before the plan, local time. If that's
 * already past (they said yes late), right away within texting hours, as long as there are
 * still 3 hours to go. Otherwise no reminder: they only just said yes.
 */
export function reminderTime(planStartsAt: Date, timeZone: string, now: Date): Date | null {
  const dayBefore = localDayAt(planStartsAt, timeZone, -1, NUDGE_HOUR);
  if (dayBefore > now) return dayBefore;
  const soon = nextTextingTime(now, timeZone);
  return planStartsAt.getTime() - soon.getTime() >= 3 * HOUR ? soon : null;
}

/** When to ask how it went: 10 am the day after the plan, local time. */
export function followUpTime(planStartsAt: Date, timeZone: string): Date {
  return localDayAt(planStartsAt, timeZone, 1, NUDGE_HOUR);
}

// A hosted session (design 0006, section 6): the greeter, "still in?" and the call.

/**
 * A hosted session's hours, local to the plan. The greeter is asked from 10 am to 6 pm the day
 * before; an ask starts only before 6 pm, so for an early start it never lands with "still in?".
 * A session starting at `earlyBefore` or later has "still in?" and the call on the day; an earlier
 * one has both the day before, so each is inside texting hours with time to answer (the owner's
 * choice, 2026-12-17; design 0006, section 6).
 */
export const SESSION = {
  greeterFrom: NUDGE_HOUR,
  greeterUntil: 18,
  /** How long one greeter ask waits for an answer before the next member is asked. */
  greeterWaitHours: 2,
  /** Fewer still in at the call (a yes, or no answer yet) and the session is called off. */
  minStillIn: 3,
  /** "People from last time are invited" needs this many others sent theirs: one isn't "people". */
  minLastTime: 2,
  /** "It's off" names one other plan that starts within this many days. */
  otherPlanDays: 7,
  earlyBefore: 15,
  stillIn: { hour: 9, minute: 0 },
  call: { hour: 12, minute: 0 },
  earlyStillIn: { hour: 18, minute: 0 },
  earlyCall: { hour: 20, minute: 30 },
} as const;

export interface SessionTimes {
  greeterFrom: Date;
  greeterUntil: Date;
  stillInAt: Date;
  callAt: Date;
}

/** When a hosted session asks and decides (SESSION). `greeterUntil` is exclusive. */
export function sessionTimes(startsAt: Date, timeZone: string): SessionTimes {
  const l = toLocal(startsAt, timeZone);
  const at = (shift: number, t: { hour: number; minute: number }) =>
    fromLocal({ ...l, day: l.day + shift, hour: t.hour, minute: t.minute }, timeZone);
  const early = l.hour < SESSION.earlyBefore;
  return {
    greeterFrom: at(-1, { hour: SESSION.greeterFrom, minute: 0 }),
    greeterUntil: at(-1, { hour: SESSION.greeterUntil, minute: 0 }),
    stillInAt: early ? at(-1, SESSION.earlyStillIn) : at(0, SESSION.stillIn),
    callAt: early ? at(-1, SESSION.earlyCall) : at(0, SESSION.call),
  };
}

export interface GreeterCandidate {
  passId: string;
  /** The member who started the plan (design 0006, section 8). */
  host: boolean;
  /** Said yes to greet an earlier session of this series. */
  greetedBefore: boolean;
  acceptedAt: Date;
  /** Asked already this session, whatever the answer. */
  asked: boolean;
}

/**
 * Who to ask to greet next, of the members with a yes: the host, then anyone who greeted this
 * series before, then the earliest yes. Null once everyone has been asked.
 */
export function nextGreeter(candidates: readonly GreeterCandidate[]): string | null {
  const [first] = candidates
    .filter((c) => !c.asked)
    .sort(
      (a, b) =>
        Number(b.host) - Number(a.host) ||
        Number(b.greetedBefore) - Number(a.greetedBefore) ||
        a.acceptedAt.getTime() - b.acceptedAt.getTime() ||
        (a.passId < b.passId ? -1 : 1),
    );
  return first?.passId ?? null;
}

// ponytail: a word list is a floor, not a filter (decision 0030). The person approving each pass
// is the second check, and the list grows from what they catch. Words common in plan names
// ("race", "budget", "clean", "bi-weekly") are left out on purpose; a false alarm only makes the
// agent write the reason again, but too many make the check useless.
const SENSITIVE = [
  // health and disability
  "health",
  "sick",
  "illness",
  "disease",
  "cancer",
  "diabetes",
  "hiv",
  "disability",
  "disabled",
  "wheelchair",
  "chronic",
  "pregnant",
  "pregnancy",
  "injury",
  "surgery",
  "deaf",
  "blind",
  "autism",
  "autistic",
  "adhd",
  // mental health
  "mental",
  "anxiety",
  "anxious",
  "depression",
  "depressed",
  "therapy",
  "therapist",
  "bipolar",
  "ptsd",
  "trauma",
  "grief",
  "grieving",
  "lonely",
  "loneliness",
  "suicide",
  // sobriety and recovery
  "sober",
  "sobriety",
  "recovery",
  "alcoholic",
  "addiction",
  "addict",
  "aa",
  "rehab",
  // sexual orientation and gender identity
  "gay",
  "lesbian",
  "queer",
  "bisexual",
  "trans",
  "transgender",
  "nonbinary",
  "non-binary",
  "lgbt",
  "lgbtq",
  "lgbtq+",
  "2slgbtq+",
  "pride",
  // religion
  "religion",
  "religious",
  "church",
  "christian",
  "muslim",
  "mosque",
  "jewish",
  "synagogue",
  "temple",
  "hindu",
  "sikh",
  "buddhist",
  "faith",
  "pray",
  "prayer",
  "bible",
  // ethnicity and immigration status
  "immigrant",
  "immigration",
  "refugee",
  "visa",
  "undocumented",
  "asylum",
  "ethnic",
  "racial",
  // money
  "money",
  "broke",
  "debt",
  "unemployed",
  "laid off",
  "income",
  "afford",
  "poor",
];
const SENSITIVE_PATTERN = new RegExp(
  `(?<!\\w)(${SENSITIVE.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?!\\w)`,
  "i",
);

/** True if a text names something sensitive, so it can't go on a lock screen (decision 0030). */
export function hasSensitiveWord(text: string): boolean {
  return SENSITIVE_PATTERN.test(text);
}
