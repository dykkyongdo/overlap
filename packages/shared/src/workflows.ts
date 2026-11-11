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

export const passWorkflowId = (passId: string) => `pass-${passId}`;
export const requestWorkflowId = (requestId: string) => `request-${requestId}`;
