import { describe, expect, test } from "vitest";
import * as copy from "./copy.ts";
import { nextReportStep, REPORT_KINDS, reportReplies, startReport } from "./reports.ts";

describe("startReport", () => {
  test("REPORT asks what happened and waits as 'other'", () => {
    expect(startReport("report")).toEqual({
      kind: "other",
      step: "category",
      details: false,
      unsafe: false,
      replies: [copy.reportCategory()],
    });
  });

  test("BLOCK skips the category and asks who", () => {
    expect(startReport("block")).toMatchObject({
      kind: "block",
      step: "who",
      replies: [copy.blockWho()],
    });
  });
});

describe("nextReportStep", () => {
  const asked = { kind: "other", step: "category" } as const;

  test.each([
    ["1", "uncomfortable"],
    ["2", "harassment"],
    ["3", "no_show"],
    ["5", "other"],
    [" 2. ", "harassment"],
    ["#3", "no_show"],
    ["1)", "uncomfortable"],
  ] as const)("%j picks %s and asks who", (text, kind) => {
    expect(nextReportStep(asked, text)).toEqual({
      kind,
      step: "who",
      details: false,
      unsafe: false,
      replies: [copy.reportWho()],
    });
  });

  test("4 is felt unsafe: the emergency words first, then who", () => {
    expect(nextReportStep(asked, "4")).toEqual({
      kind: "felt_unsafe",
      step: "who",
      details: false,
      unsafe: true,
      replies: [copy.feltUnsafe(), copy.reportWho()],
    });
  });

  test("every number in the question maps to a category the table allows", () => {
    for (const n of ["1", "2", "3", "4", "5"]) {
      expect(REPORT_KINDS).toContain(nextReportStep(asked, n).kind);
      expect(copy.reportCategory()).toContain(`${n} `);
    }
  });

  test.each(["6", "0", "12", "2 and 3", "he kept texting me after the run", "yes", ""])(
    "%j isn't a number on the list: filed as other in their own words, and it ends",
    (text) => {
      expect(nextReportStep(asked, text)).toEqual({
        kind: "other",
        step: null,
        details: true,
        unsafe: false,
        replies: [copy.reportThanks()],
      });
    },
  );

  test.each(["uncomfortable", "harassment", "felt_unsafe", "block"] as const)(
    "the answer to who closes a %s report and keeps its category",
    (kind) => {
      // Even "2": at this step a number is part of their answer, not a category.
      expect(nextReportStep({ kind, step: "who" }, "2")).toEqual({
        kind,
        step: null,
        details: true,
        unsafe: false,
        replies: [copy.reportThanks()],
      });
    },
  );
});

describe("someone overlap introduced them to", () => {
  const at = {
    venue: "Kits Beach",
    startsAt: new Date("2026-11-20T02:00:00Z"),
    timezone: "America/Vancouver",
  };
  const sam = { personId: "sam", planId: "run", firstName: "Sam", ...at };
  const bo = { personId: "bo", planId: "hike", firstName: "Bo", ...at };

  test("the who question lists them by first name, for BLOCK and after a category", () => {
    expect(reportReplies("block", "who", [sam, bo])).toEqual([copy.blockWho([sam, bo])]);
    expect(copy.blockWho([sam, bo])).toContain(
      `1 Sam (Kits Beach, ${copy.when(at.startsAt, at.timezone)}), 2 Bo`,
    );
    const asked = nextReportStep({ kind: "other", step: "category" }, "2", [sam]);
    expect(asked.replies).toEqual([copy.reportWho([sam])]);
    expect(asked.about).toBeUndefined();
  });

  test("a number from the list names the person; it isn't their description", () => {
    expect(nextReportStep({ kind: "block", step: "who" }, " 2. ", [sam, bo])).toEqual({
      kind: "block",
      step: null,
      details: false,
      unsafe: false,
      replies: [copy.reportThanks()],
      about: { personId: "bo", planId: "hike" },
    });
  });

  test.each(["3", "0", "someone else, the tall guy at the run", "1 and 2"])(
    "%j isn't on the list: their own words, for a person to read",
    (text) => {
      const next = nextReportStep({ kind: "harassment", step: "who" }, text, [sam, bo]);
      expect(next).toMatchObject({ step: null, details: true });
      expect(next.about).toBeUndefined();
    },
  );
});
