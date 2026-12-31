// Domain types for slice 1 (design 0001). Each status list must match the check constraint in
// db/migrations (src/types.test.ts compares them), so the database and the code can't drift.

/** `pending`: signed up, number not yet confirmed by a YES (design 0004, section 7). */
export const PERSON_STATUSES = ["pending", "active", "paused", "stopped"] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

/** `proposed`: a member started it and it waits for a person (design 0006, section 8); never found or offered. */
export const PLAN_STATUSES = ["proposed", "live", "done", "cancelled"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** The feed formats the import reads (ical.ts, bibliocommons.ts). */
export const SOURCE_KINDS = ["ical", "bibliocommons"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** A feed or calendar (decision 0036). `proposed`: imported, each plan waits for a person.
 * `approved`: its plans may answer a question at once. `off`: not imported, its plans hidden. */
export const SOURCE_STATUSES = ["proposed", "approved", "off"] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

/** One of overlap's weekly plans (design 0006, section 5). `active`: the import makes its
 * sessions. `paused`: it makes none; sessions already made go ahead. `ended`: for good. */
export const SERIES_STATUSES = ["active", "paused", "ended"] as const;
export type SeriesStatus = (typeof SERIES_STATUSES)[number];

export const PASS_STATUSES = [
  "suggested",
  "approved",
  "sent",
  "accepted",
  "declined",
  "expired",
  // A yes taken back (design 0006, section 6): no reminder, no follow-up, not counted as coming.
  "cant_make_it",
  // A yes after the plan filled (design 0006, section 6): "it's full", not counted as coming.
  "full",
] as const;
export type PassStatus = (typeof PASS_STATUSES)[number];

/** Passes still waiting on someone. A person never has two of these for the same plan. */
export const OPEN_PASS_STATUSES = [
  "suggested",
  "approved",
  "sent",
  "accepted",
] as const satisfies readonly PassStatus[];

/** A hosted session's greeter ask (design 0006, section 6). `asked`: no answer, or none in time. */
export const GREETER_ANSWERS = ["asked", "yes", "no"] as const;
export type GreeterAnswer = (typeof GREETER_ANSWERS)[number];

export const FITS = ["strong", "good", "maybe"] as const;
export type Fit = (typeof FITS)[number];

export const FEEDBACKS = ["loved", "fine", "not_for_me", "didnt_make_it"] as const;
export type Feedback = (typeof FEEDBACKS)[number];

export const REQUEST_STATUSES = ["open", "found", "expired", "cancelled"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/**
 * An introduction (decision 0024; design 0004, section 8). `suggested` waits for a person,
 * `offered` for two yeses; `introduced` is the only one where first names were released.
 */
export const INTRO_STATUSES = [
  "suggested",
  "offered",
  "introduced",
  "declined",
  "expired",
  "cancelled",
  "rejected",
] as const;
export type IntroStatus = (typeof INTRO_STATUSES)[number];

export const MESSAGE_STATUSES = ["received", "dry_run", "queued", "sent", "failed"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export interface Person {
  id: string;
  phone: string;
  firstName: string;
  city: string;
  /** IANA time zone, e.g. "America/Vancouver". */
  timezone: string;
  about: string;
  status: PersonStatus;
}

export interface Plan {
  id: string;
  title: string;
  description: string;
  tags: string[];
  city: string;
  timezone: string;
  venue: string;
  meetPoint: string;
  startsAt: Date;
  endsAt: Date | null;
  capacity: number | null;
  status: PlanStatus;
}

export interface Pass {
  id: string;
  personId: string;
  planId: string;
  /** For the pass page, in their own words. */
  reason: string;
  /** For the text, with nothing sensitive (decision 0030). Null: the text uses `reason`. */
  textReason: string | null;
  /** They asked for it, so it doesn't count against the weekly limit (0022, 0029). */
  asked: boolean;
  fit: Fit;
  status: PassStatus;
  workflowId: string | null;
  sentAt: Date | null;
  answeredAt: Date | null;
  feedback: Feedback | null;
  feedbackNote: string | null;
  seeAgain: boolean | null;
}

export interface Request {
  id: string;
  personId: string;
  text: string;
  status: RequestStatus;
  expiresAt: Date;
  workflowId: string | null;
}
