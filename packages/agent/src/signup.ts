// POST /admin/signup (design 0004, section 7): the sign-up form's one route. packages/web calls
// it with the admin token, over the service binding; inbound.ts has checked the token already.
// This form makes overlap text a stranger's number, so in order: the form is read and both boxes
// must be ticked; Turnstile must say a person sent it; then one pending member is saved and at
// most one confirmation text a day goes to that number. No log line carries a number or a name.

import { copy, readSignUp } from "@overlap/shared";
import type { Db } from "./db.ts";

export interface SignUpDeps {
  db: () => Db;
  /** Turnstile's check of the page's token. False without a secret: sign-up is then closed. */
  human: (token: string) => Promise<boolean>;
}

export async function signUp(
  request: Request,
  deps: SignUpDeps,
  now = new Date(),
): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { human?: unknown } | null;
  const read = readSignUp(body);
  if (!read.ok) return Response.json({ error: read.error, field: read.field }, { status: 400 });

  const token = typeof body?.human === "string" ? body.human : "";
  if (!token || !(await deps.human(token))) {
    return Response.json(
      { error: "I couldn't check that you're a person. Try again in a moment.", field: "human" },
      { status: 403 },
    );
  }

  const db = deps.db();
  // Null for a number that is already a member, or that has stopped: nothing changes, nothing
  // is sent, and the answer is the same, so the form can't be used to ask who is a member.
  const personId = await db.signUp(read.value, now);
  if (personId) {
    // One key per number per day (UTC), so signing up again today texts nothing new.
    // ponytail: a calendar day, so two texts can fall minutes apart around midnight UTC; make
    // it a rolling 24 hours if that is ever abused.
    const key = `confirm:${personId}:${now.toISOString().slice(0, 10)}`;
    await db.sendConfirm({ personId, body: copy.confirmNumber(read.value.firstName), key });
  }
  console.log(`signup: ${personId ? "saved, pending" : "already known, nothing done"}`);
  return Response.json({ ok: true });
}

/** Turnstile's siteverify (research 18, section 5). A token is good once, for five minutes. */
export async function verifyTurnstile(
  secret: string | undefined,
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!secret) return false;
  const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: new URLSearchParams({ secret, response: token }),
  });
  if (!res.ok) return false;
  return ((await res.json()) as { success?: boolean }).success === true;
}
