import { describe, expect, test } from "vitest";
import * as copy from "./copy.ts";
import { nextReportStep, REPORT_KINDS, startReport } from "./reports.ts";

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
