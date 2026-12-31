/// <reference lib="dom" />
// sendText against a real Postgres (DATABASE_URL, migrated by `pnpm db:up`) and a fake Twilio.
// Skipped without DATABASE_URL.

import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { DRY_RUN, type SmsConfig, sendAlert, sendText, smsConfig } from "./sms.ts";

test("smsConfig: dry run unless live, and live needs Twilio's settings", () => {
  expect(smsConfig({})).toBe(DRY_RUN);
  expect(smsConfig({ SEND_MODE: "yes" })).toBe(DRY_RUN);
  expect(() => smsConfig({ SEND_MODE: "live" })).toThrow(/accountSid, authToken/);
  const live = smsConfig({
    SEND_MODE: "live",
    SEND_ONLY_TO: " +16045550100, +16045550101 ,",
    TWILIO_ACCOUNT_SID: "AC1",
    TWILIO_AUTH_TOKEN: "t",
    TWILIO_MESSAGING_SERVICE_SID: "MG1",
  });
  expect(live.onlyTo).toEqual(["+16045550100", "+16045550101"]);
  expect(live.alertTo).toBeUndefined();
  // The owner's alert number is kept in a dry run too, so the alert is saved where it can be seen.
  expect(smsConfig({ OWNER_ALERT_TO: " +16045550199 " })).toEqual({
    ...DRY_RUN,
    alertTo: "+16045550199",
  });
  // A mistyped number is dropped, so the caller says nobody was texted.
  expect(smsConfig({ OWNER_ALERT_TO: "604-555-0199" })).toBe(DRY_RUN);
});

// No @types/node in shared: read DATABASE_URL through globalThis.
const url = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
  .DATABASE_URL;

describe.skipIf(!url)("sendText against Postgres", () => {
  const sql = postgres(url ?? "", { onnotice: () => {} });
  const phone = `+1604556${String(Date.now()).slice(-4)}`;
  const ownerPhone = `+1604559${String(Date.now()).slice(-4)}`; // for sendAlert
  let personId = "";

  /** A fake Twilio: what it received, and whether to drop its answer after the next send. */
  const twilio = {
    sent: [] as { to: string; body: string; sid: string; status: string }[],
    loseAnswer: false,
  };
  /** Twilio's next answer to a send, instead of a sid. */
  let refuse: { status: number; code: number } | undefined;
  const fakeFetch: typeof fetch = async (input, init) => {
    const target = String(input);
    expect(init?.headers).toMatchObject({ authorization: `Basic ${btoa("AC1:t")}` });
    if (init?.method !== "POST") {
      const to = new URL(target).searchParams.get("To");
      const messages = twilio.sent
        .filter((m) => m.to === to)
        .map((m) => ({ ...m, date_created: new Date().toUTCString() }));
      return Response.json({ messages });
    }
    if (refuse) return Response.json(refuse, { status: refuse.status });
    const form = new URLSearchParams(String(init.body));
    expect(form.get("MessagingServiceSid")).toBe("MG1");
    const sid = `SM${twilio.sent.length + 1}`;
    twilio.sent.push({
      to: form.get("To") ?? "",
      body: form.get("Body") ?? "",
      sid,
      status: "queued",
    });
    if (twilio.loseAnswer) {
      twilio.loseAnswer = false;
      throw new TypeError("network lost"); // it got through; we never heard
    }
    return Response.json({ sid }, { status: 201 });
  };
  const live = (onlyTo = [phone]): SmsConfig => ({
    mode: "live",
    onlyTo,
    accountSid: "AC1",
    authToken: "t",
    messagingServiceSid: "MG1",
    fetch: fakeFetch,
  });
  const row = async (key: string) => {
    const [r] = await sql<{ status: string; provider_sid: string | null }[]>`
      select status, provider_sid from messages where idempotency_key = ${key}`;
    return r;
  };
  const key = (name: string) => `test:${phone}:${name}`;

  beforeEach(async () => {
    twilio.sent = [];
    refuse = undefined;
    await sql`delete from people where phone = ${phone}`;
    const [p] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${phone}, 'Sam', 'Sms Test City', 'America/Vancouver') returning id`;
    personId = p?.id ?? "";
  });

  afterAll(async () => {
    await sql`delete from messages where phone in (${phone}, ${ownerPhone})`;
    await sql`delete from people where phone = ${phone}`;
    await sql.end();
  });

  test("live: sent once, even when the first answer was lost and the step is retried", async () => {
    const text = { personId, kind: "reply", body: "Hi Sam", key: key("lost") };
    twilio.loseAnswer = true;
    await expect(sendText(sql, live(), text)).rejects.toThrow("network lost");
    expect((await row(text.key))?.status).toBe("queued");

    await sendText(sql, live(), text); // the retry finds it on Twilio
    await sendText(sql, live(), text); // and a third run does nothing
    expect(twilio.sent).toHaveLength(1);
    expect(await row(text.key)).toEqual({ status: "sent", provider_sid: "SM1" });
  });

  test("live: a retry that words the text differently still finds the first one", async () => {
    const text = { personId, kind: "offer", body: "Want in?", key: key("reworded") };
    twilio.loseAnswer = true;
    await expect(sendText(sql, live(), text)).rejects.toThrow("network lost");
    await sendText(sql, live(), { ...text, body: "People from last time are invited. Want in?" });
    expect(twilio.sent.map((m) => m.body)).toEqual(["Want in?"]);
    expect((await row(text.key))?.status).toBe("sent");
  });

  test("the owner's alert: once per key, to a number that needn't be on SEND_ONLY_TO", async () => {
    const alert = { body: "overlap: a report is waiting.", key: key("alert") };
    // No number set: nothing is saved or sent, and the caller is told.
    expect(await sendAlert(sql, live(), alert)).toBe(false);
    expect(await row(alert.key)).toBeUndefined();

    // A dry run saves it and sends nothing.
    const dry = { body: alert.body, key: key("alert-dry") };
    expect(await sendAlert(sql, { ...DRY_RUN, alertTo: ownerPhone }, dry)).toBe(true);
    expect(await row(dry.key)).toEqual({ status: "dry_run", provider_sid: null });
    expect(twilio.sent).toHaveLength(0);

    // Live: sent once, even when the first answer was lost and the turn runs again.
    const config = { ...live(), alertTo: ownerPhone };
    twilio.loseAnswer = true;
    await expect(sendAlert(sql, config, alert)).rejects.toThrow("network lost");
    expect(await sendAlert(sql, config, alert)).toBe(true);
    expect(await sendAlert(sql, config, alert)).toBe(true);
    expect(twilio.sent).toEqual([expect.objectContaining({ to: ownerPhone, body: alert.body })]);
    expect((await row(alert.key))?.status).toBe("sent");
    const [saved] = await sql`
      select person_id, kind from messages where idempotency_key = ${alert.key}`;
    expect(saved).toEqual({ person_id: null, kind: "owner_alert" });
  });

  test("live: a retry after a send that never got through sends it", async () => {
    const text = { personId, kind: "reply", body: "Hi again", key: key("retry") };
    await sql`
      insert into messages (person_id, phone, direction, body, kind, status, idempotency_key)
      values (${personId}, ${phone}, 'out', ${text.body}, 'reply', 'queued', ${text.key})`;
    await sendText(sql, live(), text);
    expect(twilio.sent).toHaveLength(1);
    expect((await row(text.key))?.status).toBe("sent");
  });

  test("live: a number off SEND_ONLY_TO, and a held reply, are saved and never sent", async () => {
    await sendText(sql, live(["+16045550199"]), {
      personId,
      kind: "reply",
      body: "x",
      key: key("off-list"),
    });
    await sendText(sql, live(), {
      personId,
      kind: "reply_held",
      body: "y",
      key: key("held"),
      held: true,
    });
    expect(twilio.sent).toHaveLength(0);
    expect((await row(key("off-list")))?.status).toBe("dry_run");
    expect((await row(key("held")))?.status).toBe("dry_run");
  });

  test("live: a send Twilio refuses for good is marked failed, not thrown", async () => {
    refuse = { status: 400, code: 21211 };
    await sendText(sql, live(), { personId, kind: "reply", body: "z", key: key("refused") });
    expect(await row(key("refused"))).toEqual({ status: "failed", provider_sid: null });
  });

  test("live: a bad token or account throws and stays queued, so it's retried", async () => {
    refuse = { status: 401, code: 20003 };
    const text = { personId, kind: "reply", body: "t", key: key("bad-token") };
    await expect(sendText(sql, live(), text)).rejects.toThrow("401");
    expect((await row(text.key))?.status).toBe("queued");
  });

  test("live: a retry resends when Twilio gave up on the first attempt", async () => {
    const text = { personId, kind: "reply", body: "Hi Sam ", key: key("undelivered") };
    twilio.loseAnswer = true;
    await expect(sendText(sql, live(), text)).rejects.toThrow("network lost");
    for (const m of twilio.sent) m.status = "undelivered";
    await sendText(sql, live(), text);
    expect(twilio.sent).toHaveLength(2);
    expect(await row(text.key)).toEqual({ status: "sent", provider_sid: "SM2" });
  });

  test("live: a STOP between the first attempt and the retry means no text", async () => {
    const text = {
      personId,
      kind: "reminder",
      body: "r",
      key: key("stop-between"),
      activeOnly: true,
    };
    refuse = { status: 503, code: 0 };
    await expect(sendText(sql, live(), text)).rejects.toThrow("503");
    refuse = undefined;
    await sql`update people set status = 'stopped' where id = ${personId}`;
    await sendText(sql, live(), text);
    expect(twilio.sent).toHaveLength(0);
    expect((await row(text.key))?.status).toBe("failed");
  });

  test("dry run sends nothing; activeOnly skips a stopped member", async () => {
    await sendText(sql, DRY_RUN, { personId, kind: "reply", body: "d", key: key("dry") });
    expect((await row(key("dry")))?.status).toBe("dry_run");

    await sql`update people set status = 'stopped' where id = ${personId}`;
    const stopped = { personId, kind: "reminder", body: "r", key: key("stopped") };
    await sendText(sql, live(), { ...stopped, activeOnly: true });
    expect(await row(stopped.key)).toBeUndefined();
    expect(twilio.sent).toHaveLength(0);
  });
});
