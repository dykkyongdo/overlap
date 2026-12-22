// Names the agent and the workers share to reach a running workflow (design 0001, section 5).
// Temporal accepts a misspelled signal name silently, so both sides import these. Changing a
// value orphans live workflows: workflows.test.ts pins them.

export const SIGNALS = {
  approve: "approve",
  reject: "reject",
  answer: "answer",
  feedback: "feedback",
  newPlan: "newPlan",
  /** One side of an introduction answers: ("asker" | "other", yes). */
  introAnswer: "introAnswer",
  /** A member with a yes can't make it after all (design 0006, section 6). */
  cantMakeIt: "cantMakeIt",
  /** A member's answer to greeting a session: (passId, yes). Sent to session-<planId>. */
  greeterAnswer: "greeterAnswer",
  /** A member's answer to "still in?": (passId, yes). Sent to session-<planId>. */
  stillInAnswer: "stillInAnswer",
} as const;
export type SignalName = (typeof SIGNALS)[keyof typeof SIGNALS];

/** The one task queue, and the workflow types the agent starts by name over HTTP. */
export const TASK_QUEUE = "overlap";
export const WORKFLOW_TYPES = {
  pass: "PassWorkflow",
  request: "RequestWorkflow",
  intro: "IntroWorkflow",
  import: "ImportWorkflow",
  session: "SessionWorkflow",
  match: "MatchWorkflow",
} as const;

/** The two members of an introduction: who asked for company, and who was found. */
export type IntroSide = "asker" | "other";

export const passWorkflowId = (passId: string) => `pass-${passId}`;
export const introWorkflowId = (introId: string) => `intro-${introId}`;
export const requestWorkflowId = (requestId: string) => `request-${requestId}`;
/** A hosted session's workflow (design 0006, section 5): one per plan. */
export const sessionWorkflowId = (planId: string) => `session-${planId}`;
