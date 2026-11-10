import { describe, expect, test } from "vitest";
import {
  canSendPass,
  followUpTime,
  MAX_PASSES_PER_WEEK,
  nextTextingTime,
  reminderTime,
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
  } as const;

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
    expect(canSendPass({ ...ok, personStatus: "stopped" })).toEqual({
      ok: false,
      reason: "not_active",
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
