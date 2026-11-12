// Activities: every side effect the workflows need (Postgres now; Twilio later). Temporal retries
// them on failure, so each one is safe to run twice. Texts carry an idempotency key that
// messages.idempotency_key keeps unique, so a retry never texts anyone twice.

import {
  type CanSendPass,
  canSendPass,
  copy,
  type Feedback,
  hasSensitiveWord,
  type PassStatus,
  type PersonStatus,
  type Plan,
  type PlanStatus,
  passWorkflowId,
  type RequestStatus,
} from "@overlap/shared";
import { ApplicationFailure } from "@temporalio/activity";
import type { Sql } from "postgres";

/** What a pass workflow needs to know about its plan. Times are ms: activity results are JSON. */
export interface PassPlan {
  startsAt: number;
  timezone: string;
  status: PlanStatus;
}

export type PassText = "offer" | "youre_in" | "no_worries" | "reminder" | "follow_up" | "thanks";

export type Activities = ReturnType<typeof createActivities>;

/**
 * A pass or request that no longer exists (a deleted member cascades, decision 0021) won't come
 * back, so retrying is pointless: non-retryable, and the workflows end quietly on type "Gone".
 */
const gone = (what: string) => ApplicationFailure.nonRetryable(`no ${what}`, "Gone");

const PASS_TEXTS: Record<PassText, (plan: Plan, reason: string) => string> = {
  offer: (plan, reason) => copy.passOffer(plan, reason),
  youre_in: (plan) => copy.youreIn(plan),
  no_worries: () => copy.noWorries(),
  reminder: (plan) => copy.reminder(plan),
  follow_up: (plan) => copy.followUp(plan),
  thanks: () => copy.thanksForTelling(),
};

/** `sql` must be made with `transform: postgres.camel`, so rows come back as camelCase. */
export function createActivities(sql: Sql) {
  /**
   * Saves an outgoing text. ponytail: dry run only (status dry_run, nothing leaves); Twilio
   * sending comes with the deploy (M6). Skips anyone who isn't active, so STOP always wins.
   */
  async function text(personId: string, kind: string, body: string, key: string, passId?: string) {
    await sql`
      insert into messages (person_id, phone, direction, body, kind, pass_id, status, idempotency_key)
      select id, phone, 'out', ${body}, ${kind}, ${passId ?? null}, 'dry_run', ${key}
      from people where id = ${personId} and status = 'active'
      on conflict (idempotency_key) do nothing`;
  }

  return {
    async getPassPlan(passId: string): Promise<PassPlan> {
      const [row] = await sql<{ startsAt: Date; timezone: string; status: PlanStatus }[]>`
        select pl.starts_at, pl.timezone, pl.status
        from passes p join plans pl on pl.id = p.plan_id where p.id = ${passId}`;
      if (!row) throw gone(`pass ${passId}`);
      return { startsAt: row.startsAt.getTime(), timezone: row.timezone, status: row.status };
    },

    async canSend(passId: string): Promise<CanSendPass> {
      // Only unasked passes count toward the weekly limit (0022, 0029).
      const [row] = await sql<{ personStatus: PersonStatus; sent: number; asked: boolean }[]>`
        select pe.status as person_status, p.asked,
          (select count(*)::int from passes s
           where s.person_id = pe.id and not s.asked
             and s.sent_at > now() - interval '7 days') as sent
        from passes p join people pe on pe.id = p.person_id where p.id = ${passId}`;
      if (!row) throw gone(`pass ${passId}`);
      // This pass is the open one for its plan, and the unique index allows no other.
      return canSendPass({
        personStatus: row.personStatus,
        passesSentInLast7Days: row.sent,
        hasOpenPassForPlan: false,
        asked: row.asked,
      });
    },

    async setPassStatus(passId: string, status: PassStatus): Promise<void> {
      await sql`
        update passes set status = ${status}, updated_at = now(),
          sent_at = case when ${status} = 'sent' then now() else sent_at end,
          answered_at = case when ${status} in ('accepted', 'declined') then now() else answered_at end
        where id = ${passId}`;
    },

    async sendPassText(passId: string, kind: PassText): Promise<void> {
      const [row] = await sql<(Plan & { personId: string; reason: string })[]>`
        select pl.*, p.person_id, coalesce(p.text_reason, p.reason) as reason
        from passes p join plans pl on pl.id = p.plan_id where p.id = ${passId}`;
      if (!row) throw gone(`pass ${passId}`);
      await text(
        row.personId,
        kind,
        PASS_TEXTS[kind](row, row.reason),
        `pass:${passId}:${kind}`,
        passId,
      );
    },

    async recordFeedback(
      passId: string,
      feedback: Feedback,
      note: string | null,
      seeAgain: boolean | null,
    ): Promise<void> {
      await sql`
        update passes
        set feedback = ${feedback}, feedback_note = ${note}, see_again = ${seeAgain}, updated_at = now()
        where id = ${passId}`;
    },

    async getRequest(requestId: string): Promise<{ expiresAt: number }> {
      const [row] = await sql<{ expiresAt: Date }[]>`
        select expires_at from requests where id = ${requestId}`;
      if (!row) throw gone(`request ${requestId}`);
      return { expiresAt: row.expiresAt.getTime() };
    },

    /**
     * Finds the soonest live plan in the member's city, before the request expires, that they
     * haven't been offered, and queues a pass for it with the given id. True if the pass exists.
     * ponytail: matches any word of the request against the plan's text (Postgres full-text,
     * OR'd). The agent's Claude search (M4) does the real matching.
     */
    async queuePassForRequest(requestId: string, passId: string): Promise<boolean> {
      const [req] = await sql<
        { text: string }[]
      >`select text from requests where id = ${requestId}`;
      if (!req) throw gone(`request ${requestId}`);
      // Their words go on the pass page; the text says nothing sensitive (decision 0030).
      const reason = copy.reasonFromRequest(req.text);
      const textReason = hasSensitiveWord(reason) ? copy.reasonKeptLooking() : null;
      await sql`
        with r as (
          select r.person_id, r.text, r.expires_at, pe.city
          from requests r join people pe on pe.id = r.person_id
          where r.id = ${requestId} and r.status = 'open'
        ), pick as (
          select pl.id from plans pl, r
          where pl.status = 'live' and pl.city = r.city
            and pl.starts_at > now() and pl.starts_at <= r.expires_at
            -- Keep in step with searchPlans in packages/agent/src/db.ts.
            and to_tsvector('english', pl.title || ' ' || pl.description || ' ' || array_to_string(pl.tags, ' '))
                @@ replace(plainto_tsquery('english', r.text)::text, '&', '|')::tsquery
            and not exists (select 1 from passes p where p.person_id = r.person_id and p.plan_id = pl.id)
          order by pl.starts_at limit 1
        )
        insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id, asked)
        select ${passId}, r.person_id, pick.id, ${reason}, ${textReason}, 'maybe', ${passWorkflowId(passId)}, true
        from r, pick
        on conflict do nothing`;
      const [row] = await sql`select 1 from passes where id = ${passId}`;
      return row !== undefined;
    },

    async setRequestStatus(requestId: string, status: RequestStatus): Promise<void> {
      await sql`update requests set status = ${status} where id = ${requestId}`;
    },

    async sendRequestExpired(requestId: string): Promise<void> {
      const [row] = await sql<{ personId: string }[]>`
        select person_id from requests where id = ${requestId}`;
      if (!row) throw gone(`request ${requestId}`);
      await text(
        row.personId,
        "request_expired",
        copy.requestExpired("that"),
        `request:${requestId}:expired`,
      );
    },
  };
}
