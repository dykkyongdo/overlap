// The agent's queries: the webhook's, then the turn's. Locally DATABASE_URL is the docker
// compose Postgres; in production it comes from Hyperdrive (M6).

import {
  type canSendPass,
  copy,
  type Feedback,
  type IntroducedTo,
  type IntroSide,
  type IntroStatus,
  MAX_PASSES_PER_WEEK,
  OPEN_PASS_STATUSES,
  type PassStatus,
  type PersonStatus,
  type PlanStatus,
  type ReportKind,
  type ReportStep,
  type SeriesStatus,
  type SignUp,
  type SourceKind,
  type SourceStatus,
  sessionTimes,
} from "@overlap/shared";
import { DRY_RUN, type SmsConfig, sendAlert, sendText } from "@overlap/shared/sms";
import type { Sql } from "postgres";

/** Something a bare yes or no could be answering (design 0001, section 6, "Fast path first"). */
export interface OpenQuestion {
  passId: string;
  planId: string;
  /**
   * `offer`: sent, not answered. `follow_up`: "How was it?" sent, no feedback yet. `greeter`:
   * asked to greet a hosted session, until "still in?" goes out. `still_in`: asked "still in?",
   * until the call (design 0006, section 6).
   */
  kind: "offer" | "follow_up" | "greeter" | "still_in";
  /** The plan it's about, so the model can tell which one a reply means. */
  title: string;
  startsAt: Date;
  timezone: string;
}

/** One option in a list sent at once, and where it stands. */
export interface OptionPass {
  id: string;
  optionNo: number;
  status: PassStatus;
}

/** An introduction they were asked about and haven't answered (design 0004, section 8). */
export interface OpenIntro {
  introId: string;
  side: IntroSide;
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

/** A plan a member starts by text (design 0006, section 8). */
export interface ProposedPlan {
  id: string;
  hostId: string;
  title: string;
  city: string;
  timezone: string;
  venue: string;
  meetPoint: string;
  startsAt: Date;
  capacity: number | null;
}

/** A standing ask as the model sees it: "tell me when there's a climbing night". */
export interface StandingAsk {
  id: string;
  words: string;
}

/** Their answer about the last plan they went to, for a reason that uses it (decision 0035). */
export interface LastPlan {
  title: string;
  startsAt: Date;
  timezone: string;
  feedback: Feedback;
  /** Their own words, if they said more than the answer. */
  note: string | null;
}

/**
 * A plan as the forwarded link shows it (decision 0035, item 4): its facts only. No reason, no
 * name and no count, so nothing in it says anything about the member who sent it.
 */
export interface SharedPlan {
  title: string;
  startsAt: Date;
  timezone: string;
  venue: string;
  /** The listing, for a plan from a source; null for one a person typed in. */
  url: string | null;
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
  /** It may answer them at once (SQL offerable_at_once); otherwise it waits for a person. */
  offerable: boolean;
}

/** A coming plan the member holds a pass to, and whether anyone may be introduced there. */
export interface CompanyPlan {
  id: string;
  title: string;
  venue: string;
  startsAt: Date;
  timezone: string;
  /** Someone may be introduced: never who, and never how many (rule 1). */
  someone: boolean;
}

/** A coming plan the member said yes to, which they can still say they can't make. */
export interface ComingYes {
  passId: string;
  planId: string;
  title: string;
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

/** A reply held for a person (decision 0020), and what they did with it. */
export const HELD = {
  held: "reply_held",
  sent: "reply_held_sent",
  discarded: "reply_held_discarded",
} as const;

export interface HeldReply {
  personId: string;
  body: string;
  kind: (typeof HELD)[keyof typeof HELD];
  /** The member now, not when it was held. */
  status: PersonStatus;
  timezone: string;
}

export type ResolveResult =
  | "blocked"
  | "no report"
  | "same person"
  | "no such person or plan"
  | "already handled"
  | "already resolved";

/** What waits for a person (GET /admin/inbox). */
export interface Inbox {
  reports: {
    id: string;
    kind: ReportKind;
    step: ReportStep | null;
    createdAt: Date;
    personId: string | null;
    firstName: string | null;
    aboutPersonId: string | null;
  }[];
  /** Introductions the agent proposed, waiting for a person to approve (rule 2). */
  intros: {
    id: string;
    askerName: string;
    otherName: string;
    title: string;
    startsAt: Date;
    timezone: string;
    createdAt: Date;
  }[];
  held: {
    id: string;
    personId: string;
    firstName: string;
    body: string;
    createdAt: Date;
    /** What it answers: the member's own texts from the hour before it, oldest first. */
    texts: string[];
  }[];
  /** Suggested passes, the soonest plan first and each plan's together, for "approve all". */
  passes: {
    id: string;
    planId: string;
    firstName: string;
    /** They came to the series' last session (MatchWorkflow, design 0006, section 7). */
    cameLastTime: boolean;
    title: string;
    startsAt: Date;
    timezone: string;
    reason: string;
    textReason: string | null;
    asked: boolean;
    createdAt: Date;
  }[];
  /**
   * The daily read (decision 0036; design 0005, section 6): each plan that went out at once in
   * the last day on its source's approval alone, so no person had read it before it went.
   */
  offered: {
    id: string;
    title: string;
    venue: string;
    startsAt: Date;
    timezone: string;
    sourceUrl: string | null;
    offAt: Date | null;
    sourceId: string;
    sourceName: string;
    sourceStatus: SourceStatus;
    /** Members it went to as an option, and how many of them said yes. */
    offers: number;
    yes: number;
  }[];
}

/** One report, for the person deciding who it is about (GET /admin/reports/:id). */
export interface ReportDetail {
  report: {
    id: string;
    kind: ReportKind;
    step: ReportStep | null;
    createdAt: Date;
    handledAt: Date | null;
    personId: string | null;
    firstName: string | null;
    aboutPersonId: string | null;
    planId: string | null;
    /** The text that opened it, and the one that says who: both are in `texts`, by sid. */
    messageSid: string;
    detailsSid: string | null;
    /** Reports this member has made, this one included. */
    reportsMade: number;
  };
  texts: {
    direction: "in" | "out";
    kind: string;
    body: string;
    sid: string | null;
    createdAt: Date;
  }[];
  /** Plans the reporter said yes to in the 30 days before, with who else said yes. */
  plans: {
    id: string;
    title: string;
    startsAt: Date;
    timezone: string;
    attendees: { id: string; firstName: string; reportsAbout: number }[];
  }[];
}

/** A feed or calendar, as the Sources page lists it (design 0005, section 5). */
export interface SourceRow {
  id: string;
  name: string;
  url: string;
  city: string;
  timezone: string;
  status: SourceStatus;
  approvedAt: Date | null;
  lastFetchedAt: Date | null;
  lastError: string | null;
  /** Its plans still to come and not switched off. */
  comingPlans: number;
}

/** A coming plan, as the owner lists them. No member's words are here. */
export interface CataloguePlan {
  id: string;
  title: string;
  venue: string;
  startsAt: Date;
  timezone: string;
  sourceUrl: string | null;
  status: PlanStatus;
  /** A person looked at this plan. Null for an imported one nobody has. */
  approvedAt: Date | null;
  offAt: Date | null;
}

/** One of overlap's weekly plans, as the Series page lists it (design 0006, section 5). */
export interface SeriesRow {
  id: string;
  title: string;
  city: string;
  timezone: string;
  venue: string;
  meetPoint: string;
  /** 0 is Sunday. */
  weekday: number;
  /** Local, "18:30". */
  startsAt: string;
  minutes: number;
  capacity: number;
  status: SeriesStatus;
  /** Its next session still to come and not switched off, once the import has made it. */
  nextSession: Date | null;
}

export type NewSeries = Omit<SeriesRow, "id" | "status" | "nextSession"> & {
  description: string;
  tags: string[];
};

/** A plan a person types in (0036, limit 2: never a source, approved by itself). */
export interface NewPlan {
  title: string;
  description: string;
  tags: string[];
  city: string;
  timezone: string;
  venue: string;
  meetPoint: string;
  startsAt: Date;
  endsAt: Date | null;
  capacity: number | null;
  priceCents: number | null;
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

    /** `approved` once a person has said yes and the workflow hasn't sent the offers yet. */
    async introStatus(introId: string): Promise<IntroStatus | "approved" | undefined> {
      const [row] = await sql<{ status: IntroStatus | "approved" }[]>`
        select case when status = 'suggested' and approved_at is not null then 'approved'
                    else status end as status
        from intros where id = ${introId}`;
      return row?.status;
    },

    /**
     * The owner's decision on an introduction, recorded before the workflow hears it, as
     * claimPass does: only from `suggested` and undecided, so of two quick calls one wins.
     * An approval is a time, not a status: the workflow sets `offered` when the texts go.
     */
    async claimIntro(introId: string, action: "approve" | "reject"): Promise<boolean> {
      const rows =
        action === "approve"
          ? await sql`
              update intros set approved_at = now(), updated_at = now()
              where id = ${introId} and status = 'suggested' and approved_at is null returning id`
          : await sql`
              update intros set status = 'rejected', updated_at = now()
              where id = ${introId} and status = 'suggested' and approved_at is null returning id`;
      return rows.length > 0;
    },

    /** Undoes claimIntro when the signal didn't reach the workflow. */
    async unclaimIntro(introId: string, action: "approve" | "reject"): Promise<void> {
      if (action === "approve") {
        await sql`
          update intros set approved_at = null, updated_at = now()
          where id = ${introId} and status = 'suggested'`;
      } else {
        await sql`
          update intros set status = 'suggested', updated_at = now()
          where id = ${introId} and status = 'rejected'`;
      }
    },

    async personStatus(personId: string): Promise<PersonStatus | undefined> {
      const [row] = await sql<{ status: PersonStatus }[]>`
        select status from people where id = ${personId}`;
      return row?.status;
    },

    async openQuestions(personId: string, now = new Date()): Promise<OpenQuestion[]> {
      const open = await sql<OpenQuestion[]>`
        select q."passId", pl.id as "planId", q.kind, pl.title, pl.starts_at as "startsAt",
               pl.timezone
        from (
          select id as "passId", plan_id, 'offer' as kind from passes
          where person_id = ${personId} and status = 'sent'
          union all
          select p.id, p.plan_id, 'follow_up' from passes p
          where p.person_id = ${personId} and p.status = 'accepted' and p.feedback is null
            and exists (select 1 from messages m where m.pass_id = p.id and m.kind = 'follow_up'
                        and m.created_at > now() - ${FEEDBACK_WINDOW}::interval)
          union all
          select id, plan_id, 'greeter' from passes
          where person_id = ${personId} and status = 'accepted' and greeter = 'asked'
            and still_in_asked_at is null
          union all
          select id, plan_id, 'still_in' from passes
          where person_id = ${personId} and status = 'accepted' and still_in is null
            and still_in_asked_at is not null
        ) q join plans pl on pl.id = q.plan_id
        where q.kind in ('offer', 'follow_up') or (pl.status = 'live' and pl.starts_at > ${now})
        order by pl.starts_at`;
      // The session stops hearing "still in?" answers at the call; after it, a no is the model's.
      return open.filter(
        (q) => q.kind !== "still_in" || now < sessionTimes(q.startsAt, q.timezone).callAt,
      );
    },

    /** Whether someone other than this pass already said yes to greeting this session. */
    async greeterTaken(planId: string, passId: string): Promise<boolean> {
      const [row] = await sql<{ taken: boolean }[]>`
        select exists (select 1 from passes where plan_id = ${planId} and id <> ${passId}
                       and greeter = 'yes' and status = 'accepted') as taken`;
      return row?.taken ?? false;
    },

    /** The introductions this member was asked about and hasn't answered, soonest plan first. */
    async openIntros(personId: string): Promise<OpenIntro[]> {
      return sql<OpenIntro[]>`
        select i.id as "introId",
               case when i.asker_id = ${personId} then 'asker' else 'other' end as side,
               pl.title, pl.starts_at as "startsAt", pl.timezone
        from intros i join plans pl on pl.id = i.plan_id
        where i.status = 'offered'
          and ((i.asker_id = ${personId} and i.asker_yes is null)
            or (i.other_id = ${personId} and i.other_yes is null))
        order by pl.starts_at, i.id`;
    },

    /**
     * Their answer, kept once the workflow has it, so the question is no longer open for them.
     * The workflow decides on what it was signalled and writes both answers again at the end.
     */
    async saveIntroAnswer(introId: string, side: IntroSide, yes: boolean): Promise<void> {
      await sql`
        update intros set
          asker_yes = case when ${side} = 'asker' then coalesce(asker_yes, ${yes}) else asker_yes end,
          other_yes = case when ${side} = 'other' then coalesce(other_yes, ${yes}) else other_yes end
        where id = ${introId} and status = 'offered'`;
    },

    /**
     * Who overlap introduced this report's member to in the 30 days before they opened it,
     * newest first: the people the "who" question can offer by first name (design 0004,
     * section 5). Fixed by the report's own time, so the numbers mean the same people when
     * the answer arrives. ponytail: the newest three, to keep the question to one text.
     * ponytail: `updated_at` stands in for "introduced at", which holds only while nothing
     * writes an `introduced` row again; the first such write needs an `introduced_at` column.
     */
    async introducedTo(reportId: string): Promise<IntroducedTo[]> {
      return sql<IntroducedTo[]>`
        select o.id as "personId", pl.id as "planId", o.first_name as "firstName",
               pl.venue, pl.starts_at as "startsAt", pl.timezone
        from reports r
        join intros i on i.status = 'introduced' and r.person_id in (i.asker_id, i.other_id)
          and i.updated_at between r.created_at - interval '30 days' and r.created_at
        join people o
          on o.id = case when i.asker_id = r.person_id then i.other_id else i.asker_id end
        join plans pl on pl.id = i.plan_id
        where r.id = ${reportId}
        order by i.updated_at desc, i.id
        limit 3`;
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
     * After their workflows are cancelled: an unanswered pass expires, an open request is
     * cancelled and their standing asks are dropped. An accepted pass stays accepted: they said
     * yes, and it still counts.
     */
    async closeOpenWork(personId: string): Promise<void> {
      await sql`
        update passes set status = 'expired', updated_at = now()
        where person_id = ${personId} and status in ('suggested', 'approved', 'sent')`;
      await sql`
        update requests set status = 'cancelled'
        where person_id = ${personId} and status = 'open'`;
      // STOP ends every standing ask (decision 0035); START doesn't bring them back.
      await sql`
        update standing_asks set status = 'dropped'
        where person_id = ${personId} and status = 'active'`;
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
     * The match, and the block check, are the SQL function plans_for, which RequestWorkflow's
     * queuePassForRequest reads too: the same words find the same plans for both.
     */
    async searchPlans(
      personId: string,
      query: string,
      from: Date,
      to: Date,
    ): Promise<PlanResult[]> {
      return sql<PlanResult[]>`
        select pl.id, pl.title, left(pl.description, ${DESCRIPTION_CHARS}) as description,
               pl.tags, pl.venue, pl.starts_at as "startsAt", pl.timezone,
               offerable_at_once(pl) as offerable
        from plans_for(${personId}, ${query}, ${from}, ${to}) pl
        order by pl.starts_at
        limit ${SEARCH_LIMIT}`;
    },

    /**
     * The coming plans this member holds a pass to that they were sent or said yes to, soonest
     * first, each with whether anyone may be introduced there. The rule is the SQL function
     * company_for (design 0004, section 8). Nothing about the other member leaves this query.
     */
    async companyPlans(personId: string, now: Date): Promise<CompanyPlan[]> {
      return sql<CompanyPlan[]>`
        select pl.id, pl.title, pl.venue, pl.starts_at as "startsAt", pl.timezone,
          exists (select 1 from company_for(${personId}, pl.id, ${now}, ${MAX_PASSES_PER_WEEK}))
            as someone
        from passes p join plans pl on pl.id = p.plan_id
        where p.person_id = ${personId} and p.status in ('sent', 'accepted')
          and pl.status = 'live' and pl.starts_at > ${now}
        order by pl.starts_at
        limit ${SEARCH_LIMIT}`;
    },

    /** The coming plans this member said yes to, soonest first (design 0006, section 6). */
    async comingYeses(personId: string, now: Date): Promise<ComingYes[]> {
      return sql<ComingYes[]>`
        select p.id as "passId", pl.id as "planId", pl.title, pl.starts_at as "startsAt",
               pl.timezone
        from passes p join plans pl on pl.id = p.plan_id
        where p.person_id = ${personId} and p.status = 'accepted'
          and pl.status = 'live' and pl.starts_at > ${now}
        order by pl.starts_at
        limit ${SEARCH_LIMIT}`;
    },

    /** Their yes taken back. False if the pass wasn't theirs and accepted. */
    async cantMakeIt(passId: string, personId: string): Promise<boolean> {
      const rows = await sql`
        update passes set status = 'cant_make_it', updated_at = now()
        where id = ${passId} and person_id = ${personId} and status = 'accepted'`;
      return rows.count > 0;
    },

    /**
     * Proposes an introduction at this plan between the member and someone company_for allows,
     * for a person to approve. The server picks who: the model never learns which member it is.
     * Neither of the two may already have an introduction for this plan that is still waiting,
     * so nobody is asked about two people at once. True if the row with this id is waiting, made
     * now or by this turn's first run.
     * ponytail: takes the first member found; choosing by fit waits for more than a few members.
     */
    async insertIntro(intro: {
      id: string;
      personId: string;
      planId: string;
      workflowId: string;
      now: Date;
    }): Promise<boolean> {
      // One writer per plan at a time: without the lock two askers could both pass the "isn't
      // already waiting" check and both be given the same member.
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtextextended(${intro.planId}, 0))`;
        await tx`
          insert into intros (id, plan_id, asker_id, other_id, workflow_id)
          select ${intro.id}, ${intro.planId}, ${intro.personId}, c.id, ${intro.workflowId}
          from company_for(${intro.personId}, ${intro.planId}, ${intro.now}, ${MAX_PASSES_PER_WEEK}) c
          where not exists (
            select 1 from intros i
            where i.plan_id = ${intro.planId} and i.status in ('suggested', 'offered')
              and (${intro.personId} in (i.asker_id, i.other_id) or c.id in (i.asker_id, i.other_id)))
          order by c.id
          limit 1
          on conflict do nothing`;
      });
      // Still waiting: a very late retry of a turn whose introduction already ended says no.
      const [mine] = await sql`
        select 1 from intros where id = ${intro.id} and status in ('suggested', 'offered')`;
      return mine !== undefined;
    },

    /**
     * Which of these plans may go to this member at once right now: still in plans_for (live,
     * not switched off, not blocked, not already theirs, within their limits) and offerable at
     * once. Read again when the options are written, not taken from the turn's search.
     */
    async offerableNow(personId: string, planIds: string[]): Promise<string[]> {
      if (planIds.length === 0) return [];
      const rows = await sql<{ id: string }[]>`
        select pl.id from plans_for(${personId}, '', now(), 'infinity') pl
        where pl.id in ${sql(planIds)} and offerable_at_once(pl)`;
      return rows.map((r) => r.id);
    },

    /**
     * The newest list of options sent to this member (design 0005, section 6): the passes with
     * an option number that share the latest such sent_at, whatever their status now. Empty if
     * they have texted since it went out, leaving out this turn's own texts (by Twilio sid), or if
     * one of this turn's texts came before it: a digit is a pick only as the next thing they say
     * after the list, never one sent while the agent was still writing it.
     */
    async optionList(personId: string, turnSids: string[]): Promise<OptionPass[]> {
      return sql<OptionPass[]>`
        with list as (
          select id, option_no, status, sent_at from passes
          where person_id = ${personId} and option_no is not null
            and sent_at = (select max(sent_at) from passes
                           where person_id = ${personId} and option_no is not null)
        )
        select id, option_no as "optionNo", status from list
        where not exists (
          select 1 from messages m
          where m.person_id = ${personId} and m.direction = 'in'
            and case when m.provider_sid = any(${turnSids}::text[])
                     then m.created_at <= list.sent_at -- this turn's text, sent before the list
                     else m.created_at > list.sent_at  -- another text, sent since the list
                end)
        order by option_no`;
    },

    /** The options not picked: they end quietly, after their workflows are cancelled. */
    async expireOptions(personId: string, passIds: string[]): Promise<void> {
      if (passIds.length === 0) return;
      await sql`
        update passes set status = 'expired', updated_at = now()
        where person_id = ${personId} and id in ${sql(passIds)} and status = 'sent'`;
    },

    /**
     * Undoes the options a failed offer_options wrote, so no pass stays open that was never
     * texted, and the plans can be found again when the turn runs again.
     */
    async deleteOptions(personId: string, passIds: string[]): Promise<void> {
      if (passIds.length === 0) return;
      await sql`
        delete from passes
        where person_id = ${personId} and id in ${sql(passIds)} and status = 'sent'`;
    },

    /**
     * Times a list of options by its text: the moment that text's row was saved, just before
     * Twilio sends it, on Postgres's clock like the replies it is compared with (optionList).
     * Taken from the row, so a turn that runs again keeps the first time.
     */
    async timeOptions(personId: string, passIds: string[], textKey: string): Promise<void> {
      if (passIds.length === 0) return;
      await sql`
        update passes p set sent_at = m.created_at, updated_at = now()
        from messages m
        where m.idempotency_key = ${textKey}
          and p.person_id = ${personId} and p.id in ${sql(passIds)}`;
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
            as "hasOpenPassForPlan",
          blocked_at_plan(pe.id, ${planId}) as "blockedAtPlan"
        from people pe where pe.id = ${personId}`;
      if (!row) throw new Error(`no person ${personId}`);
      return row;
    },

    /**
     * A `suggested` pass the member asked for, waiting for a person's approval; or, with
     * `option`, an option already `sent` in the turn's own text (design 0005, section 6).
     * True if the row with this id exists afterwards: made now, or by this turn's first run.
     * False if another open pass for the plan got there first (the unique index), so there is
     * nothing to start. `asked` is always true: only the agent calls this, and only when the
     * member asked. Fit is `good` because the model doesn't grade fit; ponytail: take it as a
     * parameter if approval or matching ever reads it.
     */
    async insertPass(pass: {
      id: string;
      personId: string;
      planId: string;
      reason: string;
      textReason: string | null;
      workflowId: string;
      /** An option: its number in the text, and the text's time, shared by its whole list. */
      option?: { no: number; sentAt: Date };
    }): Promise<boolean> {
      const o = pass.option;
      const rows = await sql`
        insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id, asked,
                            status, sent_at, option_no)
        values (${pass.id}, ${pass.personId}, ${pass.planId}, ${pass.reason}, ${pass.textReason},
                'good', ${pass.workflowId}, true, ${o ? "sent" : "suggested"},
                ${o?.sentAt ?? null}, ${o?.no ?? null})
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
     * Their answer about their latest plan that has one (design 0005, section 8). "Didn't make it"
     * says nothing about how a plan went, so it doesn't hide an older answer that does.
     */
    async lastPlan(personId: string): Promise<LastPlan | undefined> {
      const [row] = await sql<LastPlan[]>`
        select pl.title, pl.starts_at as "startsAt", pl.timezone, pa.feedback,
               pa.feedback_note as note
        from passes pa join plans pl on pl.id = pa.plan_id
        where pa.person_id = ${personId} and pa.feedback is not null
          and pa.feedback <> 'didnt_make_it'
        order by pl.starts_at desc, pa.id limit 1`;
      return row;
    },

    /**
     * The plan behind a forwarded link: undefined unless the pass is accepted, "over" once the
     * plan is done, cancelled, switched off or past. The 3 hours must match finishPassedPlans
     * (packages/workers/src/activities.ts); change both together. A member who says STOP after a
     * yes has the pass expired (closeOpenWork), so a link they forwarded is a 404, not "over":
     * the safer answer, as it says nothing about them.
     */
    async sharedPlan(token: string): Promise<SharedPlan | "over" | undefined> {
      const [row] = await sql<(SharedPlan & { over: boolean })[]>`
        select pl.title, pl.starts_at as "startsAt", pl.timezone, pl.venue,
               pl.source_url as url,
               (pl.status <> 'live' or pl.off_at is not null
                or coalesce(pl.ends_at, pl.starts_at + interval '3 hours') < now()) as over
        from passes pa join plans pl on pl.id = pa.plan_id
        where pa.share_token = ${token} and pa.status = 'accepted'`;
      if (!row) return undefined;
      const { over, ...plan } = row;
      return over ? "over" : plan;
    },

    /** Their active standing asks (design 0005, section 7), oldest first. */
    async standingAsks(personId: string): Promise<StandingAsk[]> {
      return sql<StandingAsk[]>`
        select id, words from standing_asks
        where person_id = ${personId} and status = 'active'
        order by created_at, id`;
    },

    /**
     * Keeps a standing ask, once per id: a retried turn writes nothing new, and one dropped earlier
     * in the same turn is active again. The caller checks the limit of 3 first; the table's
     * trigger refuses a fourth however it gets here.
     */
    async keepStandingAsk(ask: { id: string; personId: string; words: string }): Promise<void> {
      await sql`
        insert into standing_asks (id, person_id, words)
        values (${ask.id}, ${ask.personId}, ${ask.words})
        on conflict (id) do update set status = 'active'`;
    },

    /** Drops one of their active standing asks. False if it isn't one. */
    async dropStandingAsk(personId: string, id: string): Promise<boolean> {
      const rows = await sql`
        update standing_asks set status = 'dropped'
        where id = ${id} and person_id = ${personId} and status = 'active'
        returning id`;
      return rows.length === 1;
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
      /** Skip anyone who isn't `active`: for a text sent later than the turn that wrote it. */
      activeOnly?: boolean;
    }): Promise<void> {
      await sendText(sql, sms, { ...reply, held: reply.kind === "reply_held" });
    },

    /**
     * A text to the owner's phone, once per key (sms.ts, sendAlert). False if OWNER_ALERT_TO
     * isn't set, so the caller can say nobody was texted.
     */
    async alertOwner(alert: { body: string; key: string }): Promise<boolean> {
      return sendAlert(sql, sms, alert);
    },

    /**
     * The last `limit` texts in and out, oldest first, leaving out this turn's own texts (by
     * Twilio sid), which the prompt shows separately. Held replies weren't sent, so they're out, whatever a
     * person did with them since (one that was sent is in here as its own `reply`).
     */
    async recentMessages(
      personId: string,
      excludeSids: string[],
      limit = 10,
    ): Promise<RecentMessage[]> {
      const rows = await sql<RecentMessage[]>`
        select direction, kind, body, created_at as "createdAt" from messages
        where person_id = ${personId} and kind not in ${sql(Object.values(HELD))}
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
    ): Promise<{ id: string; kind: ReportKind; step: ReportStep | null } | undefined> {
      const [row] = await sql<{ id: string; kind: ReportKind; step: ReportStep | null }[]>`
        select id, kind, step from reports
        where person_id = ${personId} and last_sid is not null
          and (message_sid = ${sid} or last_sid = ${sid})
        order by created_at desc limit 1`;
      return row;
    },

    /**
     * The member's open REPORT conversation, for an hour after its question was asked. After
     * that their next text is an ordinary one again.
     */
    async openReport(
      personId: string,
    ): Promise<{ id: string; kind: ReportKind; step: ReportStep } | undefined> {
      const [row] = await sql<{ id: string; kind: ReportKind; step: ReportStep }[]>`
        select id, kind, step from reports
        where person_id = ${personId} and step is not null
          and asked_at > now() - interval '1 hour'`;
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

    /**
     * One answer applied: the new category and step, and this text as the last one read. The
     * hour for the next question starts now.
     */
    async moveReport(
      id: string,
      to: { kind: ReportKind; step: ReportStep | null; details: boolean; sid: string },
    ): Promise<void> {
      await sql`
        update reports
        set kind = ${to.kind}, step = ${to.step}, last_sid = ${to.sid}, asked_at = now(),
            details_sid = case when ${to.details} then ${to.sid} else details_sid end
        where id = ${id}`;
    },

    /** STOP or "felt unsafe" ends an open conversation as it stands; a person still reads it. */
    async closeReports(personId: string): Promise<void> {
      await sql`update reports set step = null where person_id = ${personId} and step is not null`;
    },

    // Sign-up (signup.ts; design 0004, section 7).

    /**
     * Saves a pending member with the consent they ticked, or updates one who signed up before
     * and hasn't confirmed. Returns their id, or null when the number already belongs to a
     * member or to someone who stopped: that row is left exactly as it is.
     * The latest answers win, and the consent is recorded again: the number's owner can then
     * correct an entry, their own or one someone else made (design 0004, section 7).
     * ponytail: Vancouver is the only city (design 0003), so city and time zone are fixed here.
     */
    async signUp(form: SignUp, now: Date): Promise<string | null> {
      const [row] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone, about, status, consent_text,
                            consented_at, adult_confirmed_at, free_times, wants_company,
                            wants_intro, pair_with, gender)
        values (${form.phone}, ${form.firstName}, 'Vancouver', 'America/Vancouver', ${form.words},
                'pending', ${form.consentText}, ${now}, ${now}, ${form.freeTimes},
                ${form.wantsCompany}, ${form.wantsIntro}, ${form.pairWith}, ${form.gender})
        on conflict (phone) do update set
          first_name = excluded.first_name, about = excluded.about,
          consent_text = excluded.consent_text, consented_at = excluded.consented_at,
          adult_confirmed_at = excluded.adult_confirmed_at, free_times = excluded.free_times,
          wants_company = excluded.wants_company, wants_intro = excluded.wants_intro,
          pair_with = excluded.pair_with, gender = excluded.gender, updated_at = now()
        where people.status = 'pending'
        returning id`;
      return row?.id ?? null;
    },

    /** The confirmation text, once per key. Only to someone still pending. */
    async sendConfirm(text: { personId: string; body: string; key: string }): Promise<void> {
      const [pending] = await sql`
        select 1 from people where id = ${text.personId} and status = 'pending'`;
      if (pending) await sendText(sql, sms, { ...text, kind: "confirm" });
    },

    /**
     * A pending member's YES: the welcome goes out, then they are active. In that order, so a
     * turn that fails between the two runs again as the same turn (still pending, the text sent
     * once by its key). False if they aren't pending.
     */
    async confirmNumber(personId: string): Promise<boolean> {
      const [pending] = await sql<{ firstName: string }[]>`
        select first_name as "firstName" from people
        where id = ${personId} and status = 'pending'`;
      if (!pending) return false;
      await sendText(sql, sms, {
        personId,
        kind: "reply",
        body: copy.welcome(pending.firstName),
        key: `welcome:${personId}`,
      });
      await sql`
        update people set status = 'active', updated_at = now()
        where id = ${personId} and status = 'pending'`;
      return true;
    },

    // The owner's inbox (admin.ts; design 0004, section 6).

    /** Everything waiting for a person: open reports ("felt unsafe" first), introductions, held replies, suggested passes, and the day's offers from sources. */
    async inbox(): Promise<Inbox> {
      const reports = await sql<Inbox["reports"]>`
        select r.id, r.kind, r.step, r.created_at as "createdAt", r.person_id as "personId",
               pe.first_name as "firstName", r.about_person_id as "aboutPersonId"
        from reports r left join people pe on pe.id = r.person_id
        where r.handled_at is null
        order by (r.kind = 'felt_unsafe') desc, r.created_at desc`;
      const intros = await sql<Inbox["intros"]>`
        select i.id, a.first_name as "askerName", o.first_name as "otherName", pl.title,
               pl.starts_at as "startsAt", pl.timezone, i.created_at as "createdAt"
        from intros i join people a on a.id = i.asker_id join people o on o.id = i.other_id
          join plans pl on pl.id = i.plan_id
        where i.status = 'suggested' and i.approved_at is null
        order by i.created_at desc`;
      const held = await sql<Inbox["held"]>`
        select m.id, m.person_id as "personId", pe.first_name as "firstName", m.body,
               m.created_at as "createdAt",
               -- ponytail: "the hour before" stands in for "the texts it answers"; two drafts
               -- for one member inside an hour show the same texts. Store the answered
               -- message ids on the held row if that ever confuses.
               coalesce((
                 select json_agg(t.body order by t.created_at, t.id) from messages t
                 where t.person_id = m.person_id and t.direction = 'in'
                   and t.created_at between m.created_at - interval '1 hour' and m.created_at
               ), '[]'::json) as texts
        from messages m join people pe on pe.id = m.person_id
        where m.kind = ${HELD.held}
        order by m.created_at desc`;
      const passes = await sql<Inbox["passes"]>`
        select p.id, p.plan_id as "planId", pe.first_name as "firstName",
               -- Only the workers' queueSessionPass writes 'strong', for a returner.
               p.fit = 'strong' as "cameLastTime", pl.title, pl.starts_at as "startsAt",
               pl.timezone, p.reason, p.text_reason as "textReason", p.asked,
               p.created_at as "createdAt"
        from passes p join people pe on pe.id = p.person_id join plans pl on pl.id = p.plan_id
        where p.status = 'suggested'
        order by pl.starts_at, pl.id, p.fit = 'strong' desc, p.created_at, p.id`;
      // A plan a person approved was read before it went; this is the rest (0036): options, and
      // asked passes (a standing ask's match goes at once with no option number). ponytail: also
      // lists an asked pass a person approved on its own; a pass doesn't record who approved it.
      const offered = await sql<Inbox["offered"]>`
        select pl.id, pl.title, pl.venue, pl.starts_at as "startsAt", pl.timezone,
               pl.source_url as "sourceUrl", pl.off_at as "offAt", s.id as "sourceId",
               s.name as "sourceName", s.status as "sourceStatus", count(*)::int as offers,
               (count(*) filter (where p.status = 'accepted'))::int as yes
        from passes p join plans pl on pl.id = p.plan_id join sources s on s.id = pl.source_id
        where (p.option_no is not null or p.asked) and p.sent_at > now() - interval '1 day'
          and pl.approved_at is null
        group by pl.id, s.id
        order by max(p.sent_at) desc`;
      return { reports, intros, held, passes, offered };
    },

    /**
     * One report with what a person needs to act on it: the member's texts from the day around
     * it, how many reports they have made, and the plans they went to lately with who else was
     * going, each with the reports already made about them (decision 0024, consequences).
     * ponytail: "lately" is 30 days and "around" is a day each way; make them the page's choice
     * if a report ever needs more.
     */
    async reportDetail(id: string): Promise<ReportDetail | undefined> {
      const [report] = await sql<ReportDetail["report"][]>`
        select r.id, r.kind, r.step, r.created_at as "createdAt", r.handled_at as "handledAt",
               r.person_id as "personId", pe.first_name as "firstName",
               r.about_person_id as "aboutPersonId", r.plan_id as "planId",
               r.message_sid as "messageSid", r.details_sid as "detailsSid",
               (select count(*)::int from reports mine where mine.person_id = r.person_id)
                 as "reportsMade"
        from reports r left join people pe on pe.id = r.person_id
        where r.id = ${id}`;
      if (!report) return undefined;
      const texts = await sql<ReportDetail["texts"]>`
        select m.direction, m.kind, m.body, m.provider_sid as "sid", m.created_at as "createdAt"
        from messages m
        where m.person_id = ${report.personId}
          and m.created_at between ${report.createdAt}::timestamptz - interval '1 day'
                               and ${report.createdAt}::timestamptz + interval '1 day'
        order by m.created_at, m.id`;
      const plans = await sql<ReportDetail["plans"]>`
        select pl.id, pl.title, pl.starts_at as "startsAt", pl.timezone,
          coalesce((
            select json_agg(json_build_object(
                     'id', o.id, 'firstName', o.first_name,
                     'reportsAbout', (select count(*)::int from reports a where a.about_person_id = o.id))
                   order by o.first_name)
            from passes op join people o on o.id = op.person_id
            where op.plan_id = pl.id and op.status = 'accepted' and o.id <> ${report.personId}
          ), '[]'::json) as attendees
        from passes p join plans pl on pl.id = p.plan_id
        where p.person_id = ${report.personId} and p.status = 'accepted'
          and pl.starts_at > ${report.createdAt}::timestamptz - interval '30 days'
        order by pl.starts_at desc`;
      return { report, texts, plans };
    },

    /**
     * Who the report is about, and the block between the two (one row per pair, so a second
     * call with the same person changes nothing). A handled report, or one already about
     * someone else, is refused. In one transaction.
     */
    async resolveReport(
      id: string,
      aboutPersonId: string,
      planId: string | null,
    ): Promise<ResolveResult> {
      return sql.begin(async (tx) => {
        const [report] = await tx<
          { personId: string | null; about: string | null; handled: boolean }[]
        >`
          select person_id as "personId", about_person_id as about, handled_at is not null as handled
          from reports where id = ${id} for update`;
        if (!report?.personId) return "no report";
        if (report.handled) return "already handled";
        // Naming someone else would leave the first block in place with nothing pointing at it.
        if (report.about && report.about !== aboutPersonId) return "already resolved";
        if (report.personId === aboutPersonId) return "same person";
        const [known] = await tx`
          select 1 from people pe
          where pe.id = ${aboutPersonId}
            and (${planId}::uuid is null or exists (select 1 from plans where id = ${planId}::uuid))`;
        if (!known) return "no such person or plan";
        await tx`
          update reports set about_person_id = ${aboutPersonId}, plan_id = ${planId}
          where id = ${id}`;
        await tx`
          insert into blocks (person_a, person_b, report_id)
          values (least(${report.personId}::uuid, ${aboutPersonId}::uuid),
                  greatest(${report.personId}::uuid, ${aboutPersonId}::uuid), ${id})
          on conflict do nothing`;
        return "blocked";
      });
    },

    /** A person has followed up. False if it was handled already, or isn't there. */
    async handleReport(id: string): Promise<boolean> {
      const rows = await sql`
        update reports set handled_at = now(), step = null
        where id = ${id} and handled_at is null returning id`;
      return rows.length === 1;
    },

    /** A held reply, what became of it, and who it would go to. */
    async heldReply(id: string): Promise<HeldReply | undefined> {
      const [row] = await sql<HeldReply[]>`
        select m.person_id as "personId", m.body, m.kind, pe.status, pe.timezone
        from messages m join people pe on pe.id = m.person_id
        where m.id = ${id} and m.kind in ${sql(Object.values(HELD))}`;
      return row;
    },

    /**
     * Takes a held reply out of the inbox as sent or discarded. True only for the one caller
     * that moved it, so a send and a discard at the same moment can't both happen.
     */
    async claimHeldReply(id: string, how: "sent" | "discarded"): Promise<boolean> {
      const rows = await sql`
        update messages set kind = ${HELD[how]}
        where id = ${id} and kind = ${HELD.held} returning id`;
      return rows.length === 1;
    },

    /** Puts it back in the inbox: the send it was claimed for didn't go. */
    async unclaimHeldReply(id: string): Promise<void> {
      await sql`update messages set kind = ${HELD.held} where id = ${id} and kind = ${HELD.sent}`;
    },

    /**
     * Sends a claimed held reply as the member's reply, once per held reply. False if nothing
     * was written, because the member stopped since it was held.
     */
    async sendHeldReply(id: string, held: { personId: string; body: string }): Promise<boolean> {
      const key = `held:${id}`;
      await sendText(sql, sms, { ...held, kind: "reply", key, activeOnly: true });
      const [row] = await sql`select 1 from messages where idempotency_key = ${key}`;
      return row !== undefined;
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

    // Sources and the catalogue (design 0005, sections 4 and 5; admin.ts).

    async listSources(): Promise<SourceRow[]> {
      return sql<SourceRow[]>`
        select s.id, s.name, s.url, s.city, s.timezone, s.status, s.approved_at as "approvedAt",
               s.last_fetched_at as "lastFetchedAt", s.last_error as "lastError",
               (select count(*)::int from plans pl
                where pl.source_id = s.id and pl.status = 'live' and pl.off_at is null
                  and pl.starts_at > now()) as "comingPlans"
        from sources s order by s.created_at`;
    },

    /** A new source starts `proposed`. Null if that address is already a source. */
    async addSource(source: {
      name: string;
      url: string;
      city: string;
      timezone: string;
      kind?: SourceKind;
    }): Promise<string | null> {
      const [row] = await sql<{ id: string }[]>`
        insert into sources (name, url, city, timezone, kind)
        values (${source.name}, ${source.url}, ${source.city}, ${source.timezone},
                ${source.kind ?? "ical"})
        on conflict (url) do nothing returning id`;
      return row?.id ?? null;
    },

    /**
     * Approves a source: from now on its plans may answer a member's question at once (0036).
     * Who and when are recorded by the first approval only; pressing twice changes nothing.
     * Only a proposed source can be approved: one that was switched off stays off, so a stray
     * press can't put its plans back in front of members.
     */
    async approveSource(id: string, by: string): Promise<"approved" | "already" | "off" | "none"> {
      const [row] = await sql`
        update sources set status = 'approved', approved_by = ${by}, approved_at = now()
        where id = ${id} and status = 'proposed' returning id`;
      if (row) return "approved";
      const [now] = await sql<{ status: SourceStatus }[]>`
        select status from sources where id = ${id}`;
      if (!now) return "none";
      return now.status === "off" ? "off" : "already";
    },

    /** Off: the import skips it and its plans are hidden. False if there's no such source. */
    async switchOffSource(id: string): Promise<boolean> {
      const [row] = await sql`update sources set status = 'off' where id = ${id} returning id`;
      return row !== undefined;
    },

    /** Coming plans: one source's, or with null the ones a person typed in. */
    async cataloguePlans(sourceId: string | null): Promise<CataloguePlan[]> {
      return sql<CataloguePlan[]>`
        select id, title, venue, starts_at as "startsAt", timezone, source_url as "sourceUrl",
               status, approved_at as "approvedAt", off_at as "offAt"
        from plans
        where source_id is not distinct from ${sourceId} and starts_at > now()
        order by starts_at limit 200`;
    },

    async listSeries(): Promise<SeriesRow[]> {
      return sql<SeriesRow[]>`
        select s.id, s.title, s.city, s.timezone, s.venue, s.meet_point as "meetPoint", s.weekday,
               to_char(s.starts_at, 'HH24:MI') as "startsAt", s.minutes, s.capacity, s.status,
               (select min(pl.starts_at) from plans pl
                where pl.series_id = s.id and pl.status = 'live' and pl.off_at is null
                  and pl.starts_at > now()) as "nextSession"
        from series s order by s.created_at`;
    },

    /** A new series is active: the next import makes its first session. */
    async addSeries(series: NewSeries, by: string): Promise<string> {
      const [row] = await sql<{ id: string }[]>`
        insert into series (title, description, tags, city, timezone, venue, meet_point, weekday,
                            starts_at, minutes, capacity, created_by)
        values (${series.title}, ${series.description}, ${series.tags}, ${series.city},
                ${series.timezone}, ${series.venue}, ${series.meetPoint}, ${series.weekday},
                ${series.startsAt}, ${series.minutes}, ${series.capacity}, ${by})
        returning id`;
      if (!row) throw new Error("the series wasn't saved");
      return row.id;
    },

    /**
     * Moves a series to `to` if it is in one of `from`, and returns the status it has now, or
     * null if there's no such series. Pressing twice finds it already there.
     */
    async setSeriesStatus(
      id: string,
      to: SeriesStatus,
      from: SeriesStatus[],
    ): Promise<SeriesStatus | null> {
      const [row] = await sql<{ status: SeriesStatus }[]>`
        update series set status = ${to} where id = ${id} and status in ${sql(from)}
        returning status`;
      if (row) return row.status;
      const [now] = await sql<
        { status: SeriesStatus }[]
      >`select status from series where id = ${id}`;
      return now?.status ?? null;
    },

    /** A plan typed in by a person, who has therefore looked at it. */
    async addPlan(plan: NewPlan): Promise<string> {
      const [row] = await sql<{ id: string }[]>`
        insert into plans (title, description, tags, city, timezone, venue, meet_point,
                           starts_at, ends_at, capacity, price_cents, approved_at)
        values (${plan.title}, ${plan.description}, ${plan.tags}, ${plan.city}, ${plan.timezone},
                ${plan.venue}, ${plan.meetPoint}, ${plan.startsAt}, ${plan.endsAt},
                ${plan.capacity}, ${plan.priceCents}, now())
        returning id`;
      if (!row) throw new Error("the plan wasn't saved");
      return row.id;
    },

    /**
     * A member's own plan, waiting for a person (design 0006, section 8): hosted, with them as
     * host. Keyed by the draft they said yes to, so a retried confirm writes it once.
     */
    async proposePlan(plan: ProposedPlan): Promise<void> {
      await sql`
        insert into plans (id, title, city, timezone, venue, meet_point, starts_at, capacity,
                           hosted, host_id, status)
        values (${plan.id}, ${plan.title}, ${plan.city}, ${plan.timezone}, ${plan.venue},
                ${plan.meetPoint}, ${plan.startsAt}, ${plan.capacity}, true, ${plan.hostId},
                'proposed')
        on conflict (id) do nothing`;
    },

    /** Switches one plan off; the first time is the one recorded. False if there's none. */
    async switchOffPlan(id: string): Promise<boolean> {
      const [row] = await sql`
        update plans set off_at = coalesce(off_at, now()) where id = ${id} returning id`;
      return row !== undefined;
    },

    /**
     * The offers nobody has answered, for one plan or for every plan of a source: waiting for a
     * person, approved, or sent. An accepted pass isn't one: they said yes, and the owner tells
     * them (design 0005, section 10).
     */
    async unansweredOffers(of: { planId: string } | { sourceId: string }): Promise<string[]> {
      const rows = await sql<{ id: string }[]>`
        select p.id from passes p join plans pl on pl.id = p.plan_id
        where p.status in ('suggested', 'approved', 'sent')
          and ${"planId" in of ? sql`pl.id = ${of.planId}` : sql`pl.source_id = ${of.sourceId}`}`;
      return rows.map((r) => r.id);
    },

    /**
     * After their workflows are cancelled, as closeOpenWork does for a member who stops. Returns
     * how many of them said yes in the moment between being listed and being cancelled: those
     * stay accepted, with no workflow left to remind them, so a person has to tell them.
     */
    async expireOffers(passIds: string[]): Promise<number> {
      if (passIds.length === 0) return 0;
      await sql`
        update passes set status = 'expired', updated_at = now()
        where id in ${sql(passIds)} and status in ('suggested', 'approved', 'sent')`;
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from passes
        where id in ${sql(passIds)} and status = 'accepted'`;
      return row?.n ?? 0;
    },
  };
}

export type Db = ReturnType<typeof createDb>;
