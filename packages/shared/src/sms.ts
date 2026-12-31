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
  /** The owner's own phone, for sendAlert. Unset, alerts are only logged. */
  alertTo?: string;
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
  OWNER_ALERT_TO?: string;
}): SmsConfig {
  // Checked here because Twilio refuses a mistyped number for good, which sendText treats as
  // settled: without this the alert would be marked failed and nobody told.
  let alertTo = env.OWNER_ALERT_TO?.trim() || undefined;
  if (alertTo && !/^\+[1-9]\d{6,14}$/.test(alertTo)) {
    console.warn("sms: OWNER_ALERT_TO isn't a phone number in E.164, so it is ignored");
    alertTo = undefined;
  }
  if (env.SEND_MODE !== "live") return alertTo ? { ...DRY_RUN, alertTo } : DRY_RUN;
  const config: SmsConfig = {
    mode: "live",
    alertTo,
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
 * would get the same answer, and the pass or the turn carries on.
 */
export async function sendText(sql: Sql, sms: SmsConfig, text: OutText): Promise<void> {
  const live = sms.mode === "live" && !text.held;
  // ponytail: two runs of one key at the same moment could both send. Temporal retries and the
  // Durable Object's alarm never overlap, so this needs a lock only if they ever do.
  const fresh = await sql`
    insert into messages (person_id, phone, direction, body, kind, pass_id, status, idempotency_key)
    select id, phone, 'out', ${text.body}, ${text.kind}, ${text.passId ?? null},
      case when ${live} and phone = any(${sms.onlyTo}::text[]) then 'queued' else 'dry_run' end,
      ${text.key}
    from people where id = ${text.personId} and (not ${text.activeOnly ?? false} or status = 'active')
    on conflict (idempotency_key) do nothing
    returning id`;
  await deliver(sql, sms, text, fresh.length > 0, live);
}

/**
 * A text to the owner's own phone, not to a member (design 0004, section 5): saved with no
 * person, and sent once per key when live. The number is the owner's and set on purpose, so it
 * needn't be on SEND_ONLY_TO. False if no number is set. Throws like sendText, so the caller's
 * retry sends it.
 * ponytail: every alert has the same words and number, so a retry's look on Twilio can take
 * another report's alert for this one, and two reports within a minute then get one text. The
 * owner still hears, and both reports are saved; add a short id to the words if it matters.
 */
export async function sendAlert(
  sql: Sql,
  sms: SmsConfig,
  alert: { body: string; key: string },
): Promise<boolean> {
  if (!sms.alertTo) return false;
  const live = sms.mode === "live";
  const fresh = await sql`
    insert into messages (phone, direction, body, kind, status, idempotency_key)
    values (${sms.alertTo}, 'out', ${alert.body}, 'owner_alert',
            ${live ? "queued" : "dry_run"}, ${alert.key})
    on conflict (idempotency_key) do nothing
    returning id`;
  await deliver(sql, sms, alert, fresh.length > 0, live);
  return true;
}

/**
 * The row for this key, sent if it is still `queued`. `fresh`: this run made the row. The words
 * are the row's, not the caller's: a retry may word it differently by then, and the look on
 * Twilio for the first attempt goes by its words.
 */
async function deliver(
  sql: Sql,
  sms: SmsConfig,
  text: { key: string; activeOnly?: boolean },
  fresh: boolean,
  live: boolean,
): Promise<void> {
  const [row] = await sql<
    { id: string; phone: string; body: string; status: string; createdAt: Date; active: boolean }[]
  >`
    select m.id, m.phone, m.body, m.status, m.created_at as "createdAt",
      coalesce(pe.status = 'active', false) as active
    from messages m left join people pe on pe.id = m.person_id
    where m.idempotency_key = ${text.key}`;
  if (row?.status !== "queued") {
    if (live && row?.status === "dry_run" && fresh) {
      console.warn(`sms: ${text.key} not sent, the number isn't on SEND_ONLY_TO`);
    }
    return; // stopped, already sent, failed, held or a dry run
  }

  // A retry of a row left `queued`: they may have sent STOP since the first attempt.
  if (text.activeOnly && !row.active) {
    await sql`update messages set status = 'failed' where id = ${row.id}`;
    console.warn(`sms: ${text.key} not sent, the member stopped before the retry`);
    return;
  }

  const twilio = new Twilio(sms);
  const already = fresh ? undefined : await twilio.find(row.phone, row.body, row.createdAt);
  const sent = already ?? (await twilio.send(row.phone, row.body));
  if ("sid" in sent) {
    await sql`update messages set status = 'sent', provider_sid = ${sent.sid} where id = ${row.id}`;
    return;
  }
  await sql`update messages set status = 'failed' where id = ${row.id}`;
  console.error(`sms: ${text.key} refused by Twilio, code ${sent.code}`);
}

/**
 * Twilio's codes for one message that a retry won't change: a bad number (21211), a region not
 * enabled (21408), opted out (21610), unreachable (21612), not a mobile (21614). Anything else,
 * a bad token (401) or account (404) among them, throws, so one wrong secret is loud, not silent.
 */
const REFUSED_FOR_GOOD = new Set([21211, 21408, 21610, 21612, 21614]);
/** A send that went to Twilio but never reached them: a retry sends it again. */
const DIDNT_GO = new Set(["failed", "undelivered", "canceled"]);

class Twilio {
  private sms: SmsConfig;
  private base: string;
  private auth: string;
  constructor(sms: SmsConfig) {
    this.sms = sms;
    this.base = `https://api.twilio.com/2010-04-01/Accounts/${sms.accountSid}/Messages.json`;
    this.auth = `Basic ${btoa(`${sms.accountSid}:${sms.authToken}`)}`;
  }

  private call(url: string, init: RequestInit = {}) {
    const headers = { authorization: this.auth, ...init.headers };
    return (this.sms.fetch ?? fetch)(url, { ...init, headers });
  }

  /** Twilio's answer: a sid, or a code in REFUSED_FOR_GOOD. Anything else throws. */
  async send(to: string, body: string): Promise<{ sid: string } | { code: number }> {
    const form = { To: to, Body: body, MessagingServiceSid: this.sms.messagingServiceSid ?? "" };
    const res = await this.call(this.base, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
    });
    const json = (await res.json()) as { sid?: string; code?: number };
    if (res.ok && json.sid) return { sid: json.sid };
    if (json.code && REFUSED_FOR_GOOD.has(json.code)) return { code: json.code };
    throw new Error(`sms: Twilio answered ${res.status}, code ${json.code ?? "none"}`);
  }

  /**
   * The same body to the same number since the row was made (a minute early, for clock skew),
   * unless Twilio gave up on it. Trimmed, in case Twilio trims what it stores.
   */
  async find(to: string, body: string, since: Date): Promise<{ sid: string } | undefined> {
    const res = await this.call(`${this.base}?${new URLSearchParams({ To: to, PageSize: "20" })}`);
    if (!res.ok) throw new Error(`sms: Twilio's list answered ${res.status}`);
    const { messages } = (await res.json()) as {
      messages: { sid: string; body: string; status: string; date_created: string }[];
    };
    const after = since.getTime() - 60_000;
    const hit = messages.find(
      (m) =>
        m.body.trim() === body.trim() &&
        Date.parse(m.date_created) >= after &&
        !DIDNT_GO.has(m.status),
    );
    return hit && { sid: hit.sid };
  }
}
