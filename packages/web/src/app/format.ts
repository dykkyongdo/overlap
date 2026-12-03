export const KINDS: Record<string, string> = {
  felt_unsafe: "Felt unsafe",
  harassment: "Harassment",
  uncomfortable: "Uncomfortable",
  no_show: "No-show",
  other: "Other",
  block: "Block request",
};

// ponytail: reports and texts in Vancouver time, the only city; the owner's own zone when
// there's a second one.
export const when = (iso: string, timeZone = "America/Vancouver") =>
  new Date(iso).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short", timeZone });

const offsetMs = (at: number, timeZone: string) => {
  const name =
    new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const m = /([+-])(\d{2}):(\d{2})/.exec(name); // "GMT" alone is UTC
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000 : 0;
};

/**
 * A date-time field's value ("2026-12-05T19:00"), read as a clock in `timeZone`, as an instant
 * with its offset (the agent refuses a time without one). Null for anything else: a date that
 * doesn't exist (30 February), or a time the clocks skip in spring. A time the clocks repeat in
 * the fall is the first of the two, as fromLocal in packages/shared has it (which this package
 * doesn't import).
 */
export function instantOf(local: string, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const wall = Date.parse(`${local}Z`);
  if (Number.isNaN(wall)) return null;
  try {
    // Two candidates: the offset before a nearby clock change, and the one after.
    const first = wall - offsetMs(wall, timeZone);
    const second = wall - offsetMs(first, timeZone);
    // Kept only if that zone's clocks show what was typed. Date.parse rolls 30 February into
    // March, and no instant shows a skipped time, so neither comes back as typed.
    const shows = (at: number) =>
      new Date(at + offsetMs(at, timeZone)).toISOString().slice(0, 16) === local;
    const valid = [first, second].filter(shows);
    return valid.length > 0 ? new Date(Math.min(...valid)).toISOString() : null;
  } catch {
    return null; // a zone this runtime doesn't know
  }
}
