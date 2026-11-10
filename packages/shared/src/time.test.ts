import { describe, expect, test } from "vitest";
import { fromLocal, localDayAt, toLocal } from "./time.ts";

const VAN = "America/Vancouver";

describe("toLocal and fromLocal", () => {
  test("summer: Vancouver is UTC-7", () => {
    const t = fromLocal({ year: 2026, month: 7, day: 2, hour: 18, minute: 0 }, VAN);
    expect(t.toISOString()).toBe("2026-07-03T01:00:00.000Z");
    expect(toLocal(t, VAN)).toEqual({ year: 2026, month: 7, day: 2, hour: 18, minute: 0 });
  });

  // B.C. stopped changing clocks after Mar 8, 2026: Vancouver is UTC-7 all year.
  // This needs tzdata 2026a or later (Node 22 in CI has it; older Node says UTC-8).
  test("winter: Vancouver stays UTC-7", () => {
    const t = fromLocal({ year: 2026, month: 12, day: 3, hour: 18, minute: 30 }, VAN);
    expect(t.toISOString()).toBe("2026-12-04T01:30:00.000Z");
  });

  test("the day clocks fall back (Los Angeles, Nov 1, 2026): 10 am is after the change, UTC-8", () => {
    const LA = "America/Los_Angeles";
    expect(
      fromLocal({ year: 2026, month: 11, day: 1, hour: 10, minute: 0 }, LA).toISOString(),
    ).toBe("2026-11-01T18:00:00.000Z");
    // the day before is still daylight time
    expect(
      fromLocal({ year: 2026, month: 10, day: 31, hour: 10, minute: 0 }, LA).toISOString(),
    ).toBe("2026-10-31T17:00:00.000Z");
  });

  test("the hour repeated in the fall resolves to the first one", () => {
    expect(
      fromLocal(
        { year: 2026, month: 11, day: 1, hour: 1, minute: 30 },
        "America/Los_Angeles",
      ).toISOString(),
    ).toBe("2026-11-01T08:30:00.000Z");
  });

  test("the hour skipped in spring (Mar 8, 2026, 2:30 am) lands one hour later", () => {
    const t = fromLocal({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, VAN);
    expect(toLocal(t, VAN).hour).toBe(3);
  });

  test("other zones: Toronto", () => {
    expect(
      fromLocal(
        { year: 2026, month: 1, day: 15, hour: 9, minute: 0 },
        "America/Toronto",
      ).toISOString(),
    ).toBe("2026-01-15T14:00:00.000Z");
  });
});

describe("localDayAt", () => {
  test("rolls across a month end", () => {
    const oct31 = fromLocal({ year: 2026, month: 10, day: 31, hour: 20, minute: 0 }, VAN);
    expect(toLocal(localDayAt(oct31, VAN, 1, 10), VAN)).toEqual({
      year: 2026,
      month: 11,
      day: 1,
      hour: 10,
      minute: 0,
    });
  });

  test("goes back a day across a year start", () => {
    const jan1 = fromLocal({ year: 2027, month: 1, day: 1, hour: 18, minute: 0 }, VAN);
    expect(toLocal(localDayAt(jan1, VAN, -1, 10), VAN)).toMatchObject({
      year: 2026,
      month: 12,
      day: 31,
    });
  });

  test("a late-evening plan uses its local date, not the UTC date", () => {
    // Thu Nov 12, 11 pm in Vancouver is already Friday in UTC
    const lateThu = fromLocal({ year: 2026, month: 11, day: 12, hour: 23, minute: 0 }, VAN);
    expect(toLocal(localDayAt(lateThu, VAN, -1, 10), VAN)).toMatchObject({
      month: 11,
      day: 11,
      hour: 10,
    });
  });
});
