/// <reference lib="dom" />
// fetch, Request and Response for this file and its test only; the rest of shared has no network.

// Sending a text, once (design 0001, section 5): the workflows' activities and the agent's replies
// both come here. Not exported from index.ts, which stays pure for the workflow sandbox: import
// "@overlap/shared/sms". Twilio over fetch, no SDK, so it runs in Node and in the Worker alike.
//
// Claim, then send: the row goes in as `queued` first, so a retry finds it. A retry of a row
// still `queued` asks Twilio what went to that number before sending again, because Twilio's send
// takes no idempotency key and the first attempt may have got through before it failed.

import type { Sql } from "postgres";

export type SendMode = "dry_run" | "live";

export interface SmsConfig {
  mode: SendMode;
  /** The only numbers `live` may text (E.164). Empty texts nobody: decision 0018 comes first. */
  onlyTo: string[];
  accountSid?: string;
  authToken?: string;
  /** Sends through the Messaging Service, which carries Advanced Opt-Out (research 17). */
  messagingServiceSid?: string;
  /** Tests pass a fake. */
  fetch?: typeof fetch;
}

export const DRY_RUN: SmsConfig = { mode: "dry_run", onlyTo: [] };

/** From the environment: SEND_MODE (`dry_run` unless `live`), SEND_ONLY_TO (comma-separated). */
export function smsConfig(env: {
  SEND_MODE?: string;
  SEND_ONLY_TO?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_MESSAGING_SERVICE_SID?: string;
}): SmsConfig {
  if (env.SEND_MODE !== "live") return DRY_RUN;
  const config: SmsConfig = {
    mode: "live",
    onlyTo: (env.SEND_ONLY_TO ?? "")
      .split(",")
      .map((n) => n.trim())
      .filter(Boolean),
    accountSid: env.TWILIO_ACCOUNT_SID,
    authToken: env.TWILIO_AUTH_TOKEN,
    messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID,
  };
  const missing = ["accountSid", "authToken", "messagingServiceSid"].filter(
    (k) => !config[k as keyof SmsConfig],
  );
  if (missing.length) throw new Error(`SEND_MODE=live needs ${missing.join(", ")}`);
  return config;
}

export interface OutText {
  personId: string;
  kind: string;
  body: string;
  /** Unique in messages.idempotency_key: the same key never texts twice. */
  key: string;
  passId?: string;
  /** Skip anyone who isn't `active` (the workflows' texts; STOP always wins). */
  activeOnly?: boolean;
  /** Saved for a person to read, never sent (a held reply, decision 0020). */
  held?: boolean;
}

/**
 * Saves the text and, when live and the number is on the list, sends it once. Throws on anything
 * worth retrying (network, Twilio 5xx or 429), leaving the row `queued`. A send Twilio refuses
 * for good (a bad number, one that opted out) is marked `failed` and logged, not thrown: a retry
 * would get the same answer, and the pass or the turn carries on. ponytail: two runs of one key at the same moment could both send; Temporal
 * retries and the Durable Object's alarm never overlap, so that needs a lock only if they do.
 */
export async function sendText(sql: Sql, sms: SmsConfig, text: OutText): Promise<void> {
  const live = sms.mode === "live" && !text.held;
  const fresh = await sql`
    insert into messages (person_id, phone, direction, body, kind, pass_id, status, idempotency_key)
    select id, phone, 'out', ${text.body}, ${text.kind}, ${text.passId ?? null},
      case when ${live} and phone = any(${sms.onlyTo}::text[]) then 'queued' else 'dry_run' end,
      ${text.key}
    from people where id = ${text.personId} and (not ${text.activeOnly ?? false} or status = 'active')
    on conflict (idempotency_key) do nothing
    returning id`;
  const [row] = await sql<{ id: string; phone: string; status: string; createdAt: Date }[]>`
    select id, phone, status, created_at as "createdAt" from messages
    where idempotency_key = ${text.key}`;
  if (row?.status !== "queued") {
    if (live && row?.status === "dry_run" && fresh.length) {
      console.warn(`sms: ${text.key} not sent, the number isn't on SEND_ONLY_TO`);
    }
    return; // stopped, already sent, failed, held or a dry run
  }

  const twilio = new Twilio(sms);
  const already = fresh.length ? undefined : await twilio.find(row.phone, text.body, row.createdAt);
  const sent = already ?? (await twilio.send(row.phone, text.body));
  if ("sid" in sent) {
    await sql`update messages set status = 'sent', provider_sid = ${sent.sid} where id = ${row.id}`;
    return;
  }
  await sql`update messages set status = 'failed' where id = ${row.id}`;
  console.error(`sms: ${text.key} refused by Twilio, code ${sent.code}`);
}

class Twilio {
  private base: string;
  private auth: string;
  constructor(private sms: SmsConfig) {
    this.base = `https://api.twilio.com/2010-04-01/Accounts/${sms.accountSid}/Messages.json`;
    this.auth = `Basic ${btoa(`${sms.accountSid}:${sms.authToken}`)}`;
  }

  private call(url: string, init: RequestInit = {}) {
    const headers = { authorization: this.auth, ...init.headers };
    return (this.sms.fetch ?? fetch)(url, { ...init, headers });
  }

  /** Twilio's answer: a sid, or a code that won't change on retry. Anything else throws. */
  async send(to: string, body: string): Promise<{ sid: string } | { code: number }> {
    const form = { To: to, Body: body, MessagingServiceSid: this.sms.messagingServiceSid ?? "" };
    const res = await this.call(this.base, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
    });
    const json = (await res.json()) as { sid?: string; code?: number };
    if (res.ok && json.sid) return { sid: json.sid };
    if (res.status >= 400 && res.status < 500 && res.status !== 429) {
      return { code: json.code ?? res.status };
    }
    throw new Error(`sms: Twilio answered ${res.status}`);
  }

  /** The same body to the same number since the row was made (a minute early, for clock skew). */
  async find(to: string, body: string, since: Date): Promise<{ sid: string } | undefined> {
    const res = await this.call(`${this.base}?${new URLSearchParams({ To: to, PageSize: "20" })}`);
    if (!res.ok) throw new Error(`sms: Twilio's list answered ${res.status}`);
    const { messages } = (await res.json()) as {
      messages: { sid: string; body: string; date_created: string }[];
    };
    const after = since.getTime() - 60_000;
    const hit = messages.find((m) => m.body === body && Date.parse(m.date_created) >= after);
    return hit && { sid: hit.sid };
  }
}
