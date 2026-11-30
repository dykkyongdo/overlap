"use server";

// Every export here can be POSTed to by anyone. Login and logout need no session; every other
// action reaches the agent through adminCall, which checks it.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { cookies } from "next/headers";
import { COOKIE, DAYS, sameToken, sessionCookie } from "../session.ts";

// A __Host- cookie is only kept when set with Secure and Path=/, its deletion included.
const FLAGS = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;

/** The admin token once, then the cookie. Setting it re-renders the page, now as the inbox. */
export async function login(_previous: string, form: FormData): Promise<string> {
  const { env } = await getCloudflareContext({ async: true });
  const given = String(form.get("token") ?? "").trim();
  // Trimmed both sides: a secret piped in from `k` can end in a newline.
  if (!(await sameToken(given, env.ADMIN_TOKEN?.trim()))) return "That isn't the admin token.";
  const value = await sessionCookie(given, new Date());
  (await cookies()).set(COOKIE, value, { ...FLAGS, maxAge: DAYS * 86_400 });
  return "";
}

export async function logout(): Promise<void> {
  (await cookies()).set(COOKIE, "", { ...FLAGS, maxAge: 0 });
}
