import { describe, expect, test } from "vitest";
import * as copy from "./copy.ts";
import { fromLocal } from "./time.ts";
import type { Plan } from "./types.ts";

const plan: Plan = {
  id: "p1",
  title: "5k + coffee",
  description: "",
  tags: ["running"],
  city: "Vancouver",
  timezone: "America/Vancouver",
  venue: "Kits Beach",
  meetPoint: "the Kits pool steps",
  startsAt: fromLocal({ year: 2026, month: 11, day: 12, hour: 18, minute: 0 }, "America/Vancouver"),
  endsAt: null,
  capacity: 12,
  status: "live",
};

const allTexts = [
  copy.onIt(),
  copy.nothingYet("Thursday"),
  copy.requestExpired("Thursday"),
  copy.passOffer(plan, "You said you wanted an easy evening run crew."),
  // A pass found for a long request still fits one text.
  copy.passOffer(
    plan,
    copy.reasonFromRequest("anyone up for a run thursday evening? something easy, not too fast"),
  ),
  copy.passOffer(plan, copy.reasonKeptLooking()),
  copy.passOffer(
    plan,
    copy.reasonFromAbout(
      "I'm new to Vancouver and into easy runs, board games and trying new coffee places on weekends",
    ),
  ),
  copy.passOffer(plan, copy.reasonCameLastTime()),
  copy.passOffer(plan, copy.reasonMightSuit()),
  copy.youreIn(plan),
  copy.youreIn(plan, "https://overlap-web.example.workers.dev/p/Ab-_0123456789xyzXYZab"),
  copy.noWorries(),
  copy.itsFull(),
  copy.reminder(plan),
  copy.followUp(plan),
  copy.thanksForTelling(),
  copy.stopped(),
  copy.feltUnsafe(),
  copy.personWillReply(),
  copy.greeterAsk(plan),
  copy.greeterNames("Sam", ["Ana", "Bo", "Cy", "Di"]),
  copy.greeterNames("Sam", []),
  copy.stillIn(plan, true),
  copy.callOff(plan, true),
  copy.callOff(plan, false, { ...plan, title: "Board games night", venue: "The Rumpus Room" }),
  copy.headcount(plan, 4, ["Ana", "Bo", "Cy"]),
  copy.greeterNo(),
  copy.greeterTaken(),
  copy.stillInYes(),
  copy.stillInNo(),
  copy.planReadBack({ ...plan, title: "Sunday hike", capacity: null }),
];

describe("the words", () => {
  test("the pass reads like a friend, matching design 0001", () => {
    expect(copy.passOffer(plan, "You said you wanted an easy evening run crew.")).toBe(
      "Thu 6pm, 5k + coffee at Kits Beach. You said you wanted an easy evening run crew. Want in?\noverlap. STOP to stop texts",
    );
    expect(copy.followUp(plan)).toBe(
      "How was yesterday's 5k + coffee? Want to see any of them again?",
    );
    expect(copy.reminder(plan)).toBe(
      "Still on for tomorrow? 6pm, 5k + coffee, meet at the Kits pool steps.",
    );
  });

  test("a next session's pass: last time's people are invited, no name or count, two segments", () => {
    const text = copy.passOffer(plan, copy.reasonFromAbout("easy evening runs"), true);
    expect(text).toBe(
      'Thu 6pm, 5k + coffee at Kits Beach. You said: "easy evening runs" People from last time are invited. Want in?\noverlap. STOP to stop texts',
    );
    const long = copy.passOffer(
      { ...plan, title: "Thursday run + coffee", venue: "Kitsilano Beach Park, 1499 Arbutus St" },
      copy.reasonFromAbout("into easy runs, board games and trying new coffee places on weekends"),
      true,
    );
    expect(long).toBe(copy.smsSafe(long));
    expect(long.length).toBeLessThanOrEqual(306);
  });

  test("a member's plan read back: every fact, with the date, in two segments at most", () => {
    expect(copy.planReadBack({ ...plan, title: "Sunday hike", capacity: 8 })).toBe(
      "So that's Sunday hike, Thu Nov 12 6pm at Kits Beach. Meet at the Kits pool steps. Up to 8 people, you included. Did I get that right?",
    );
    expect(copy.planReadBack({ ...plan, capacity: null })).not.toContain("Up to");
    // 60 characters is propose_plan's cap on each field (the agent's tools.ts).
    const x = "x".repeat(60);
    const long = copy.planReadBack({ ...plan, title: x, venue: x, meetPoint: x, capacity: 20 });
    expect(long.length).toBeLessThanOrEqual(306);
  });

  test("the greeter: asked by the plan's title, then given first names only", () => {
    expect(copy.greeterAsk(plan)).toBe(
      "Would you get to 5k + coffee 10 minutes early tomorrow and say hi as people arrive? I'll tell you who's coming.",
    );
    expect(copy.greeterNames("Sam", ["Ana", "Bo"])).toBe("Thanks, Sam. Coming so far: Ana, Bo.");
  });

  test("still in, the call, and the greeter's headcount", () => {
    expect(copy.stillIn(plan, true)).toBe("Still in for 5k + coffee today at 6pm?");
    expect(copy.callOff(plan, false)).toBe(
      "Sorry, tomorrow's 5k + coffee is off: too few could make it. Text me what you feel like doing and I'll look.",
    );
    expect(copy.headcount(plan, 4, ["Ana", "Bo", "Cy"])).toBe(
      "4 still in: Ana, Bo, Cy. Meet at the Kits pool steps.",
    );
  });

  test("options: numbered from the plans' own facts, and three long ones fit two segments", () => {
    const week = 7 * 86_400_000;
    const next = { ...plan, startsAt: new Date(plan.startsAt.getTime() + week) };
    const games = { ...next, title: "Board games night", venue: "The Rumpus Room, 123 Main St" };
    expect(copy.options([plan])).toBe("5k + coffee, Thu Nov 12 6pm, Kits Beach. Want in?");
    // Two Thursdays a week apart read apart; an empty venue leaves no stray comma.
    expect(copy.options([plan, games, { ...next, venue: "" }])).toBe(
      "1) 5k + coffee, Thu Nov 12 6pm, Kits Beach\n2) Board games night, Thu Nov 19 6pm, The Rumpus Room\n3) 5k + coffee, Thu Nov 19 6pm\nWant one? Send its number.",
    );
    const long = {
      ...plan,
      title: "The Prime Minister versus the Governor General: the King–Byng Affair at 100",
      startsAt: fromLocal({ year: 2026, month: 11, day: 18, hour: 10, minute: 30 }, plan.timezone),
      venue: "Central Library Montalbano Family Theatre Level 8, 350 West Georgia St., Vancouver",
    };
    const three = copy.options([long, long, long]);
    expect(three.length).toBeLessThanOrEqual(306);
    expect(three).toContain(
      "3) The Prime Minister versus the Gov..., Wed Nov 18 10:30am, Central Library Montalbano...",
    );
    expect(three).not.toMatch(/\breply\b/i);
  });

  test("times with minutes", () => {
    const t = fromLocal(
      { year: 2026, month: 11, day: 14, hour: 10, minute: 30 },
      "America/Vancouver",
    );
    expect(copy.when(t, "America/Vancouver")).toBe("Sat 10:30am");
  });

  test("only the pass carries the sign-off", () => {
    for (const text of allTexts) {
      expect(text.endsWith(`\n${copy.SIGN_OFF}`)).toBe(text.startsWith("Thu 6pm, 5k"));
    }
  });

  test("no reply codes or marketing phrasing in any text", () => {
    for (const text of allTexts) {
      expect(text).not.toMatch(/\breply\b/i);
      expect(text).not.toMatch(/\b(IN|PASS|YES|NO)\b/);
      expect(text).not.toMatch(/\b[1-3]\b.*\bfor\b/);
    }
  });

  test("every text uses plain characters and fits one segment", () => {
    for (const text of allTexts) {
      expect(text).toBe(copy.smsSafe(text));
      expect(text.length).toBeLessThanOrEqual(160);
    }
  });

  test("an introduction's texts: no name until both said yes, one segment each", () => {
    const asked = copy.introOffer(plan, true);
    const unasked = copy.introOffer(plan, false);
    expect(asked).toBe(
      "Someone else is going to Kits Beach Thu 6pm too. Want to walk in together? If you both say yes, I'll share first names.",
    );
    // Only the member who didn't ask gets it as a pass does, with how to stop (decision 0023).
    expect(unasked).toBe(`${asked}\n${copy.SIGN_OFF}`);
    expect(copy.introduced(plan, "Priya")).toBe(
      "You're walking in with Priya. Meet at the Kits pool steps, Thu 6pm.",
    );
    for (const text of [asked, unasked, copy.introOff(plan), copy.introDeclined()]) {
      expect(text).not.toContain(plan.title); // the title can be sensitive (decision 0030)
      expect(text).toBe(copy.smsSafe(text));
      expect(text.length).toBeLessThanOrEqual(160);
    }
  });

  // Two people overlap introduced them to, as the "who" question lists them.
  const introducedTo = ["Sam", "Alexandra"].map((firstName) => ({
    firstName,
    venue: "Kits Beach",
    startsAt: new Date("2026-11-20T02:00:00Z"),
    timezone: "America/Vancouver",
  }));

  // Kept out of allTexts on purpose: the category question is the one text with numbers in it.
  test("the report texts use plain characters and fit one segment", () => {
    for (const text of [
      copy.reportCategory(),
      copy.reportWho(),
      copy.blockWho(),
      copy.reportWho(introducedTo),
      copy.blockWho(introducedTo),
      copy.introYes(),
      copy.reportThanks(),
      copy.ownerAlertUnsafe(),
    ]) {
      expect(text).toBe(copy.smsSafe(text));
      expect(text.length).toBeLessThanOrEqual(160);
    }
  });

  test("smsSafe swaps curly quotes, dashes and ellipses, and drops emoji", () => {
    expect(copy.smsSafe("It’s “great” — see you… \u{1F3C3}")).toBe('It\'s "great" - see you...');
  });
});

test("an imported plan has no meeting point, so the texts give its venue", () => {
  const imported = { ...plan, meetPoint: "" };
  for (const text of [
    copy.youreIn(imported),
    copy.introduced(imported, "Sam"),
    copy.reminder(imported),
  ]) {
    expect(text).toContain("Kits Beach");
    expect(text).not.toMatch(/at [.,]/);
  }
  expect(copy.youreIn(plan)).toContain("the Kits pool steps");
});
