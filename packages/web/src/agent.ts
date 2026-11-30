// The one way packages/web reaches anything: the agent Worker, over the AGENT service binding.
// No public hop (research 18, section 2); the agent still checks the bearer token itself, so its
// check stays the one place that decides.

/** The part of a service binding this file uses, so a test can pass a fake. */
export interface AgentBinding {
  fetch(request: Request): Promise<Response>;
}

/**
 * Calls an agent route. The host is a placeholder: a service binding ignores it and only the
 * path reaches the agent.
 */
export function callAgent(
  agent: AgentBinding,
  path: `/${string}`,
  init: { method?: "GET" | "POST"; token?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers();
  if (init.token) headers.set("authorization", `Bearer ${init.token}`);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  return agent.fetch(
    new Request(`https://agent${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}
