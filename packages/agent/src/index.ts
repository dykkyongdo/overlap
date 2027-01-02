// The agent Worker: the Twilio webhook and the member Durable Objects (decision 0016, design 0001).
// Routes live in inbound.ts; this file only wires them to Postgres and the Durable Objects.

import { DurableObject } from "cloudflare:workers";
import { smsConfig } from "@overlap/shared/sms";
import postgres from "postgres";
import { createDb, type Db } from "./db.ts";
import { handle } from "./inbound.ts";
import { capGate, costUsd, createClaude, monthStart, runModel } from "./model.ts";
import { buildUserMessage } from "./prompt.ts";
import { verifyTurnstile } from "./signup.ts";
import { cancelWorkflow, signalWorkflow, startWorkflow } from "./temporal.ts";
import { openDraft, type PlanDraft } from "./tools.ts";
import { runTurn } from "./turn.ts";

/**
 * One per member (design 0001, section 6). A text is only appended to the inbox; an alarm then
 * runs one turn over every unread text. Cloudflare runs at most one alarm() at a time per object,
 * so two turns never overlap and no "running" flag is needed.
 */
export class MemberAgent extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Before any call is let in, as Cloudflare's rules suggest for schema set-up.
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`create table if not exists inbox (
        id integer primary key,
        message_sid text not null unique,
        body text not null,
        received_at integer not null,
        read_at integer
      )`);
      // Tokens per Claude request, one row per round, for the monthly cost cap (decision 0026).
      ctx.storage.sql.exec(`create table if not exists usage (
        id integer primary key,
        at integer not null,
        input integer not null,
        output integer not null,
        cache_read integer not null,
        cache_write integer not null
      )`);
    });
  }

  /**
   * Appends a text to the inbox, ignoring a sid it already has, and makes sure an alarm is set.
   * Storage only, so it runs inside the input gate (research 11, section 2).
   */
  async deliver(text: { personId: string; sid: string; body: string }): Promise<void> {
    const { storage } = this.ctx;
    storage.kv.put("personId", text.personId); // the alarm has no request to read it from
    storage.sql.exec(
      "insert into inbox (message_sid, body, received_at) values (?, ?, ?) on conflict (message_sid) do nothing",
      text.sid,
      text.body,
      Date.now(),
    );
    // During a turn getAlarm() is null, so a text that lands mid-turn gets its own turn next.
    if ((await storage.getAlarm()) === null) await storage.setAlarm(Date.now());
  }

  /**
   * One turn over every unread text. If it throws, the texts stay unread and Cloudflare retries
   * the alarm (up to 6 times, backing off from 2 seconds); the next text sets a new one.
   */
  async alarm(): Promise<void> {
    const { storage } = this.ctx;
    const personId = storage.kv.get<string>("personId");
    const rows = storage.sql
      .exec<{ id: number; body: string; message_sid: string }>(
        "select id, body, message_sid from inbox where read_at is null order by id",
      )
      .toArray();
    if (!personId || rows.length === 0) return;

    const sql = connect(this.env);
    try {
      const db = createDb(sql, smsConfig(this.env));
      const texts = rows.map((r) => r.body);
      const sids = rows.map((r) => r.message_sid);
      const signal = (id: string, name: Parameters<typeof signalWorkflow>[2], args: unknown[]) =>
        signalWorkflow(this.env, id, name, args);
      const cancel = (id: string) => cancelWorkflow(this.env, id);
      const draft = openDraft(
        storage.kv.get<PlanDraft>("draft"),
        sids[0] ?? personId, // the turn's key, as in modelTurn
        new Date(),
      );
      const model = () => this.modelTurn(personId, texts, sids, db, draft);
      const result = await runTurn(
        personId,
        texts,
        { db, signal, cancel, model, planOpen: draft !== undefined },
        sids,
      );
      // The turn's one log line: what it did, never what they wrote.
      console.log(`turn ${personId}: ${rows.length} text(s), ${result}`);
    } finally {
      await sql.end();
    }

    // Exactly the rows this turn read; anything newer waits for the next turn.
    const last = rows[rows.length - 1]?.id ?? 0;
    storage.sql.exec(
      "update inbox set read_at = ? where read_at is null and id <= ?",
      Date.now(),
      last,
    );
    const [more] = storage.sql
      .exec<{ n: number }>("select count(*) as n from inbox where read_at is null")
      .toArray();
    if (more?.n && (await storage.getAlarm()) === null) await storage.setAlarm(Date.now());
  }

  /**
   * The Claude part of a turn: the prompt from Postgres and this object's summary, the loop,
   * and its tokens saved here. Returns the log line: how it ended, the tools called and the
   * tokens, never what anyone wrote.
   */
  private async modelTurn(
    personId: string,
    texts: string[],
    sids: string[],
    db: Db,
    draft: PlanDraft | undefined,
  ) {
    const { storage } = this.ctx;
    const apiKey = this.env.ANTHROPIC_API_KEY;
    if (!apiKey) return "skipped, no ANTHROPIC_API_KEY";
    const member = await db.memberContext(personId);
    if (!member) return "skipped, no such person";

    // The monthly cost cap (0026).
    const now = new Date();
    const capped = await capGate(personId, this.spentThisMonth(now), now, db);
    if (capped) return capped;

    const [open, intros, asks, last, recent] = await Promise.all([
      db.openQuestions(personId, now),
      db.openIntros(personId),
      db.standingAsks(personId),
      db.lastPlan(personId),
      db.recentMessages(personId, sids),
    ]);
    const summary = storage.kv.get<string>("summary") ?? "";
    const result = await runModel(
      buildUserMessage({ member, summary, open, intros, draft, asks, last, recent, texts, now }),
      {
        personId,
        member,
        now,
        // The first unread text: it stays unread until the turn succeeds, so a retry keys its
        // writes the same way even when more texts have arrived since.
        turnKey: sids[0] ?? personId,
        db,
        startWorkflow: (start) => startWorkflow(this.env, start),
        signal: (id, name, args) => signalWorkflow(this.env, id, name, args),
        cancel: (id) => cancelWorkflow(this.env, id),
        setSummary: (s) => storage.kv.put("summary", s),
        setDraft: (d) => storage.kv.put("draft", d),
        turn: { seen: new Map(), replies: 0, stopped: false, draft },
      },
      createClaude(apiKey),
      // Saved as each round comes back, so tokens spent on a turn that later throws still count.
      (spent) =>
        storage.sql.exec(
          "insert into usage (at, input, output, cache_read, cache_write) values (?, ?, ?, ?, ?)",
          Date.now(),
          spent.input,
          spent.output,
          spent.cacheRead,
          spent.cacheWrite,
        ),
    );

    const u = result.usage;
    return `${result.end} [${result.calls.join(", ")}] tokens in ${u.input}, out ${u.output}, cache read ${u.cacheRead}, cache write ${u.cacheWrite}, US$${costUsd(u).toFixed(4)}`;
  }

  /** What this member's Claude turns have cost since the month began, from the usage table. */
  private spentThisMonth(now: Date): number {
    const [row] = this.ctx.storage.sql
      .exec<{ input: number; output: number; cacheRead: number; cacheWrite: number }>(
        `select coalesce(sum(input), 0) as input, coalesce(sum(output), 0) as output,
                coalesce(sum(cache_read), 0) as cacheRead, coalesce(sum(cache_write), 0) as cacheWrite
         from usage where at >= ?`,
        monthStart(now),
      )
      .toArray();
    return row ? costUsd(row) : 0;
  }
}

/** Postgres: through Hyperdrive in production, DATABASE_URL (docker compose) locally. */
function connect(env: Env): postgres.Sql {
  // Hyperdrive pools; postgres.js takes at most 5 per request there (research 17, section 1).
  if (env.HYPERDRIVE) return postgres(env.HYPERDRIVE.connectionString, { max: 5 });
  if (!env.DATABASE_URL) throw new Error("no HYPERDRIVE binding and no DATABASE_URL");
  return postgres(env.DATABASE_URL);
}

/**
 * The member's object, one per person id, in the US jurisdiction (decision 0010). Empty
 * MEMBER_AGENT_JURISDICTION is for wrangler dev only: workerd has no jurisdictions.
 */
function memberAgent(env: Env, personId: string) {
  const j = env.MEMBER_AGENT_JURISDICTION as DurableObjectJurisdiction | "";
  return (j ? env.MEMBER_AGENT.jurisdiction(j) : env.MEMBER_AGENT).getByName(personId);
}

export default {
  async fetch(request, env, ctx) {
    // One client per request, opened only once the signature checks out (Hyperdrive pools them in production).
    let sql: postgres.Sql | undefined;
    try {
      return await handle(request, {
        authToken: env.TWILIO_AUTH_TOKEN,
        adminToken: env.ADMIN_TOKEN,
        db: () => {
          sql = connect(env);
          // Live when SEND_MODE says so: the inbox sends a held reply, and sign-up sends its
          // confirmation text, from here.
          return createDb(sql, smsConfig(env));
        },
        deliver: (personId, text) => memberAgent(env, personId).deliver({ personId, ...text }),
        signal: (workflowId, name) => signalWorkflow(env, workflowId, name),
        cancel: (workflowId) => cancelWorkflow(env, workflowId),
        human: (token) => verifyTurnstile(env.TURNSTILE_SECRET, token),
      });
    } finally {
      if (sql) ctx.waitUntil(sql.end());
    }
  },
} satisfies ExportedHandler<Env>;
