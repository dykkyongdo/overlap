// The agent's queries: the webhook's, then the turn's. Locally DATABASE_URL is the docker
// compose Postgres; in production it comes from Hyperdrive (M6).

import {
  type canSendPass,
  OPEN_PASS_STATUSES,
  type PassStatus,
  type PersonStatus,
  type ReportKind,
  type ReportStep,
} from "@overlap/shared";
import { DRY_RUN, type SmsConfig, sendText } from "@overlap/shared/sms";
import type { Sql } from "postgres";

/** Something a bare yes or no could be answering (design 0001, section 6, "Fast path first"). */
export interface OpenQuestion {
  passId: string;
  /** `offer`: sent, not answered. `follow_up`: "How was it?" sent, no feedback yet. */
  kind: "offer" | "follow_up";
  /** The plan it's about, so the model can tell which one a reply means. */
  title: string;
  startsAt: Date;
  timezone: string;
}

/** The pass workflow listens for feedback this long after the follow-up (workflows.ts, step 6). */
const FEEDBACK_WINDOW = "4 days";

/** Who the agent is talking to: what it needs for the prompt and to scope every tool. */
export interface MemberContext {
  firstName: string;
  city: string;
  timezone: string;
  about: string;
  status: PersonStatus;
}

/** A plan as the model sees it: structured fields only, never raw host text (research 11, 4). */
export interface PlanResult {
  id: string;
  title: string;
  description: string;
  tags: string[];
  venue: string;
  startsAt: Date;
  timezone: string;
}

/** The facts canSendPass needs about a new pass, under its own names. `asked` is the caller's. */
export type PassFacts = Omit<Parameters<typeof canSendPass>[0], "asked">;

/** Plans the model may see in one search, and how much of a description it gets. */
const SEARCH_LIMIT = 10;
const DESCRIPTION_CHARS = 300;

/** One line of the conversation, for the prompt's recent history. */
export interface RecentMessage {
  direction: "in" | "out";
  kind: string;
  body: string;
  createdAt: Date;
}

export interface InboundText {
  personId: string;
  phone: string;
  body: string;
  sid: string;
  /** `in:<MessageSid>`, unique in messages.idempotency_key. */
  key: string;
}

/** Replies are dry runs unless `sms` says live (index.ts reads it from the Worker's env). */
export function createDb(sql: Sql, sms: SmsConfig = DRY_RUN) {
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

    async passStatus(passId: string): Promise<PassStatus | undefined> {
      const [row] = await sql<{ status: PassStatus }[]>`
        select status from passes where id = ${passId}`;
      return row?.status;
    },

    /**
     * The owner's decision, recorded before the workflow hears it, so a second decision finds the
     * pass no longer `suggested`. Only from `suggested`: true if this call made the change. The
     * workflow then writes the same status, as it does without the endpoint.
     */
    async claimPass(passId: string, status: "approved" | "expired"): Promise<boolean> {
      const rows = await sql`
        update passes set status = ${status}, updated_at = now()
        where id = ${passId} and status = 'suggested' returning id`;
      return rows.length > 0;
    },

    /** Undoes claimPass when the signal didn't reach the workflow, so the owner can try again. */
    async unclaimPass(passId: string, status: "approved" | "expired"): Promise<void> {
      await sql`
        update passes set status = 'suggested', updated_at = now()
        where id = ${passId} and status = ${status}`;
    },

    async personStatus(personId: string): Promise<PersonStatus | undefined> {
      const [row] = await sql<{ status: PersonStatus }[]>`
        select status from people where id = ${personId}`;
      return row?.status;
    },

    async openQuestions(personId: string): Promise<OpenQuestion[]> {
      return sql<OpenQuestion[]>`
        select q."passId", q.kind, pl.title, pl.starts_at as "startsAt", pl.timezone
        from (
          select id as "passId", plan_id, 'offer' as kind from passes
          where person_id = ${personId} and status = 'sent'
          union all
          select p.id, p.plan_id, 'follow_up' from passes p
          where p.person_id = ${personId} and p.status = 'accepted' and p.feedback is null
            and exists (select 1 from messages m where m.pass_id = p.id and m.kind = 'follow_up'
                        and m.created_at > now() - ${FEEDBACK_WINDOW}::interval)
        ) q join plans pl on pl.id = q.plan_id
        order by pl.starts_at`;
    },

    /** Passes and requests whose workflows may still be running. */
    async openWork(personId: string): Promise<{ passIds: string[]; requestIds: string[] }> {
      const passes = await sql<{ id: string }[]>`
        select id from passes
        where person_id = ${personId} and status in ${sql(OPEN_PASS_STATUSES)}`;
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

    async memberContext(personId: string): Promise<MemberContext | undefined> {
      const [row] = await sql<MemberContext[]>`
        select first_name as "firstName", city, timezone, about, status
        from people where id = ${personId}`;
      return row;
    },

    /**
     * Live plans in the member's city starting inside [from, to], soonest first, that they
     * haven't had a pass for. Any word of `query` may match; an empty query lists everything in
     * the window. The caller clamps the window.
     *
     * Keep the match in step with queuePassForRequest in packages/workers/src/activities.ts: the
     * same words should find the same plans whether the agent or RequestWorkflow is looking.
     * ponytail: two copies of one expression; move it to a SQL function by migration if it
     * changes more than once.
     */
    async searchPlans(
      personId: string,
      query: string,
      from: Date,
      to: Date,
    ): Promise<PlanResult[]> {
      return sql<PlanResult[]>`
        select pl.id, pl.title, left(pl.description, ${DESCRIPTION_CHARS}) as description,
               pl.tags, pl.venue, pl.starts_at as "startsAt", pl.timezone
        from plans pl join people pe on pe.id = ${personId} and pe.city = pl.city
        where pl.status = 'live' and pl.starts_at >= ${from} and pl.starts_at <= ${to}
          and (${query.trim()} = '' or
               to_tsvector('english', pl.title || ' ' || pl.description || ' ' || array_to_string(pl.tags, ' '))
               @@ replace(plainto_tsquery('english', ${query})::text, '&', '|')::tsquery)
          and not exists (select 1 from passes p where p.person_id = pe.id and p.plan_id = pl.id)
        order by pl.starts_at
        limit ${SEARCH_LIMIT}`;
    },

    /**
     * The facts canSendPass needs for a new pass to this plan. `exceptPassId` is left out of
     * "already has an open pass", so a retried turn can finish the pass it made the first time.
     */
    async passFacts(personId: string, planId: string, exceptPassId?: string): Promise<PassFacts> {
      const [row] = await sql<PassFacts[]>`
        select pe.status as "personStatus",
          (select count(*)::int from passes s where s.person_id = pe.id and not s.asked
             and s.sent_at > now() - interval '7 days') as "passesSentInLast7Days",
          exists (select 1 from passes s where s.person_id = pe.id and s.plan_id = ${planId}
             and s.status in ${sql(OPEN_PASS_STATUSES)}
             and (${exceptPassId ?? null}::uuid is null or s.id <> ${exceptPassId ?? null}::uuid))
            as "hasOpenPassForPlan"
        from people pe where pe.id = ${personId}`;
      if (!row) throw new Error(`no person ${personId}`);
      return row;
    },

    /**
     * A `suggested` pass the member asked for, waiting for a person's approval. True if the row
     * with this id exists afterwards: made now, or by this turn's first run. False if another
     * open pass for the plan got there first (the unique index), so there is nothing to start.
     * `asked` is always true: only the agent calls this, and only when the member asked. Fit is
     * `good` because the model doesn't grade fit; ponytail: take it as a parameter if approval
     * or matching ever reads it.
     */
    async insertPass(pass: {
      id: string;
      personId: string;
      planId: string;
      reason: string;
      textReason: string | null;
      workflowId: string;
    }): Promise<boolean> {
      const rows = await sql`
        insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id, asked)
        values (${pass.id}, ${pass.personId}, ${pass.planId}, ${pass.reason}, ${pass.textReason},
                'good', ${pass.workflowId}, true)
        on conflict do nothing
        returning id`;
      if (rows.length === 1) return true;
      const [mine] = await sql`select 1 from passes where id = ${pass.id}`;
      return mine !== undefined;
    },

    /**
     * An open request, one per member (the partial unique index). Returns the row with this id
     * when it exists (`ours`: made now, or by this turn's first run, even if it has closed since),
     * else the member's other open request with its words, so the caller can say which search
     * carries on. Two inserts racing see the same open request.
     */
    async insertRequest(request: {
      id: string;
      personId: string;
      text: string;
      expiresAt: Date;
      workflowId: string;
    }): Promise<{ id: string; text: string; ours: boolean }> {
      await sql`
        insert into requests (id, person_id, text, expires_at, workflow_id)
        values (${request.id}, ${request.personId}, ${request.text}, ${request.expiresAt},
                ${request.workflowId})
        on conflict do nothing`;
      const [row] = await sql<{ id: string; text: string; ours: boolean }[]>`
        select id, text, id = ${request.id} as ours from requests
        where id = ${request.id} or (person_id = ${request.personId} and status = 'open')
        order by id = ${request.id} desc limit 1`;
      // Only if the other open request closed between the two statements; the turn retries.
      if (!row) throw new Error(`no request for ${request.personId}`);
      return row;
    },

    /**
     * Saves a reply and sends it if live, once per key: a retried turn sends nothing new. A held
     * reply is saved for a person and never sent. Not filtered on status, unlike the workflows'
     * texts, because the turn has already checked it and the one text a stopping member gets is
     * the goodbye.
     */
    async saveReply(reply: {
      personId: string;
      body: string;
      kind: "reply" | "reply_held";
      key: string;
    }): Promise<void> {
      await sendText(sql, sms, { ...reply, held: reply.kind === "reply_held" });
    },

    /**
     * The last `limit` texts in and out, oldest first, leaving out this turn's own texts (by
     * Twilio sid), which the prompt shows separately. Held replies weren't sent, so they're out.
     */
    async recentMessages(
      personId: string,
      excludeSids: string[],
      limit = 10,
    ): Promise<RecentMessage[]> {
      const rows = await sql<RecentMessage[]>`
        select direction, kind, body, created_at as "createdAt" from messages
        where person_id = ${personId} and kind <> 'reply_held'
          and (provider_sid is null or provider_sid <> all(${excludeSids}::text[]))
        order by created_at desc, id desc
        limit ${limit}`;
      return rows.reverse();
    },

    /** A report for a person to read (decisions 0018, 0029), once per text. */
    async saveReport(report: {
      personId: string;
      kind: "felt_unsafe";
      sid: string;
    }): Promise<void> {
      await sql`
        insert into reports (person_id, kind, message_sid)
        values (${report.personId}, ${report.kind}, ${report.sid})
        on conflict (kind, message_sid) do nothing`;
    },

    /**
     * The report this text opened or last moved on, if any: a turn that runs again finds its own
     * work here and doesn't apply the text twice (design 0004, section 5). Only conversations
     * set last_sid, so a "felt unsafe" report from the same text isn't mistaken for one.
     */
    async reportForText(
      personId: string,
      sid: string,
    ): Promise<{ kind: ReportKind; step: ReportStep | null } | undefined> {
      const [row] = await sql<{ kind: ReportKind; step: ReportStep | null }[]>`
        select kind, step from reports
        where person_id = ${personId} and last_sid is not null
          and (message_sid = ${sid} or last_sid = ${sid})
        order by created_at desc limit 1`;
      return row;
    },

    /**
     * The member's open REPORT conversation, while its question is under an hour old. After
     * that their next text is an ordinary one again.
     * ponytail: an hour from when it opened, not from the last question; give `reports` an
     * asked_at if people turn out to answer "who" slowly.
     */
    async openReport(
      personId: string,
    ): Promise<{ id: string; kind: ReportKind; step: ReportStep } | undefined> {
      const [row] = await sql<{ id: string; kind: ReportKind; step: ReportStep }[]>`
        select id, kind, step from reports
        where person_id = ${personId} and step is not null
          and created_at > now() - interval '1 hour'`;
      return row;
    },

    /**
     * Opens a report from the text that said REPORT or BLOCK. An older conversation still open
     * (lapsed, or cut short) is closed as it stands first: it has already reached a person.
     */
    async startReport(report: {
      personId: string;
      kind: ReportKind;
      step: ReportStep | null;
      sid: string;
    }): Promise<string> {
      // Two statements in one transaction: the one-open-conversation index refuses the insert
      // if the close is only a CTE beside it.
      const [row] = await sql.begin(async (tx) => {
        await tx`
          update reports set step = null
          where person_id = ${report.personId} and step is not null`;
        return tx<{ id: string }[]>`
          insert into reports (person_id, kind, step, message_sid, last_sid)
          values (${report.personId}, ${report.kind}, ${report.step}, ${report.sid}, ${report.sid})
          returning id`;
      });
      if (!row) throw new Error(`no report opened for ${report.personId}`);
      return row.id;
    },

    /** One answer applied: the new category and step, and this text as the last one read. */
    async moveReport(
      id: string,
      to: { kind: ReportKind; step: ReportStep | null; details: boolean; sid: string },
    ): Promise<void> {
      await sql`
        update reports
        set kind = ${to.kind}, step = ${to.step}, last_sid = ${to.sid},
            details_sid = case when ${to.details} then ${to.sid} else details_sid end
        where id = ${id}`;
    },

    /** STOP or "felt unsafe" ends an open conversation as it stands; a person still reads it. */
    async closeReports(personId: string): Promise<void> {
      await sql`update reports set step = null where person_id = ${personId} and step is not null`;
    },

    /** The short summary matching reads (design 0001, section 6, `update_preferences`). */
    async setAbout(personId: string, about: string): Promise<void> {
      await sql`update people set about = ${about}, updated_at = now() where id = ${personId}`;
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
