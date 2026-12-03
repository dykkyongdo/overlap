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

test("the library's page: online-only, full and children's events are skipped", () => {
  const { events, skipped } = parseBiblioCommons(vpl);
  // Two online only, one full, and the teen drop-in (tagged Teens, not Adults).
  expect(skipped).toBe(4);
  expect(events.map((e) => e.title)).toEqual([
    "The Prime Minister versus the Governor General: the King-Byng Affair at 100",
    "Adult Colouring Club",
  ]);
  const [talk, colouring] = events;
  expect(talk?.uid).toBe("https://vpl.bibliocommons.com/events/6a91d18b69166f088b959c06");
  expect(talk?.url).toBe(talk?.uid);
  expect(talk?.startsAt.toISOString()).toBe("2026-12-04T01:00:00.000Z");
  expect(talk?.endsAt?.toISOString()).toBe("2026-12-04T02:30:00.000Z");
  // A room joins the venue.
  expect(talk?.venue).toBe(
    "Central Library, Montalbano Family Theatre, Level 8, 350 West Georgia St., Vancouver",
  );
  expect(colouring?.venue).toBe("Renfrew Branch, Meeting Room, 2969 East 22nd Ave., Vancouver");
  expect(colouring?.tags).toEqual([
    "Activities & Games",
    "Meetups",
    "Adults",
    "Seniors",
    "English",
  ]);
  expect(colouring?.description).toMatch(/^Relax and enjoy the many benefits of colouring/);
  expect(colouring?.description).not.toMatch(/<|&nbsp;/);
});

test("the description's HTML becomes plain lines, and no tag survives", () => {
  const html =
    "<p>Bring a game&nbsp;</p>\n<ul>\n <li>Snacks,      tea</li><li><strong>All</strong> welcome</li></ul><p>Drop in.<br>Free.</p>";
  const { events } = parseBiblioCommons(
    `<rss>${item(...good, `<description><![CDATA[${html}]]></description>`)}</rss>`,
  );
  expect(events[0]?.description).toBe(
    "Bring a game\n\n- Snacks, tea\n- All welcome\nDrop in.\nFree.",
  );
});

const tagged = (...tags: string[]) =>
  parseBiblioCommons(
    `<rss>${item(...good, ...tags.map((t) => `<category><![CDATA[${t}]]></category>`))}</rss>`,
  ).events.length;

test("an event only for children or teens is skipped; one also for grown-ups is kept", () => {
  expect(tagged("Storytimes", "Babies", "Toddlers")).toBe(0);
  expect(tagged("Meetups", "Teens")).toBe(0);
  expect(tagged("Tweens")).toBe(0);
  expect(tagged("Storytimes", "Toddlers", "Adults")).toBe(1);
  expect(tagged("Film Screenings", "All Ages", "Teens")).toBe(1);
  expect(tagged("Meetups")).toBe(1); // no age given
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
