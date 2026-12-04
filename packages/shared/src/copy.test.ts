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
  copy.youreIn(plan),
  copy.noWorries(),
  copy.reminder(plan),
  copy.followUp(plan),
  copy.thanksForTelling(),
  copy.stopped(),
  copy.feltUnsafe(),
  copy.personWillReply(),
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

  test("options: numbered from the plans' own facts, and three long ones fit two segments", () => {
    const sat = { ...plan, title: "Board games night", venue: "The Rumpus Room, 123 Main St" };
    expect(copy.options([plan])).toBe("5k + coffee, Thu 6pm, Kits Beach. Want in?");
    expect(copy.options([plan, sat])).toBe(
      "1) 5k + coffee, Thu 6pm, Kits Beach\n2) Board games night, Thu 6pm, The Rumpus Room\nWant one? Send its number.",
    );
    const long = {
      ...plan,
      title: "The Prime Minister versus the Governor General: the King–Byng Affair at 100",
      venue: "Central Library Montalbano Family Theatre Level 8, 350 West Georgia St., Vancouver",
    };
    const three = copy.options([long, long, long]);
    expect(three.length).toBeLessThanOrEqual(306);
    expect(three).toContain(
      "3) The Prime Minister versus the Governo..., Thu 6pm, Central Library Montalbano Fa...",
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
