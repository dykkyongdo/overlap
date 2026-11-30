// Product rules as pure functions. Callers load the facts (counts, statuses) and pass them in;
// the rule decides. Every place that sends a pass asks canSendPass, so the limit holds
// everywhere ("one place for behaviour").

import { localDayAt, toLocal } from "./time.ts";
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
