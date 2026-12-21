// Wall-clock maths in a member's or plan's time zone, with only the built-in Intl API: no
// dependency, and nothing that reads the clock, so it's safe inside Temporal's deterministic
// workflow sandbox. "Now" is always passed in.

export interface LocalTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The wall-clock time an instant shows in a time zone. */
export function toLocal(instant: Date, timeZone: string): LocalTime {
  const parts: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 0,
    day: parts.day ?? 0,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
  };
}

/** How far the zone is ahead of UTC at this instant, in milliseconds (Vancouver: -7h all year since 2026; Los Angeles: -7h or -8h). */
function offsetMs(instant: Date, timeZone: string): number {
  const l = toLocal(instant, timeZone);
  const asIfUtc = Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute);
  return asIfUtc - Math.floor(instant.getTime() / 60_000) * 60_000;
}

/**
 * The instant at which a time zone's clocks show this wall-clock time. Days and months may
 * overflow (day 32 rolls into the next month). In the hour that's skipped when clocks spring
 * forward, it returns the instant one hour later; in the hour repeated in the fall, the first.
 */
export function fromLocal(local: LocalTime, timeZone: string): Date {
  const asIfUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  // Two candidates: one using the offset before a nearby clock change, one using the offset after.
  const first = asIfUtc - offsetMs(new Date(asIfUtc), timeZone);
  const second = asIfUtc - offsetMs(new Date(first), timeZone);
  const shows = (t: number) => {
    const l = toLocal(new Date(t), timeZone);
    return Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute) === asIfUtc;
  };
  const valid = [first, second].filter(shows);
  // Both valid: the repeated hour in the fall, take the first. None: the skipped hour, take the later.
  return new Date(valid.length > 0 ? Math.min(...valid) : Math.max(first, second));
}

/** Whether two instants fall on the same local day: "today" or "tomorrow" in a session's texts. */
export function sameDay(a: Date, b: Date, timeZone: string): boolean {
  const x = toLocal(a, timeZone);
  const y = toLocal(b, timeZone);
  return x.year === y.year && x.month === y.month && x.day === y.day;
}

/** The same wall-clock date, shifted by whole days, at the given hour. */
export function localDayAt(instant: Date, timeZone: string, dayShift: number, hour: number): Date {
  const l = toLocal(instant, timeZone);
  return fromLocal(
    { year: l.year, month: l.month, day: l.day + dayShift, hour, minute: 0 },
    timeZone,
  );
}

/**
 * The first start after now of a weekly plan: the weekday (0 is Sunday) at the local hour and
 * minute, in its time zone (design 0006, section 5). The wall-clock time is kept across a clock
 * change. Always within the next 7 days, so the import, run daily, makes each session up to a
 * week ahead (6 days, the day after the last one), and a day it misses is made the next.
 */
export function nextWeekly(
  now: Date,
  timeZone: string,
  weekday: number,
  hour: number,
  minute: number,
): Date {
  const l = toLocal(now, timeZone);
  for (let d = 0; ; d++) {
    if (new Date(Date.UTC(l.year, l.month - 1, l.day + d)).getUTCDay() !== weekday) continue;
    const start = fromLocal(
      { year: l.year, month: l.month, day: l.day + d, hour, minute },
      timeZone,
    );
    if (start > now) return start;
  }
}
