"use server";

// Every export here can be POSTed to by anyone. Login and logout need no session; every other
// action reaches the agent through adminCall, which checks it.

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminCall, isAdmin } from "../admin.ts";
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

// The inbox's buttons (design 0004, section 6). Each is one POST to an agent admin route through
// adminCall, so none runs without a login; the agent decides everything else, and its refusal
// ("Already sent", "It's outside 9 am to 9 pm for them") is shown as it is. Arguments arrive
// from the browser, so they're checked before they go into a path, and the login is checked
// before that, so someone who isn't logged in learns nothing from what they sent.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function post(
  kind: "passes" | "intros" | "replies" | "reports",
  id: string,
  verb: string,
  allowed: readonly string[],
  body?: unknown,
): Promise<string> {
  if (!(await isAdmin())) throw new Error("Not logged in");
  if (!UUID.test(id) || !allowed.includes(verb)) return "That isn't something the inbox can do.";
  const res = await adminCall(`/admin/${kind}/${id}/${verb}`, { method: "POST", body });
  if (!res.ok) return (await res.text()) || `The agent answered ${res.status}.`;
  refresh();
  return "";
}

export async function decidePass(id: string, verb: string, _previous: string, _form: FormData) {
  return post("passes", id, verb, ["approve", "reject"]);
}

/** Approving asks both members, each at their next texting hour; neither is told who. */
export async function decideIntro(id: string, verb: string, _previous: string, _form: FormData) {
  return post("intros", id, verb, ["approve", "reject"]);
}

export async function heldReply(id: string, verb: string, _previous: string, _form: FormData) {
  return post("replies", id, verb, ["send", "discard"]);
}

/** Says who a report is about: the form's choice is "<plan id>:<person id>". Records the block. */
export async function resolveReport(id: string, _previous: string, form: FormData) {
  if (!(await isAdmin())) throw new Error("Not logged in");
  const [planId = "", aboutPersonId = ""] = String(form.get("about") ?? "").split(":");
  if (!UUID.test(planId) || !UUID.test(aboutPersonId)) return "Pick who it was about first.";
  return post("reports", id, "resolve", ["resolve"], { aboutPersonId, planId });
}

/** A person has followed up: the report leaves the inbox. */
export async function handleReport(id: string, _previous: string, _form: FormData) {
  const error = await post("reports", id, "handled", ["handled"]);
  if (error) return error;
  redirect("/");
}
