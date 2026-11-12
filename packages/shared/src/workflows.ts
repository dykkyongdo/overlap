// Names the agent and the workers share to reach a running workflow (design 0001, section 5).
// Temporal accepts a misspelled signal name silently, so both sides import these. Changing a
// value orphans live workflows: workflows.test.ts pins them.

export const SIGNALS = {
  approve: "approve",
  reject: "reject",
  answer: "answer",
  feedback: "feedback",
  newPlan: "newPlan",
} as const;
export type SignalName = (typeof SIGNALS)[keyof typeof SIGNALS];

/** The one task queue, and the workflow types the agent starts by name over HTTP. */
export const TASK_QUEUE = "overlap";
export const WORKFLOW_TYPES = { pass: "PassWorkflow", request: "RequestWorkflow" } as const;

export const passWorkflowId = (passId: string) => `pass-${passId}`;
export const requestWorkflowId = (requestId: string) => `request-${requestId}`;
