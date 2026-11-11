import { expect, test } from "vitest";
import { passWorkflowId, requestWorkflowId, SIGNALS } from "./workflows.ts";

// A wire contract with running workflows: renaming one orphans them.
test("signal names and workflow ids stay fixed", () => {
  expect(SIGNALS).toEqual({
    approve: "approve",
    reject: "reject",
    answer: "answer",
    feedback: "feedback",
    newPlan: "newPlan",
  });
  expect(passWorkflowId("p1")).toBe("pass-p1");
  expect(requestWorkflowId("r1")).toBe("request-r1");
});
