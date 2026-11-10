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
  | { ok: false; reason: "not_active" | "weekly_limit" | "already_offered" };

export function canSendPass(facts: {
  personStatus: PersonStatus;
  /** Passes sent to this person in the 7 days before now. */
  passesSentInLast7Days: number;
  /** Whether this person already has an open pass for this plan. */
  hasOpenPassForPlan: boolean;
}): CanSendPass {
  if (facts.personStatus !== "active") return { ok: false, reason: "not_active" };
  if (facts.hasOpenPassForPlan) return { ok: false, reason: "already_offered" };
  if (facts.passesSentInLast7Days >= MAX_PASSES_PER_WEEK) {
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
