import { describe, expect, test } from "vitest";
import {
  canIntroduce,
  canSendPass,
  followUpTime,
  hasSensitiveWord,
  MAX_PASSES_PER_WEEK,
  nextTextingTime,
  pairsWith,
  reminderTime,
  standingAskDue,
} from "./rules.ts";
import { fromLocal, toLocal } from "./time.ts";

const VAN = "America/Vancouver";
const at = (month: number, day: number, hour: number, minute = 0) =>
  fromLocal({ year: 2026, month, day, hour, minute }, VAN);

describe("canSendPass", () => {
  const ok = {
    personStatus: "active",
    passesSentInLast7Days: 0,
    hasOpenPassForPlan: false,
    blockedAtPlan: false,
    asked: false,
  } as const;

  test("a plan someone they're blocked from is going to isn't available, asked for or not", () => {
    for (const asked of [false, true]) {
      expect(canSendPass({ ...ok, asked, blockedAtPlan: true })).toEqual({
        ok: false,
        reason: "not_available",
      });
    }
  });

  test("an active member under the limit can get a pass", () => {
    expect(canSendPass(ok)).toEqual({ ok: true });
    expect(canSendPass({ ...ok, passesSentInLast7Days: MAX_PASSES_PER_WEEK - 1 })).toEqual({
      ok: true,
    });
  });

  test("the weekly limit is 2", () => {
    expect(MAX_PASSES_PER_WEEK).toBe(2);
    expect(canSendPass({ ...ok, passesSentInLast7Days: 2 })).toEqual({
      ok: false,
      reason: "weekly_limit",
    });
  });

  test("paused or stopped members get nothing", () => {
    expect(canSendPass({ ...ok, personStatus: "paused" })).toEqual({
      ok: false,
      reason: "not_active",
    });
    // Signed up, number not confirmed yet (design 0004, section 7).
    expect(canSendPass({ ...ok, personStatus: "pending" })).toEqual({
      ok: false,
      reason: "not_active",
    });
    expect(canSendPass({ ...ok, personStatus: "stopped" })).toEqual({
      ok: false,
      reason: "not_active",
    });
  });

  test("a pass they asked for doesn't count against the limit, but the other rules hold", () => {
    expect(canSendPass({ ...ok, asked: true, passesSentInLast7Days: 5 })).toEqual({ ok: true });
    expect(canSendPass({ ...ok, asked: true, personStatus: "stopped" })).toEqual({
      ok: false,
      reason: "not_active",
    });
    expect(canSendPass({ ...ok, asked: true, hasOpenPassForPlan: true })).toEqual({
      ok: false,
      reason: "already_offered",
    });
  });

  test("never the same plan twice", () => {
    expect(canSendPass({ ...ok, hasOpenPassForPlan: true })).toEqual({
      ok: false,
      reason: "already_offered",
    });
  });
});

describe("nextTextingTime", () => {
  test("inside 9 am to 9 pm: right away", () => {
    expect(nextTextingTime(at(11, 10, 14, 5), VAN)).toEqual(at(11, 10, 14, 5));
    expect(nextTextingTime(at(11, 10, 9), VAN)).toEqual(at(11, 10, 9));
  });

  test("early morning waits until 9 am the same day", () => {
    expect(nextTextingTime(at(11, 10, 6, 30), VAN)).toEqual(at(11, 10, 9));
  });

  test("9 pm or later waits until 9 am the next day", () => {
    expect(nextTextingTime(at(11, 10, 21), VAN)).toEqual(at(11, 11, 9));
    expect(nextTextingTime(at(11, 10, 23, 45), VAN)).toEqual(at(11, 11, 9));
  });
});

describe("reminderTime", () => {
  const thu6pm = at(11, 12, 18);

  test("10 am the day before, when they said yes in good time", () => {
    expect(reminderTime(thu6pm, VAN, at(11, 9, 12))).toEqual(at(11, 11, 10));
  });

  test("said yes after 10 am the day before: remind right away", () => {
    expect(reminderTime(thu6pm, VAN, at(11, 11, 15))).toEqual(at(11, 11, 15));
  });

  test("said yes at 11 pm the day before: remind at 9 am", () => {
    expect(reminderTime(thu6pm, VAN, at(11, 11, 23))).toEqual(at(11, 12, 9));
  });

  test("said yes with under 3 hours to go: no reminder", () => {
    expect(reminderTime(thu6pm, VAN, at(11, 12, 16))).toBeNull();
  });
});

describe("followUpTime", () => {
  test("10 am the day after, local", () => {
    expect(followUpTime(at(11, 12, 18), VAN)).toEqual(at(11, 13, 10));
  });

  test("across the fall-back weekend, still 10 am on the clock", () => {
    const sat = at(10, 31, 19);
    expect(toLocal(followUpTime(sat, VAN), VAN)).toMatchObject({
      month: 11,
      day: 1,
      hour: 10,
      minute: 0,
    });
  });
});

describe("hasSensitiveWord", () => {
  test("finds each kind, whatever the case", () => {
    for (const text of [
      "You said you're eight months sober.",
      "You wanted queer-friendly people.",
      "You said your anxiety makes big groups hard.",
      "You mentioned church on Sundays.",
      "You said you're new to Canada on a work visa.",
      "You said money is tight right now.",
      "You use a Wheelchair.",
      "You said you were laid off.",
    ]) {
      expect(hasSensitiveWord(text), text).toBe(true);
    }
  });

  test("leaves ordinary reasons alone, and doesn't match inside words", () => {
    for (const text of [
      "You said easy evening runs.",
      "You said you wanted an easy evening run crew.",
      "You asked for something Thursday after work.",
      "You like bikes and big hills.",
      "A bi-weekly 5k race, budget friendly.",
      "You said you love transit maps.", // "trans" inside "transit"
      "Free, and a short walk from Main St.",
    ]) {
      expect(hasSensitiveWord(text), text).toBe(false);
    }
  });
});

describe("canIntroduce", () => {
  const ok = {
    asker: { status: "active", pairWith: "anyone", gender: null, hasPassForPlan: true },
    other: {
      status: "active",
      pairWith: "anyone",
      gender: null,
      wantsCompany: true,
      hasPassForPlan: true,
      unaskedInLast7Days: 0,
    },
    planIsOpen: true,
    keptApart: false,
    alreadyOffered: false,
  } as const;
  const no = (reason: string) => ({ ok: false, reason });

  test("two active members at a live plan, one of whom asked for company", () => {
    expect(canIntroduce(ok)).toEqual({ ok: true });
  });

  test("a pairing limit holds from either side, and not saying isn't a yes", () => {
    expect(pairsWith("anyone", null)).toBe(true);
    expect(pairsWith("women", "woman")).toBe(true);
    expect(pairsWith("women", "man")).toBe(false);
    expect(pairsWith("women", "nonbinary")).toBe(false);
    expect(pairsWith("women", null)).toBe(false);
    expect(pairsWith("men", "man")).toBe(true);

    const women = { ...ok.asker, pairWith: "women" } as const;
    expect(canIntroduce({ ...ok, asker: women })).toEqual(no("not_available"));
    expect(canIntroduce({ ...ok, asker: women, other: { ...ok.other, gender: "woman" } })).toEqual({
      ok: true,
    });
    // The other's limit, against the asker.
    expect(canIntroduce({ ...ok, other: { ...ok.other, pairWith: "men" } })).toEqual(
      no("not_available"),
    );
  });

  test("whatever is wrong on the other side reads the same: not available", () => {
    for (const other of [
      { ...ok.other, status: "paused" },
      { ...ok.other, status: "stopped" },
      { ...ok.other, status: "pending" },
      { ...ok.other, wantsCompany: false },
      { ...ok.other, hasPassForPlan: false },
    ] as const) {
      expect(canIntroduce({ ...ok, other })).toEqual(no("not_available"));
    }
    expect(canIntroduce({ ...ok, keptApart: true })).toEqual(no("not_available"));
    expect(canIntroduce({ ...ok, planIsOpen: false })).toEqual(no("not_available"));
    // Nor does the asker learn of an earlier quiet no, or of the other's week.
    expect(canIntroduce({ ...ok, alreadyOffered: true })).toEqual(no("not_available"));
    const full = { ...ok.other, unaskedInLast7Days: MAX_PASSES_PER_WEEK };
    expect(canIntroduce({ ...ok, other: full })).toEqual(no("not_available"));
    expect(
      canIntroduce({ ...ok, other: { ...full, unaskedInLast7Days: MAX_PASSES_PER_WEEK - 1 } }),
    ).toEqual({ ok: true });
  });

  test("the asker's own side gets a reason the agent can act on", () => {
    expect(canIntroduce({ ...ok, asker: { ...ok.asker, status: "paused" } })).toEqual(
      no("not_active"),
    );
    expect(canIntroduce({ ...ok, asker: { ...ok.asker, hasPassForPlan: false } })).toEqual(
      no("no_pass"),
    );
  });
});

test("a standing ask texts at most once a week", () => {
  const sent = at(11, 10, 18);
  expect(standingAskDue(null, sent)).toBe(true);
  expect(standingAskDue(sent, at(11, 17, 17, 59))).toBe(false);
  expect(standingAskDue(sent, at(11, 17, 18))).toBe(true);
});
