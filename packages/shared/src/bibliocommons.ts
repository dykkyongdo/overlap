// A BiblioCommons events RSS page (the Vancouver Public Library's, research note 21) to the
// events overlap can import (design 0005, section 5). Pure, like ical.ts: no fetch, no clock.
// The feed is text from outside: it is only turned into strings and dates, never run.
//
// ponytail: regular expressions over one known feed, not an XML parser. The feed is flat and
// generated; switch to a parser if a second RSS publisher is added.

import type { IcalEvent, ParsedFeed } from "./ical.ts";

/** A feed the library's BiblioCommons serves; any other address is read as iCal. */
export const isBiblioCommons = (url: string) =>
  URL.canParse(url) && new URL(url).hostname === "gateway.bibliocommons.com";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** `&amp;`, `&#8217;` and `&#x2019;` to their characters; an unknown name is left as it is. */
const decode = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code =
      name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** The text inside the first `<tag>`: a CDATA section as it is, anything else decoded. */
function field(xml: string, tag: string): string {
  // The tag may carry attributes (`<guid isPermaLink="true">`).
  const inner = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? "";
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(inner);
  return (cdata ? (cdata[1] ?? "") : decode(inner)).trim();
}

/** The description's HTML as plain lines: paragraphs and list items kept, every tag dropped. */
const plainText = (html: string) =>
  decode(
    html
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<br\s*\/?>|<\/(p|ul|ol|h\d|div)>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const instant = (text: string) => {
  // Always UTC with a Z in this feed; anything else is no time.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/.test(text)) return null;
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? null : at;
};

// overlap is for adults. The library's own age categories, as seen on 2026-12-03 (research
// note 21): an event for young people only is skipped; one also for grown-ups is kept.
const YOUNG = new Set([
  "Babies",
  "Toddlers",
  "Preschool Age Children",
  "School Age Children",
  "Tweens",
  "Teens",
]);
const GROWN_UP = new Set(["Adults", "Seniors", "All Ages"]);

/**
 * The importable events on one page. An event needs an id, a title, a start time and a branch;
 * one without all four is skipped, and so is one that is cancelled, online only, full, or only
 * for children and teens.
 */
export function parseBiblioCommons(text: string): ParsedFeed {
  const events: IcalEvent[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const [, item = ""] of text.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const event = toEvent(item);
    if (event && !seen.has(event.uid)) {
      seen.add(event.uid);
      events.push(event);
    } else skipped++;
  }
  return { events, skipped };
}

function toEvent(item: string): IcalEvent | null {
  if (field(item, "bc:is_cancelled") === "true" || field(item, "bc:is_virtual") === "true") {
    return null;
  }
  if (field(item, "bc:is_full") === "true") return null; // nobody else can join

  const location = field(item, "bc:location");
  const branch = field(location, "bc:name");
  const street = [field(location, "bc:number"), field(location, "bc:street")].join(" ").trim();
  // "Central Library, Alice MacKay Room, Lower Level, 350 West Georgia St., Vancouver"
  const venue = [branch, field(location, "bc:location_details"), street, field(location, "bc:city")]
    .filter(Boolean)
    .join(", ");

  const uid = field(item, "guid");
  const title = field(item, "title");
  const startsAt = instant(field(item, "bc:start_date"));
  if (!uid || !title || !startsAt || !branch) return null;

  const tags = [...item.matchAll(/<category>([\s\S]*?)<\/category>/g)]
    .map(([whole]) => field(whole, "category"))
    .filter(Boolean);
  if (tags.some((t) => YOUNG.has(t)) && !tags.some((t) => GROWN_UP.has(t))) return null;

  const endsAt = instant(field(item, "bc:end_date"));
  const link = field(item, "link");
  return {
    uid,
    title,
    description: plainText(field(item, "description")),
    venue,
    startsAt,
    endsAt: endsAt && endsAt > startsAt ? endsAt : null,
    url: /^https:\/\//i.test(link) ? link : null,
    tags,
  };
}
