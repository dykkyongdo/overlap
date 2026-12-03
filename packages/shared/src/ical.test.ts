import { expect, test } from "vitest";
import luma from "./feeds/luma-vancouver.ics?raw";
import roundhouse from "./feeds/roundhouse.ics?raw";
import { parseIcal } from "./ical.ts";
import { fromLocal } from "./time.ts";

// The samples are the first events of each real feed as fetched on 2026-12-03 (research note
// 21), with organisers' names and image links removed. Tests never fetch.
const TZ = "America/Vancouver";

const feed = (...events: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
const event = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const good = ["UID:a1", "SUMMARY:Board games", "DTSTART:20261205T030000Z", "LOCATION:The Cafe"];
const without = (name: string) => good.filter((l) => !l.startsWith(name));

test("Luma: times are UTC, the link is in the description, a hidden address is skipped", () => {
  const { events, skipped } = parseIcal(luma, TZ);
  expect(skipped).toBe(1); // its LOCATION is the event's own link
  expect(events.map((e) => e.title)).toEqual([
    "Agent Building Competition",
    "Free Public Cupping",
    "Simulations for Moving the Hearts of the People",
  ]);
  const first = events[0];
  expect(first?.uid).toBe("evt-7DHVRudtkRZdLKF@events.lu.ma");
  expect(first?.startsAt.toISOString()).toBe("2026-12-05T16:00:00.000Z");
  expect(first?.venue).toBe("322 Water St, Vancouver, BC V6B 1B6, Canada");
  expect(first?.url).toMatch(/^https:\/\/luma\.com\/[a-z0-9-]+$/);
  // A long LOCATION folded over two lines comes back whole.
  expect(events[2]?.venue).toBe(
    "Z-Space, 505 Hamilton St Unit 301 - 302 - 303, Vancouver, BC V6B 2R1, Canada",
  );
});

test("a WordPress calendar: local times with a zone, escaped commas, categories", () => {
  const { events, skipped } = parseIcal(roundhouse, "UTC"); // the property's zone wins
  expect(skipped).toBe(0);
  expect(events).toHaveLength(4); // the time zone block's own DTSTART lines are not events
  const phenomena = events[1];
  expect(phenomena?.title).toBe("Phenomena");
  // 7:30 pm in Vancouver, by the runtime's zone data and not the feed's own VTIMEZONE block
  // (which still lists a clock change British Columbia has dropped).
  expect(phenomena?.startsAt).toEqual(
    fromLocal({ year: 2026, month: 12, day: 3, hour: 19, minute: 30 }, TZ),
  );
  expect(phenomena?.startsAt.toISOString()).not.toBe("2026-12-03T19:30:00.000Z");
  expect(phenomena?.venue).toBe(
    "Roundhouse Arts & Recreation Centre, 181 Roundhouse Mews, Vancouver, British Columbia, V6Z 2W3, Canada",
  );
  expect(phenomena?.url).toBe("https://www.roundhouse.ca/event/phenomena/2026-12-03/");
  expect(events[2]?.tags).toEqual(["Family-friendly", "Holiday Season", "Special Event"]);
});

test.each([
  ["no id", without("UID")],
  ["no title", without("SUMMARY")],
  ["no start", without("DTSTART")],
  ["no place", without("LOCATION")],
  ["an all-day date", [...without("DTSTART"), "DTSTART;VALUE=DATE:20261205"]],
  ["a time that isn't one", [...without("DTSTART"), "DTSTART:tomorrow"]],
  [
    "a zone that doesn't exist",
    [...without("DTSTART"), "DTSTART;TZID=Mars/Olympus:20261205T190000"],
  ],
  ["a date that doesn't exist", [...without("DTSTART"), "DTSTART:20261305T250000Z"]],
  ["cancelled", [...good, "STATUS:CANCELLED"]],
  ["one changed occurrence of a series", [...good, "RECURRENCE-ID:20261205T030000Z"]],
  ["repeating", [...good, "RRULE:FREQ=WEEKLY"]],
])("an event with %s is skipped, not guessed", (_name, lines) => {
  expect(parseIcal(feed(event(...lines)), TZ)).toEqual({ events: [], skipped: 1 });
});

test("a time with no zone is read in the feed's zone, across the clock change", () => {
  // Toronto, whose winter and summer offsets every version of the zone data agrees on.
  const at = (dtstart: string) =>
    parseIcal(
      feed(event(...without("DTSTART"), dtstart)),
      "America/Toronto",
    ).events[0]?.startsAt.toISOString();
  expect(at("DTSTART:20261205T190000")).toBe("2026-12-06T00:00:00.000Z"); // EST, UTC-5
  expect(at("DTSTART:20260705T190000")).toBe("2026-07-05T23:00:00.000Z"); // EDT, UTC-4
});

test("an end that isn't after the start is dropped, and an alarm's lines aren't the event's", () => {
  const { events } = parseIcal(
    feed(
      event(
        ...good,
        "DTEND:20261205T030000Z",
        "BEGIN:VALARM",
        "DESCRIPTION:Reminder",
        "END:VALARM",
        "DESCRIPTION:Bring a game\\; snacks\\, too.\\nAll welcome",
        "URL:javascript:alert(1)",
      ),
    ),
    TZ,
  );
  expect(events[0]).toMatchObject({
    endsAt: null,
    description: "Bring a game; snacks, too.\nAll welcome",
    url: null, // only an https link is kept
  });
});

test("text that isn't a calendar gives nothing", () => {
  expect(parseIcal("<html>Not found</html>", TZ)).toEqual({ events: [], skipped: 0 });
  expect(parseIcal("", TZ)).toEqual({ events: [], skipped: 0 });
});

test("quoted parameters: a quoted zone is read, and a colon inside quotes isn't the value's start", () => {
  const { events } = parseIcal(
    feed(
      event(
        ...without("DTSTART"),
        'DTSTART;TZID="America/Toronto":20261205T190000',
        'DESCRIPTION;ALTREP="http://example.com/a":Real text (see https://example.com/x).',
      ),
    ),
    "UTC",
  );
  expect(events[0]?.startsAt.toISOString()).toBe("2026-12-06T00:00:00.000Z");
  expect(events[0]?.description).toBe("Real text (see https://example.com/x).");
  expect(events[0]?.url).toBe("https://example.com/x");
});

test("a second event with the same id is dropped and counted", () => {
  const other = good.map((l) => (l.startsWith("SUMMARY") ? "SUMMARY:Moved" : l));
  const { events, skipped } = parseIcal(feed(event(...good), event(...other)), TZ);
  expect(events.map((e) => e.title)).toEqual(["Board games"]);
  expect(skipped).toBe(1);
});

test("an alarm or an event that is never closed loses nothing silently", () => {
  // The alarm has no END: the event still ends, and keeps what came before the alarm.
  const openAlarm = parseIcal(feed(event(...good, "BEGIN:VALARM", "TRIGGER:-PT1H")), TZ);
  expect(openAlarm).toMatchObject({ events: [{ uid: "a1" }], skipped: 0 });

  // An event with no END, then a good one; and the text ending inside an event.
  const b = good.map((l) => (l === "UID:a1" ? "UID:b2" : l));
  const open = ["BEGIN:VEVENT", ...good].join("\r\n");
  expect(parseIcal(feed(open, event(...b)), TZ)).toMatchObject({
    events: [{ uid: "b2" }],
    skipped: 1,
  });
  expect(parseIcal(`BEGIN:VCALENDAR\r\n${open}`, TZ)).toEqual({ events: [], skipped: 1 });
});
