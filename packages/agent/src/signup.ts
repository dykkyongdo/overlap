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
  const text = copy.confirmNumber(read.value.firstName);
  if (personId) {
    // Sent at once, at any hour: the one text outside 9 am to 9 pm (CLAUDE.md, rule 7), because
    // it answers what the person did seconds ago (design 0004, section 7).
    // One key per number per day (UTC), so signing up again today texts nothing new.
    // ponytail: a calendar day, so two texts can fall minutes apart around midnight UTC; make
    // it a rolling 24 hours if that is ever abused.
    const key = `confirm:${personId}:${now.toISOString().slice(0, 10)}`;
    await db.sendConfirm({ personId, body: text, key });
  }
  console.log(`signup: ${personId ? "saved, pending" : "already known, nothing done"}`);
  // The words go back so the page shows what was sent, not its own copy (rule 4). The same for
  // a known number, so the answer still says nothing about who is a member.
  return Response.json({ ok: true, text });
}

/**
 * Turnstile's siteverify (research 18, section 5). A token is good once, for five minutes.
 * Anything but a clear yes is a no: no secret, a slow or failing Turnstile, an answer that
 * isn't JSON. Only Turnstile's error codes are logged.
 */
export async function verifyTurnstile(
  secret: string | undefined,
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (!secret) return false;
  try {
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    const answer = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (res.ok && answer.success === true) return true;
    console.warn(`signup: Turnstile said no (${res.status} ${answer["error-codes"] ?? ""})`);
  } catch (error) {
    console.warn(`signup: Turnstile didn't answer (${error})`);
  }
  return false;
}
