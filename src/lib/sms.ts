import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { twilioConfig } from "./config";
import { smsSafe } from "./copy";
import { logMessage, setPersonStatus } from "./repo";

// Twilio, without the Twilio SDK: one HTTPS call to send, one HMAC to verify
// webhooks. Without Twilio keys, nothing is sent: texts are saved as "dry_run"
// and you can read them in the admin. That's how you test for free.

export type SendResult = { ok: boolean; dryRun: boolean; error?: string };

export async function sendSms(opts: {
  to: string;
  body: string;
  kind: string;
  personId?: string | null;
  inviteId?: string | null;
}): Promise<SendResult> {
  const body = smsSafe(opts.body);
  const t = twilioConfig();

  if (!t.live) {
    await logMessage({
      person_id: opts.personId ?? null,
      phone: opts.to,
      direction: "out",
      body,
      kind: opts.kind,
      invite_id: opts.inviteId,
      status: "dry_run",
    });
    console.log(`[sms dry-run] → ${opts.to}: ${body}`);
    return { ok: true, dryRun: true };
  }

  const params = new URLSearchParams({ To: opts.to, Body: body });
  if (t.messagingServiceSid) params.set("MessagingServiceSid", t.messagingServiceSid);
  else params.set("From", t.from);

  let status = "failed";
  let sid: string | null = null;
  let error: string | undefined;
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${t.accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${t.accountSid}:${t.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; status?: string; message?: string; code?: number };
    if (res.ok) {
      status = data.status || "queued";
      sid = data.sid ?? null;
    } else {
      error = `${data.code ?? res.status}: ${data.message ?? "Twilio error"}`;
      // 21610 = this person replied STOP at some point. Respect it everywhere.
      if (data.code === 21610 && opts.personId) await setPersonStatus(opts.personId, "stopped");
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  await logMessage({
    person_id: opts.personId ?? null,
    phone: opts.to,
    direction: "out",
    body,
    kind: opts.kind,
    invite_id: opts.inviteId,
    provider_sid: sid,
    status,
    error: error ?? null,
  });
  return { ok: !error, dryRun: false, error };
}

/**
 * Twilio signs every webhook. We recompute the signature with your auth token;
 * if it doesn't match, the request didn't come from Twilio and is rejected.
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export function isValidTwilioSignature(url: string, params: Record<string, string>, signature: string | null): boolean {
  const { authToken } = twilioConfig();
  if (!authToken || !signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = Buffer.from(createHmac("sha1", authToken).update(Buffer.from(data, "utf-8")).digest("base64"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
