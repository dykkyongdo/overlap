import { describe, expect, test } from "vitest";
import { fromLocal, localDayAt, nextWeekly, sameDay, toLocal } from "./time.ts";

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

describe("nextWeekly", () => {
  const TO = "America/Toronto";
  const THU = 4;

  test("across spring forward (Toronto, Mar 14, 2027): 6:30 pm stays 6:30 pm, now UTC-4", () => {
    const now = new Date("2027-03-12T17:00:00Z"); // Friday noon, UTC-5
    expect(nextWeekly(now, TO, THU, 18, 30).toISOString()).toBe("2027-03-18T22:30:00.000Z");
  });

  test("across fall back (Toronto, Nov 1, 2026): 6:30 pm stays 6:30 pm, now UTC-5", () => {
    const now = new Date("2026-10-30T16:00:00Z"); // Friday noon, UTC-4
    expect(nextWeekly(now, TO, THU, 18, 30).toISOString()).toBe("2026-11-05T23:30:00.000Z");
  });

  test("on the day: today's session before it starts, next week's from its start", () => {
    const start = "2026-12-11T01:30:00.000Z"; // Thursday Dec 10, 6:30 pm in Vancouver
    expect(nextWeekly(new Date("2026-12-11T00:00:00Z"), VAN, THU, 18, 30).toISOString()).toBe(
      start,
    );
    expect(nextWeekly(new Date(start), VAN, THU, 18, 30).toISOString()).toBe(
      "2026-12-18T01:30:00.000Z",
    );
  });

  test("Sunday is 0, and a late start is on the local day, not the UTC one", () => {
    const now = new Date("2026-12-11T20:00:00Z"); // Friday
    expect(nextWeekly(now, VAN, 0, 23, 0).toISOString()).toBe("2026-12-14T06:00:00.000Z");
  });
});

test("sameDay: the local day, not the UTC one", () => {
  const at = (day: number, hour: number) =>
    fromLocal({ year: 2026, month: 7, day, hour, minute: 0 }, VAN);
  // In UTC, 6 pm on the 2nd is already the 3rd: both answers would flip.
  expect(sameDay(at(2, 9), at(2, 18), VAN)).toBe(true);
  expect(sameDay(at(2, 18), at(3, 10), VAN)).toBe(false);
});
