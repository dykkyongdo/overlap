import { describe, expect, test } from "vitest";
import {
  canIntroduce,
  canSendPass,
  followUpTime,
  hasSensitiveWord,
  MAX_PASSES_PER_WEEK,
  nextGreeter,
  nextTextingTime,
  pairsWith,
  reminderTime,
  sessionTimes,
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

describe("sessionTimes", () => {
  const local = (d: Date, zone = VAN) => {
    const l = toLocal(d, zone);
    return `${l.month}-${l.day} ${l.hour}:${String(l.minute).padStart(2, "0")}`;
  };
  const times = (start: Date, zone = VAN) =>
    Object.fromEntries(
      Object.entries(sessionTimes(start, zone)).map(([k, v]) => [k, local(v, zone)]),
    );

  test("an evening session: the greeter the day before, still in at 9 am and the call at noon on the day", () => {
    expect(times(at(12, 17, 18, 30))).toEqual({
      greeterFrom: "12-16 10:00",
      greeterUntil: "12-16 18:00",
      stillInAt: "12-17 9:00",
      callAt: "12-17 12:00",
    });
    expect(times(at(12, 17, 15))).toMatchObject({ stillInAt: "12-17 9:00", callAt: "12-17 12:00" });
  });

  test("a session starting before 3 pm has still in and the call the day before", () => {
    for (const hour of [14, 10, 7]) {
      expect(times(at(12, 17, hour))).toEqual({
        greeterFrom: "12-16 10:00",
        greeterUntil: "12-16 18:00",
        stillInAt: "12-16 18:00",
        callAt: "12-16 20:30",
      });
    }
  });

  test("the line is 3 pm: 2:59 pm is the day before, 3:01 pm is on the day", () => {
    expect(times(at(12, 17, 14, 59))).toMatchObject({
      stillInAt: "12-16 18:00",
      callAt: "12-16 20:30",
    });
    expect(times(at(12, 17, 15, 1))).toMatchObject({
      stillInAt: "12-17 9:00",
      callAt: "12-17 12:00",
    });
  });

  test("an early start the day after a clock change keeps its local hours (Toronto)", () => {
    const TO = "America/Toronto";
    // Clocks spring forward Mar 14, 2027 and fall back Nov 1, 2026: the day before each start.
    const spring = sessionTimes(
      fromLocal({ year: 2027, month: 3, day: 15, hour: 10, minute: 0 }, TO),
      TO,
    );
    expect(spring.stillInAt.toISOString()).toBe("2027-03-14T22:00:00.000Z"); // 6 pm, UTC-4
    expect(spring.greeterFrom.toISOString()).toBe("2027-03-14T14:00:00.000Z"); // 10 am, UTC-4
    const fall = sessionTimes(
      fromLocal({ year: 2026, month: 11, day: 2, hour: 10, minute: 0 }, TO),
      TO,
    );
    expect(fall.stillInAt.toISOString()).toBe("2026-11-01T23:00:00.000Z"); // 6 pm, UTC-5
    expect(fall.callAt.toISOString()).toBe("2026-11-02T01:30:00.000Z"); // 8:30 pm, UTC-5
  });

  test("no greeter ask can start with an early start's still in: the greeter's hours end as it begins", () => {
    const t = sessionTimes(at(12, 17, 10), VAN);
    expect(t.greeterUntil.getTime()).toBe(t.stillInAt.getTime());
  });

  test("whatever the start, each ask is inside texting hours, with 2.5 hours or more to answer", () => {
    for (let hour = 0; hour < 24; hour++) {
      const start = at(12, 17, hour, 30);
      const t = sessionTimes(start, VAN);
      for (const ask of [t.greeterFrom, t.stillInAt, t.callAt]) {
        const h = toLocal(ask, VAN).hour;
        expect(h >= 9 && h < 21, `${hour}:30`).toBe(true);
      }
      expect(t.callAt.getTime() - t.stillInAt.getTime()).toBeGreaterThanOrEqual(2.5 * 3_600_000);
      expect(t.callAt.getTime()).toBeLessThan(start.getTime());
    }
  });

  test("across a clock change the local hours hold (Toronto, Mar 14, 2027)", () => {
    const TO = "America/Toronto";
    const start = fromLocal({ year: 2027, month: 3, day: 14, hour: 18, minute: 30 }, TO);
    expect(times(start, TO)).toEqual({
      greeterFrom: "3-13 10:00",
      greeterUntil: "3-13 18:00",
      stillInAt: "3-14 9:00",
      callAt: "3-14 12:00",
    });
  });
});

describe("nextGreeter", () => {
  const yes = (
    passId: string,
    day: number,
    more: Partial<Parameters<typeof nextGreeter>[0][0]> = {},
  ) => ({
    passId,
    host: false,
    greetedBefore: false,
    acceptedAt: at(12, day, 12),
    asked: false,
    ...more,
  });

  test("the host, then whoever greeted this series before, then the earliest yes", () => {
    const people = [
      yes("a", 10),
      yes("b", 12, { greetedBefore: true }),
      yes("c", 14, { host: true }),
    ];
    expect(nextGreeter(people)).toBe("c");
    people[2] = { ...yes("c", 14, { host: true }), asked: true };
    expect(nextGreeter(people)).toBe("b");
    people[1] = { ...yes("b", 12, { greetedBefore: true }), asked: true };
    expect(nextGreeter(people)).toBe("a");
  });

  test("the same yes time goes by id, and nobody left to ask is null", () => {
    expect(nextGreeter([yes("b", 10), yes("a", 10)])).toBe("a");
    expect(nextGreeter([yes("a", 10, { asked: true })])).toBeNull();
    expect(nextGreeter([])).toBeNull();
  });
});
