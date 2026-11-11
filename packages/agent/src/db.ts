// The agent's queries: the webhook's two, then the turn's. Locally DATABASE_URL is the docker
// compose Postgres; in production it comes from Hyperdrive (M6).

import type { PersonStatus } from "@overlap/shared";
import type { Sql } from "postgres";

/** Something a bare yes or no could be answering (design 0001, section 6, "Fast path first"). */
export interface OpenQuestion {
  passId: string;
  /** `offer`: sent, not answered. `follow_up`: "How was it?" sent, no feedback yet. */
  kind: "offer" | "follow_up";
}

/** The pass workflow listens for feedback this long after the follow-up (workflows.ts, step 6). */
const FEEDBACK_WINDOW = "4 days";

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

    async personStatus(personId: string): Promise<PersonStatus | undefined> {
      const [row] = await sql<{ status: PersonStatus }[]>`
        select status from people where id = ${personId}`;
      return row?.status;
    },

    async openQuestions(personId: string): Promise<OpenQuestion[]> {
      return sql<OpenQuestion[]>`
        select id as "passId", 'offer' as kind from passes
        where person_id = ${personId} and status = 'sent'
        union all
        select p.id, 'follow_up' from passes p
        where p.person_id = ${personId} and p.status = 'accepted' and p.feedback is null
          and exists (select 1 from messages m where m.pass_id = p.id and m.kind = 'follow_up'
                      and m.created_at > now() - ${FEEDBACK_WINDOW}::interval)`;
    },

    /** Passes and requests whose workflows may still be running. */
    async openWork(personId: string): Promise<{ passIds: string[]; requestIds: string[] }> {
      const passes = await sql<{ id: string }[]>`
        select id from passes
        where person_id = ${personId} and status in ('suggested', 'approved', 'sent', 'accepted')`;
      const requests = await sql<{ id: string }[]>`
        select id from requests where person_id = ${personId} and status = 'open'`;
      return { passIds: passes.map((p) => p.id), requestIds: requests.map((r) => r.id) };
    },

    async setStopped(personId: string): Promise<void> {
      await sql`update people set status = 'stopped', updated_at = now() where id = ${personId}`;
    },

    /**
     * After their workflows are cancelled: an unanswered pass expires and an open request is
     * cancelled. An accepted pass stays accepted: they said yes, and it still counts.
     */
    async closeOpenWork(personId: string): Promise<void> {
      await sql`
        update passes set status = 'expired', updated_at = now()
        where person_id = ${personId} and status in ('suggested', 'approved', 'sent')`;
      await sql`
        update requests set status = 'cancelled'
        where person_id = ${personId} and status = 'open'`;
    },

    /** START: only a stopped member comes back. */
    async restart(personId: string): Promise<void> {
      await sql`
        update people set status = 'active', updated_at = now()
        where id = ${personId} and status = 'stopped'`;
    },
  };
}

export type Db = ReturnType<typeof createDb>;
