import { TIMEZONE } from "./config";

// Small timezone helpers so event times are always shown in Vancouver time,
// no matter where the server runs (Vercel servers run in UTC).

function parts(date: Date, tz = TIMEZONE) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
  });
  const p: Record<string, string> = {};
  for (const x of dtf.formatToParts(date)) p[x.type] = x.value;
  return p;
}

function offsetMs(date: Date, tz = TIMEZONE): number {
  const p = parts(date, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** "2026-10-22T18:30" typed in Vancouver → the real moment in time. */
export function localInputToDate(value: string, tz = TIMEZONE): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value || "");
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let result = guess - offsetMs(new Date(guess), tz);
  result = guess - offsetMs(new Date(result), tz); // second pass handles DST edges
  return new Date(result);
}

/** The reverse: a Date → "2026-10-22T18:30" in Vancouver, for <input type="datetime-local">. */
export function dateToLocalInput(date: Date, tz = TIMEZONE): string {
  const p = parts(date, tz);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** "2026-10-22" in Vancouver. Used to find "tomorrow's" and "yesterday's" events. */
export function localDateKey(date: Date, tz = TIMEZONE): string {
  const p = parts(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function fmtWhen(date: Date, tz = TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(date)
    .replace(/\./g, "");
}

export function fmtTime(date: Date, tz = TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "numeric", minute: "2-digit" })
    .format(date)
    .replace(/\./g, "");
}

export function fmtDay(date: Date, tz = TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, weekday: "long" }).format(date);
}

export function fmtDate(date: Date, tz = TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, month: "short", day: "numeric" })
    .format(date)
    .replace(/\./g, "");
}

/** Hour of day (0–23) in Vancouver. Drives the pass artwork (morning, afternoon, dusk, night). */
export function localHour(date: Date, tz = TIMEZONE): number {
  return +parts(date, tz).hour;
}

/** e.g. "Weekend evenings" — matches the availability options on the sign-up form. */
export function availabilitySlot(date: Date, tz = TIMEZONE): string {
  const p = parts(date, tz);
  const weekend = p.weekday === "Sat" || p.weekday === "Sun";
  const h = +p.hour;
  const part = h < 12 ? "mornings" : h < 17 ? "afternoons" : "evenings";
  return `${weekend ? "Weekend" : "Weekday"} ${part}`;
}

/** "a day relative to today" as a Vancouver date key, e.g. offset 1 = tomorrow. */
export function localDateKeyOffset(days: number, from = new Date()): string {
  return localDateKey(new Date(from.getTime() + days * 86_400_000));
}

/** "Thursday evening" in Vancouver time. */
export function dayAndPart(date: Date, tz = TIMEZONE): string {
  const h = localHour(date, tz);
  const part = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  return `${fmtDay(date, tz)} ${part}`;
}

export const hasStarted = (date: Date) => date.getTime() < Date.now();

/** True if the name is a real time zone, e.g. "America/Toronto". */
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Every event keeps its own time zone, so a Toronto event shows Toronto time. */
export const tzOf = (e: { timezone?: string | null }) => e.timezone || TIMEZONE;
