// The agent Worker: the Twilio webhook and the member Durable Objects (decision 0016, design 0001).
// Routes live in inbound.ts; this file only wires them to Postgres and the Durable Objects.

import { DurableObject } from "cloudflare:workers";
import postgres from "postgres";
import { createDb } from "./db.ts";
import { handle } from "./inbound.ts";

/** One per member (design 0001, section 6). Iteration 5 of M3 adds the turn. */
export class MemberAgent extends DurableObject<Env> {
  /**
   * Appends a text to the inbox, ignoring a sid it already has. Storage only, so it runs inside
   * the input gate and two quick texts can't interleave (research 11, section 2).
   */
  deliver(text: { sid: string; body: string }): void {
    const { sql } = this.ctx.storage;
    sql.exec(`create table if not exists inbox (
      id integer primary key,
      message_sid text not null unique,
      body text not null,
      received_at integer not null,
      read_at integer
    )`);
    sql.exec(
      "insert into inbox (message_sid, body, received_at) values (?, ?, ?) on conflict (message_sid) do nothing",
      text.sid,
      text.body,
      Date.now(),
    );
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
        deliver: (personId, text) => memberAgent(env, personId).deliver(text),
      });
    } finally {
      if (sql) ctx.waitUntil(sql.end());
    }
  },
} satisfies ExportedHandler<Env>;
