// The only way a page or action calls the agent with the admin token: it checks the cookie first,
// so a Server Action, which anyone can POST to directly, gets nothing without a login (CLAUDE.md,
// rule 5). Not a "use server" file: everything exported from one is callable from outside.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { callAgent } from "./agent.ts";
import { COOKIE, validSession } from "./session.ts";

export async function isAdmin(): Promise<boolean> {
  const { env } = await getCloudflareContext({ async: true });
  return validSession(env.ADMIN_TOKEN?.trim(), (await cookies()).get(COOKIE)?.value, new Date());
}

/** Calls an agent admin route as the owner. Throws without a valid login. */
export async function adminCall(
  path: `/admin/${string}`,
  init: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<Response> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const { env } = await getCloudflareContext({ async: true });
  return callAgent(env.AGENT, path, { ...init, token: env.ADMIN_TOKEN?.trim() });
}

/**
 * The sign-up form's call, and the one agent call a visitor who isn't logged in can cause. It
 * reaches exactly one route, with a body the agent reads and checks itself (Turnstile included),
 * so the token it carries opens nothing else.
 */
export async function signUpCall(body: unknown): Promise<Response> {
  const { env } = await getCloudflareContext({ async: true });
  return callAgent(env.AGENT, "/admin/signup", {
    method: "POST",
    token: env.ADMIN_TOKEN?.trim(),
    body,
  });
}

/** A forwarded link's token, as the agent makes it (22 characters of base64url). */
const SHARE_TOKEN = /^[A-Za-z0-9_-]{22}$/;

/**
 * The forwarded link's call (decision 0035, item 4), which a visitor who isn't logged in can
 * cause. Null for anything that isn't a token's shape, so nothing like "../inbox" ever reaches
 * the agent with the token this carries; the one route it reaches returns a plan's facts only.
 */
export async function sharedPlanCall(token: string): Promise<Response | null> {
  if (!SHARE_TOKEN.test(token)) return null;
  const { env } = await getCloudflareContext({ async: true });
  return callAgent(env.AGENT, `/admin/share/${token}`, { token: env.ADMIN_TOKEN?.trim() });
}
