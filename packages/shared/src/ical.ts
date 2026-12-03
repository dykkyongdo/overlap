// An iCal feed's text to the events overlap can import (design 0005, section 5). Pure: no fetch
// and no clock, so it runs anywhere. Written against the feeds in research note 21, which use
// plain times and no repeat rules, so there is no iCal library here.
//
// A feed is text from outside. It is only ever turned into strings and dates: never run, and
// never trusted to be well formed.

import { fromLocal } from "./time.ts";

export interface IcalEvent {
  /** The feed's own id for the event; with the source, what makes an import happen once. */
  uid: string;
  title: string;
  description: string;
  venue: string;
  startsAt: Date;
  endsAt: Date | null;
  /** The link back to the listing, when the feed gives one. */
  url: string | null;
  tags: string[];
}

export interface ParsedFeed {
  events: IcalEvent[];
  /** Events left out: no id, title, start time or place; cancelled; or repeating. */
  skipped: number;
}

interface Property {
  params: string;
  value: string;
}

// `\n` is a line break, and `\,` `\;` `\\` are the character itself (RFC 5545, 3.3.11).
const unescapeText = (value: string) =>
  value.replace(/\\([nN,;\\])/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c)).trim();

// Splits on commas that aren't escaped, for CATEGORIES.
const list = (value: string) =>
  value
    .split(/(?<!\\),/)
    .map(unescapeText)
    .filter(Boolean);

/** A date-time value to an instant, or null for a date with no time (an all-day event). */
function instant(prop: Property, feedTimeZone: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/.exec(prop.value.trim());
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1, 6).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  let at: Date;
  if (m[7] === "Z") {
    at = new Date(Date.UTC(year, month - 1, day, hour, minute));
  } else {
    // A wall-clock time: in the zone the property names, or the feed's own when it names none.
    const zone = /(?:^|;)TZID=([^;]+)/i.exec(prop.params)?.[1] ?? feedTimeZone;
    try {
      at = fromLocal({ year, month, day, hour, minute }, zone);
    } catch {
      return null; // a zone name this runtime doesn't know
    }
  }
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * The importable events in a feed. An event needs an id, a title, a start time and a place;
 * one without all four is skipped, not guessed. `feedTimeZone` (IANA) is used for times that
 * carry no zone.
 */
export function parseIcal(text: string, feedTimeZone: string): ParsedFeed {
  // A line that starts with a space or a tab continues the one before it (RFC 5545, 3.1).
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);

  const events: IcalEvent[] = [];
  let skipped = 0;
  let current: Map<string, Property> | null = null;
  let nested = 0; // inside an alarm or another block within the event

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = new Map();
      nested = 0;
      continue;
    }
    if (!current) continue; // the calendar's header, and time zone blocks
    if (line.startsWith("BEGIN:")) nested++;
    else if (line.startsWith("END:") && nested > 0) nested--;
    else if (line === "END:VEVENT") {
      const event = toEvent(current, feedTimeZone);
      if (event) events.push(event);
      else skipped++;
      current = null;
    } else if (nested === 0) {
      const m = /^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(line);
      const name = m?.[1]?.toUpperCase();
      // The first of each property wins.
      if (m && name && !current.has(name))
        current.set(name, { params: m[2] ?? "", value: m[3] ?? "" });
    }
  }
  return { events, skipped };
}

function toEvent(props: Map<string, Property>, feedTimeZone: string): IcalEvent | null {
  const text = (name: string) => unescapeText(props.get(name)?.value ?? "");

  // ponytail: a repeating event is skipped, since none of the feeds in research note 21 has one
  // (each occurrence is its own event). Use an iCal library when a feed we want does.
  if (props.has("RRULE") || props.has("RDATE")) return null;
  if (text("STATUS").toUpperCase() === "CANCELLED") return null;

  const uid = text("UID");
  const title = text("SUMMARY");
  const description = text("DESCRIPTION");
  const venue = text("LOCATION").replace(/\s*\n\s*/g, ", ");
  const start = props.get("DTSTART");
  const startsAt = start ? instant(start, feedTimeZone) : null;
  // Luma puts the event's link where the place goes when the address is hidden: that is no place.
  if (!uid || !title || !startsAt || !venue || /^https?:\/\//i.test(venue)) return null;

  const end = props.get("DTEND");
  const endsAt = end ? instant(end, feedTimeZone) : null;
  // The feed's URL, or (Luma) the first link in the description.
  const link = text("URL") || /https:\/\/[^\s<>"]+/.exec(description)?.[0] || "";

  return {
    uid,
    title,
    description,
    venue,
    startsAt,
    endsAt: endsAt && endsAt > startsAt ? endsAt : null,
    url: /^https:\/\//i.test(link) ? link : null,
    tags: list(props.get("CATEGORIES")?.value ?? ""),
  };
}
