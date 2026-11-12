// The agent Worker: the Twilio webhook and the member Durable Objects (decision 0016, design 0001).
// Routes live in inbound.ts; this file only wires them to Postgres and the Durable Objects.

import { DurableObject } from "cloudflare:workers";
import postgres from "postgres";
import { createDb } from "./db.ts";
import { handle } from "./inbound.ts";
import { cancelWorkflow, signalWorkflow } from "./temporal.ts";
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

    const sql = postgres(this.env.DATABASE_URL);
    try {
      const result = await runTurn(
        personId,
        rows.map((r) => r.body),
        {
          db: createDb(sql),
          signal: (id, signal, args) => signalWorkflow(this.env, id, signal, args),
          cancel: (id) => cancelWorkflow(this.env, id),
        },
        rows.map((r) => r.message_sid),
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
    // One client per request, opened only once the signature checks out (Hyperdrive pools in M6).
    let sql: postgres.Sql | undefined;
    try {
      return await handle(request, {
        authToken: env.TWILIO_AUTH_TOKEN,
        db: () => {
          sql = postgres(env.DATABASE_URL);
          return createDb(sql);
        },
        deliver: (personId, text) => memberAgent(env, personId).deliver({ personId, ...text }),
      });
    } finally {
      if (sql) ctx.waitUntil(sql.end());
    }
  },
} satisfies ExportedHandler<Env>;
