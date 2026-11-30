"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { callAgent } from "../agent.ts";

/**
 * S2.3's check that a Server Action runs on OpenNext and reaches the agent over the binding
 * (research 18 left Server Actions [?]). It sends no token, so the agent answers 403 and nothing
 * is read or changed. ponytail: goes when S2.4's login and inbox replace this page.
 */
export async function reachAgent(_previous: string, _form: FormData): Promise<string> {
  const { env } = await getCloudflareContext({ async: true });
  const res = await callAgent(env.AGENT, "/admin/inbox");
  return res.status === 403
    ? "The agent answered 403 without a token: the binding works and the agent checks."
    : `Unexpected: the agent answered ${res.status}.`;
}
