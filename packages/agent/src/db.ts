// The Worker's two queries. Locally DATABASE_URL is the docker compose Postgres; in production
// it comes from Hyperdrive (M6).

import type { Sql } from "postgres";

export interface InboundText {
  personId: string;
  phone: string;
  body: string;
  sid: string;
  /** `in:<MessageSid>`, unique in messages.idempotency_key. */
  key: string;
}

export function createDb(sql: Sql) {
  return {
    async findPersonByPhone(phone: string): Promise<{ id: string } | undefined> {
      const [row] = await sql<{ id: string }[]>`select id from people where phone = ${phone}`;
      return row;
    },

    /** Saves a text from a member once: Twilio delivers webhooks at least once. */
    async saveInbound(text: InboundText): Promise<void> {
      await sql`
        insert into messages (person_id, phone, direction, body, kind, provider_sid, status, idempotency_key)
        values (${text.personId}, ${text.phone}, 'in', ${text.body}, 'inbound', ${text.sid},
                'received', ${text.key})
        on conflict (idempotency_key) do nothing`;
    },
  };
}

export type Db = ReturnType<typeof createDb>;
