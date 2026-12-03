import { expect, test } from "vitest";
import { parseBiblioCommons } from "./bibliocommons.ts";
import vpl from "./feeds/vpl.xml?raw";

// Six events from the library's feed as fetched on 2026-12-03 (research note 21), with each
// event's staff contact and image link removed. Tests never fetch.

const item = (...lines: string[]) => `<item>${lines.join("")}</item>`;
const good = [
  "<title><![CDATA[Board games]]></title>",
  "<guid>https://vpl.bibliocommons.com/events/a1</guid>",
  "<link>https://vpl.bibliocommons.com/events/a1</link>",
  "<bc:start_date>2026-12-05T03:00:00Z</bc:start_date>",
  "<bc:location><bc:name>Kitsilano Branch</bc:name></bc:location>",
];

test("the library's page: online-only and full events are skipped, a room joins the venue", () => {
  const { events, skipped } = parseBiblioCommons(vpl);
  expect(skipped).toBe(3); // two online only, one whose registration is full
  expect(events.map((e) => e.title)).toEqual([
    "Teen Drop-In",
    "The Prime Minister versus the Governor General: the King-Byng Affair at 100",
    "Adult Colouring Club",
  ]);
  const [teens, talk, colouring] = events;
  expect(teens?.uid).toBe("https://vpl.bibliocommons.com/events/6a7f95885d8bc300315a6bf3");
  expect(teens?.url).toBe(teens?.uid);
  expect(teens?.startsAt.toISOString()).toBe("2026-12-03T22:30:00.000Z");
  expect(teens?.endsAt?.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  expect(teens?.venue).toBe("Central Library, 350 West Georgia St., Vancouver");
  expect(teens?.tags).toEqual(["Meetups", "Teens", "English"]);
  expect(talk?.venue).toBe(
    "Central Library, Montalbano Family Theatre, Level 8, 350 West Georgia St., Vancouver",
  );
  expect(colouring?.venue).toBe("Renfrew Branch, Meeting Room, 2969 East 22nd Ave., Vancouver");
});

test("the description's HTML becomes plain lines, and no tag survives", () => {
  const teens = parseBiblioCommons(vpl).events[0];
  expect(teens?.description).toMatch(/^Looking for a new place to hang out/);
  expect(teens?.description).toContain("\n- A quiet, laid-back space to read, study, and hangout");
  expect(teens?.description).not.toMatch(/<|&nbsp;/);
});

test.each([
  ["cancelled", [...good, "<bc:is_cancelled>true</bc:is_cancelled>"]],
  ["online only", [...good, "<bc:is_virtual>true</bc:is_virtual>"]],
  ["full", [...good, "<bc:registration_info><bc:is_full>true</bc:is_full></bc:registration_info>"]],
  ["no id", good.filter((l) => !l.startsWith("<guid"))],
  ["no title", good.filter((l) => !l.startsWith("<title"))],
  ["no branch", good.filter((l) => !l.startsWith("<bc:location"))],
  ["a time with no zone", [...good.slice(0, 3), "<bc:start_date>2026-12-05T19:00</bc:start_date>"]],
])("an event that is %s is skipped", (_name, lines) => {
  expect(parseBiblioCommons(`<rss>${item(...lines)}</rss>`)).toEqual({ events: [], skipped: 1 });
});

test("entities outside CDATA are decoded once, a link that isn't https is dropped, ids are once", () => {
  const { events, skipped } = parseBiblioCommons(
    `<rss>${item(
      ...good.filter((l) => !l.startsWith("<title") && !l.startsWith("<link")),
      "<title>Tea &amp;amp; talk &#8217;26</title>",
      "<link>http://vpl.bibliocommons.com/events/a1</link>",
    )}${item(...good)}</rss>`,
  );
  expect(events).toMatchObject([{ title: "Tea &amp; talk ’26", url: null }]);
  expect(skipped).toBe(1);
});

test("a page with no events gives nothing", () => {
  expect(parseBiblioCommons("<rss><channel></channel></rss>")).toEqual({ events: [], skipped: 0 });
});
