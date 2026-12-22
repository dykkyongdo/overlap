import { expect, test } from "vitest";
import {
  introWorkflowId,
  passWorkflowId,
  requestWorkflowId,
  SIGNALS,
  TASK_QUEUE,
  WORKFLOW_TYPES,
} from "./workflows.ts";

// A wire contract with running workflows: renaming one orphans them.
test("signal names and workflow ids stay fixed", () => {
  expect(SIGNALS).toEqual({
    approve: "approve",
    reject: "reject",
    answer: "answer",
    feedback: "feedback",
    newPlan: "newPlan",
    introAnswer: "introAnswer",
    cantMakeIt: "cantMakeIt",
    greeterAnswer: "greeterAnswer",
    stillInAnswer: "stillInAnswer",
  });
  expect(passWorkflowId("p1")).toBe("pass-p1");
  expect(requestWorkflowId("r1")).toBe("request-r1");
  expect(introWorkflowId("i1")).toBe("intro-i1");
  expect(TASK_QUEUE).toBe("overlap");
  expect(WORKFLOW_TYPES).toEqual({
    pass: "PassWorkflow",
    request: "RequestWorkflow",
    intro: "IntroWorkflow",
    import: "ImportWorkflow",
    session: "SessionWorkflow",
    match: "MatchWorkflow",
  });
});
