// Activities: every side effect the workflows need (Postgres and Twilio). Temporal retries them on
// failure, so each one is safe to run twice. Texts carry an idempotency key that
// messages.idempotency_key keeps unique, and sendText claims the row before it sends, so a retry
// never texts anyone twice.

import { lookup } from "node:dns/promises";
import { BlockList, isIPv6 } from "node:net";
import {
  type CanIntroduce,
  type CanSendPass,
  canIntroduce,
  canSendPass,
  copy,
  type Feedback,
  type GreeterCandidate,
  hasSensitiveWord,
  type IntroSide,
  type IntroStatus,
  nextTextingTime,
  nextWeekly,
  type ParsedFeed,
  type PassStatus,
  type PersonStatus,
  type Plan,
  type PlanStatus,
  parseBiblioCommons,
  parseIcal,
  passWorkflowId,
  type RequestStatus,
  SESSION,
  type SourceKind,
  sameDay,
} from "@overlap/shared";
import { DRY_RUN, type SmsConfig, sendText } from "@overlap/shared/sms";
import { ApplicationFailure } from "@temporalio/activity";
import type { Sql } from "postgres";

/** What a pass workflow needs to know about its plan. Times are ms: activity results are JSON. */
export interface PassPlan {
  startsAt: number;
  timezone: string;
  status: PlanStatus;
}

export type PassText = "offer" | "youre_in" | "no_worries" | "reminder" | "follow_up" | "thanks";

export type IntroText = "offer" | "introduced" | "off" | "declined";

export type Activities = ReturnType<typeof createActivities>;

/** One source's import: plans added or updated, events left out, and why it failed if it did. */
export interface ImportResult {
  plans: number;
  skipped: number;
  error: string | null;
}

/** A standing ask and the plan found for it; the pass id is made from the two. */
export interface StandingAskMatch {
  askId: string;
  planId: string;
  passId: string;
}

/** A member Tuesday's matching suggests for a hosted session (design 0006, section 7). */
export interface SessionMatch {
  passId: string;
  personId: string;
  planId: string;
  /** Came to the series' last session and said it went well: suggested whatever their words. */
  returner: boolean;
}

const FEED_MAX_BYTES = 2_000_000;

// Where the worker must never fetch from: itself, the private network it runs in (the database
// is there), and the cloud's metadata address.
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv4");
}
PRIVATE.addAddress("::", "ipv6");
PRIVATE.addAddress("::1", "ipv6");
PRIVATE.addSubnet("fc00::", 7, "ipv6");
PRIVATE.addSubnet("fe80::", 10, "ipv6");

const addressesOf = async (host: string) =>
  (await lookup(host.replace(/^\[|\]$/g, ""), { all: true })).map((a) => a.address);

/**
 * Fetches a feed's text. Once a day per source, and it says who is asking (design 0005).
 * Redirects are followed by hand, so every hop is https and resolves to a public address, and
 * the body is read with a byte cap,
 * so a huge or endless answer is dropped and not held in memory.
 */
export async function fetchFeed(url: string, resolve = addressesOf): Promise<string> {
  const signal = AbortSignal.timeout(20_000);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) {
    if (!url.startsWith("https://")) throw new Error("not an https address");
    // ponytail: checked, then fetched, so a name that changes its answer between the two gets
    // through. Pin the address with a custom dispatcher if feeds ever come from strangers; today
    // only the owner adds one.
    const addresses = await resolve(new URL(url).hostname);
    const isPrivate = (a: string) => PRIVATE.check(a, isIPv6(a) ? "ipv6" : "ipv4");
    if (addresses.length === 0 || addresses.some(isPrivate)) {
      throw new Error("the address isn't a public one");
    }
    res = await fetch(url, {
      headers: { "user-agent": "overlap-import/1", accept: "text/calendar" },
      redirect: "manual",
      signal,
    });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) break;
    await res.body?.cancel();
    url = new URL(next, url).href;
    res = undefined;
  }
  if (!res) throw new Error("too many redirects");
  if (!res.ok || !res.body) throw new Error(`the feed answered ${res.status}`);

  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for await (const chunk of res.body) {
    bytes += chunk.length;
    if (bytes > FEED_MAX_BYTES) throw new Error("the feed is over 2 MB");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// ponytail: 20 pages of 25 is about ten days of the library's events, which is as far ahead as a
// member asks. Raise it, or ask by date, if plans further out are wanted.
const MAX_PAGES = 20;
const PAGE_PAUSE_MS = 500;

/**
 * A BiblioCommons feed, page by page (`?page=2`), until a page is empty. One read of a source
 * (design 0005, "Being polite"): the pages one after another, with a pause between them. An
 * event that moves to the next page while the pages are read is kept once. A page that repeats
 * the one before means the server ignores `page`, so the read stops there.
 */
async function readPages(url: string, feed: (url: string) => Promise<string>): Promise<ParsedFeed> {
  const events = new Map<string, ParsedFeed["events"][number]>();
  let skipped = 0;
  let previous = "";
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (page > 1) await new Promise((resolve) => setTimeout(resolve, PAGE_PAUSE_MS));
    const pageUrl = new URL(url);
    pageUrl.searchParams.set("page", String(page));
    const text = await feed(pageUrl.href);
    if (!text.includes("<rss")) throw new Error("not an RSS feed");
    const ids = [...text.matchAll(/<guid[^>]*>([^<]*)<\/guid>/g)].map((m) => m[1]).join("\n");
    if (ids === previous) break;
    previous = ids;
    const parsed = parseBiblioCommons(text);
    if (parsed.events.length + parsed.skipped === 0) break;
    skipped += parsed.skipped;
    for (const event of parsed.events) {
      if (events.has(event.uid)) skipped++;
      else events.set(event.uid, event);
    }
    if (page === MAX_PAGES) console.warn(`import: stopped at ${MAX_PAGES} pages of ${url}`);
  }
  return { events: [...events.values()], skipped };
}

/**
 * A pass or request that no longer exists (a deleted member cascades, decision 0021) won't come
 * back, so retrying is pointless: non-retryable, and the workflows end quietly on type "Gone".
 */
const gone = (what: string) => ApplicationFailure.nonRetryable(`no ${what}`, "Gone");

const PASS_TEXTS: Record<
  PassText,
  (plan: Plan, reason: string, share: string | undefined, lastTimeInvited: boolean) => string
> = {
  offer: (plan, reason, _, lastTimeInvited) => copy.passOffer(plan, reason, lastTimeInvited),
  youre_in: (plan, _, share) => copy.youreIn(plan, share),
  no_worries: () => copy.noWorries(),
  reminder: (plan) => copy.reminder(plan),
  follow_up: (plan) => copy.followUp(plan),
  thanks: () => copy.thanksForTelling(),
};

/**
 * `sql` must be made with `transform: postgres.camel`, so rows come back as camelCase. Texts are
 * dry runs unless `sms` says live (worker.ts reads it from the environment).
 * `feed` fetches a feed's text; tests pass their own, so they never fetch.
 */
/** `webUrl`: the web Worker's address, for the forwarded link; empty, the link is left out. */
export function createActivities(
  sql: Sql,
  sms: SmsConfig = DRY_RUN,
  feed = fetchFeed,
  webUrl = "",
) {
  /** Saves an outgoing text and sends it if live. Skips anyone who isn't active: STOP wins. */
  async function text(personId: string, kind: string, body: string, key: string, passId?: string) {
    await sendText(sql, sms, { personId, kind, body, key, passId, activeOnly: true });
  }

  return {
    async getPassPlan(passId: string): Promise<PassPlan> {
      const [row] = await sql<{ startsAt: Date; timezone: string; status: PlanStatus }[]>`
        select pl.starts_at, pl.timezone, pl.status
        from passes p join plans pl on pl.id = p.plan_id where p.id = ${passId}`;
      if (!row) throw gone(`pass ${passId}`);
      return { startsAt: row.startsAt.getTime(), timezone: row.timezone, status: row.status };
    },

    /**
     * Whether the rules let this pass go now. An unasked one that may go takes its place in the
     * week here, not when it's sent: passes approved together in the evening all wake at 9 am,
     * and would each count the others as not sent yet. The member's row is locked first, as
     * setPassStatus locks the plan's.
     */
    async canSend(passId: string): Promise<CanSendPass> {
      return sql.begin(async (tx) => {
        await tx`
          select 1 from people where id = (select person_id from passes where id = ${passId})
          for no key update`;
        // Only unasked passes count toward the weekly limit (0022, 0029).
        const [row] = await tx<
          { personStatus: PersonStatus; sent: number; asked: boolean; blocked: boolean }[]
        >`
          select pe.status as person_status, p.asked,
            -- A block made after the pass was queued still stops it going out (decision 0018).
            blocked_at_plan(pe.id, p.plan_id) as blocked,
            (select count(*)::int from passes s
             where s.person_id = pe.id and not s.asked and s.id <> p.id
               and s.sent_at > now() - interval '7 days') as sent
          from passes p join people pe on pe.id = p.person_id where p.id = ${passId}`;
        if (!row) throw gone(`pass ${passId}`);
        // This pass is the open one for its plan, and the unique index allows no other.
        const can = canSendPass({
          personStatus: row.personStatus,
          passesSentInLast7Days: row.sent,
          hasOpenPassForPlan: false,
          blockedAtPlan: row.blocked,
          asked: row.asked,
        });
        // Not for a plan that's off or has started: the workflow won't send that one.
        if (can.ok && !row.asked) {
          await tx`
            update passes p set sent_at = now() from plans pl
            where p.id = ${passId} and pl.id = p.plan_id and pl.status = 'live'
              and pl.starts_at > now()`;
        }
        return can;
      });
    },

    /**
     * A yes after its plan filled becomes 'full' (design 0006, section 6). The plan's row is locked
     * first, so two yeses for the last place can't both see a place free; the count comes after,
     * in its own statement, so it sees the other's committed yes.
     */
    async setPassStatus(passId: string, status: PassStatus): Promise<PassStatus> {
      return sql.begin(async (tx) => {
        let to = status;
        if (status === "accepted") {
          const [plan] = await tx<{ id: string; capacity: number | null }[]>`
            select pl.id, pl.capacity from plans pl join passes p on p.plan_id = pl.id
            where p.id = ${passId} for no key update of pl`;
          if (plan?.capacity != null) {
            const [row] = await tx<{ taken: number }[]>`
              select count(*)::int as taken from passes
              where plan_id = ${plan.id} and status = 'accepted' and id <> ${passId}`;
            if ((row?.taken ?? 0) >= plan.capacity) to = "full";
          }
        }
        await tx`
          update passes set status = ${to}, updated_at = now(),
            sent_at = case when ${to} = 'sent' then now() else sent_at end,
            answered_at = case when ${to} in ('accepted', 'declined', 'full') then now() else answered_at end
          where id = ${passId}`;
        return to;
      });
    },

    /**
     * Whether this pass waits a moment for last time's people (fit 'strong', queueSessionPass):
     * some are approved for the same session and not sent yet, and with those already sent they
     * are enough for the line. Theirs go first, so this one can truthfully say they're invited.
     */
    async lastTimeGoesFirst(passId: string): Promise<boolean> {
      const [row] = await sql<{ waiting: number; sent: number }[]>`
        select (count(*) filter (where o.status = 'approved'))::int as waiting,
               (count(*) filter (where o.status <> 'approved' and o.sent_at is not null))::int as sent
        from passes p join passes o on o.plan_id = p.plan_id and o.id <> p.id
        where p.id = ${passId} and p.fit <> 'strong' and o.fit = 'strong'`;
      const { waiting = 0, sent = 0 } = row ?? {};
      return waiting > 0 && waiting + sent >= SESSION.minLastTime;
    },

    async sendPassText(passId: string, kind: PassText): Promise<void> {
      const [row] = await sql<
        (Plan & {
          personId: string;
          reason: string;
          shareToken: string;
          passStatus: PassStatus;
          lastTime: number;
        })[]
      >`
        select pl.*, p.person_id, coalesce(p.text_reason, p.reason) as reason, p.share_token,
               p.status as pass_status,
               -- Others from last time whose invitation really went: a live run counts only texts
               -- Twilio took, a dry run its own.
               (select count(*)::int from passes o
                join messages m on m.idempotency_key = 'pass:' || o.id || ':offer'
                where o.plan_id = p.plan_id and o.id <> p.id and o.fit = 'strong'
                  and m.status = ${sms.mode === "live" ? "sent" : "dry_run"}) as last_time
        from passes p join plans pl on pl.id = p.plan_id where p.id = ${passId}`;
      if (!row) throw gone(`pass ${passId}`);
      // A yes taken back (design 0006, section 6) gets no reminder or follow-up, even from a pass
      // whose workflow started before "can't make it" and so never hears its signal. Checked
      // here, not in the workflow, so running passes replay unchanged.
      if ((kind === "reminder" || kind === "follow_up") && row.passStatus !== "accepted") return;
      // A yes after the plan filled gets "it's full", under its own key: should a retry find a
      // place free, "You're in" still goes.
      const full = kind === "youre_in" && row.passStatus === "full";
      const share = webUrl && `${webUrl.replace(/\/+$/, "")}/p/${row.shareToken}`;
      await text(
        row.personId,
        full ? "full" : kind,
        full
          ? copy.itsFull()
          : PASS_TEXTS[kind](
              row,
              row.reason,
              share || undefined,
              row.lastTime >= SESSION.minLastTime,
            ),
        `pass:${passId}:${full ? "full" : kind}`,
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

    async getIntroPlan(introId: string): Promise<PassPlan> {
      const [row] = await sql<{ startsAt: Date; timezone: string; status: PlanStatus }[]>`
        select pl.starts_at, pl.timezone, pl.status
        from intros i join plans pl on pl.id = i.plan_id where i.id = ${introId}`;
      if (!row) throw gone(`intro ${introId}`);
      return { startsAt: row.startsAt.getTime(), timezone: row.timezone, status: row.status };
    },

    /**
     * Whether the two may still be introduced (canIntroduce, the rule company_for holds in SQL),
     * read again because days can pass between the agent's proposal and each step. Before the
     * offer it is the whole rule. Before the names are released the offer has already gone, so
     * the other's week isn't counted again: what matters then is a block, a report, a stop.
     */
    async canIntroduce(introId: string, before: "offer" | "release"): Promise<CanIntroduce> {
      const [row] = await sql<
        {
          askerStatus: PersonStatus;
          askerPairWith: "anyone" | "women" | "men";
          askerGender: "woman" | "man" | "nonbinary" | null;
          askerHasPass: boolean;
          otherStatus: PersonStatus;
          otherPairWith: "anyone" | "women" | "men";
          otherGender: "woman" | "man" | "nonbinary" | null;
          otherWantsCompany: boolean;
          otherHasPass: boolean;
          unasked: number;
          planIsOpen: boolean;
          keptApart: boolean;
        }[]
      >`
        select a.status as asker_status, a.pair_with as asker_pair_with, a.gender as asker_gender,
          exists (select 1 from passes p where p.person_id = a.id and p.plan_id = i.plan_id
                  and p.status in ('sent', 'accepted')) as asker_has_pass,
          o.status as other_status, o.pair_with as other_pair_with, o.gender as other_gender,
          o.wants_company as other_wants_company,
          exists (select 1 from passes p where p.person_id = o.id and p.plan_id = i.plan_id
                  and p.status in ('sent', 'accepted')) as other_has_pass,
          (select count(*)::int from passes p where p.person_id = o.id and not p.asked
             and p.sent_at > now() - interval '7 days')
          + (select count(*)::int from intros x where x.other_id = o.id and x.id <> i.id
             and x.offered_at > now() - interval '7 days') as unasked,
          pl.status = 'live' and pl.starts_at > now() as plan_is_open,
          kept_apart(a.id, o.id) as kept_apart
        from intros i
        join people a on a.id = i.asker_id
        join people o on o.id = i.other_id
        join plans pl on pl.id = i.plan_id
        where i.id = ${introId}`;
      if (!row) throw gone(`intro ${introId}`);
      return canIntroduce({
        asker: {
          status: row.askerStatus,
          pairWith: row.askerPairWith,
          gender: row.askerGender,
          hasPassForPlan: row.askerHasPass,
        },
        other: {
          status: row.otherStatus,
          pairWith: row.otherPairWith,
          gender: row.otherGender,
          wantsCompany: row.otherWantsCompany,
          hasPassForPlan: row.otherHasPass,
          unaskedInLast7Days: before === "offer" ? row.unasked : 0,
        },
        planIsOpen: row.planIsOpen,
        keptApart: row.keptApart,
        alreadyOffered: false, // this introduction is the one offer the pair gets for the plan
      });
    },

    /** Sets the status, and each side's answer where one is given (null: they haven't said). */
    async setIntroStatus(
      introId: string,
      status: IntroStatus,
      said: { asker: boolean | null; other: boolean | null } = { asker: null, other: null },
    ): Promise<void> {
      await sql`
        update intros set status = ${status}, updated_at = now(),
          offered_at = case when ${status} = 'offered' then now() else offered_at end,
          asker_yes = coalesce(${said.asker}::boolean, asker_yes),
          other_yes = coalesce(${said.other}::boolean, other_yes)
        where id = ${introId}`;
    },

    async sendIntroText(introId: string, side: IntroSide, kind: IntroText): Promise<void> {
      const [row] = await sql<
        (Plan & { introStatus: IntroStatus; personId: string; theirName: string })[]
      >`
        select pl.*, i.status as intro_status,
          case when ${side} = 'asker' then i.asker_id else i.other_id end as person_id,
          (select first_name from people
           where id = case when ${side} = 'asker' then i.other_id else i.asker_id end) as their_name
        from intros i join plans pl on pl.id = i.plan_id where i.id = ${introId}`;
      if (!row) throw gone(`intro ${introId}`);
      // Rule 1, held here as well as in the workflow: a name goes out only once the
      // introduction is recorded as made.
      if (kind === "introduced" && row.introStatus !== "introduced") {
        throw ApplicationFailure.nonRetryable(`intro ${introId} isn't introduced`, "NotIntroduced");
      }
      const body = {
        offer: () => copy.introOffer(row, side === "asker"),
        introduced: () => copy.introduced(row, row.theirName),
        off: () => copy.introOff(row),
        declined: () => copy.introDeclined(),
      }[kind]();
      await text(row.personId, `intro_${kind}`, body, `intro:${introId}:${side}:${kind}`);
    },

    async getRequest(requestId: string): Promise<{ expiresAt: number }> {
      const [row] = await sql<{ expiresAt: Date }[]>`
        select expires_at from requests where id = ${requestId}`;
      if (!row) throw gone(`request ${requestId}`);
      return { expiresAt: row.expiresAt.getTime() };
    },

    /**
     * Finds the soonest live plan in the member's city, before the request expires, that they
     * haven't been offered, and queues a pass for it with the given id. Returns whether it is
     * offerable at once (its plan or source approved, 0036: `approved` already, no option number),
     * or null if there is no pass. Any other waits for a person as `suggested`.
     * ponytail: matches any word of the request against the plan's text (Postgres full-text,
     * OR'd). The agent's Claude search (M4) does the real matching.
     */
    async queuePassForRequest(requestId: string, passId: string): Promise<boolean | null> {
      const [req] = await sql<
        { text: string }[]
      >`select text from requests where id = ${requestId}`;
      if (!req) throw gone(`request ${requestId}`);
      // Their words go on the pass page; the text says nothing sensitive (decision 0030).
      const reason = copy.reasonFromRequest(req.text);
      const textReason = hasSensitiveWord(reason) ? copy.reasonKeptLooking() : null;
      await sql`
        with r as (
          select r.person_id, r.text, r.expires_at from requests r
          -- A request with no words finds nothing: plans_for would match every plan for it.
          where r.id = ${requestId} and r.status = 'open' and r.text ~ '[^[:space:]]'
        ), pick as (
          -- plans_for is the agent's search too (packages/agent/src/db.ts), blocks included.
          select pl.id, offerable_at_once(pl) as offerable
          from r, plans_for(r.person_id, r.text, now(), r.expires_at) pl
          order by pl.starts_at limit 1
        )
        insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id, asked,
                            status)
        select ${passId}, r.person_id, pick.id, ${reason}, ${textReason}, 'maybe', ${passWorkflowId(passId)}, true,
               case when pick.offerable then 'approved' else 'suggested' end
        from r, pick
        on conflict do nothing`;
      const [row] = await sql<{ offerable: boolean }[]>`
        select status <> 'suggested' as offerable from passes where id = ${passId}`;
      return row ? row.offerable : null;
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

    /**
     * Standing asks that may text now (one text a week each, decision 0035), each with the
     * soonest plan plans_for finds for its words in the next 14 days (so blocks, the member's
     * cost limit and plans they've had are left out) that starts after the next texting time,
     * so the pass can still go out. The pass id is made from the ask and the plan, so a retry
     * writes the same pass. ponytail: any findable plan, not only ones this import added; and
     * only an ask's 5 soonest plans are tried, enough to get past those starting before 9 am.
     */
    async matchStandingAsks(): Promise<StandingAskMatch[]> {
      const rows = await sql<(StandingAskMatch & { startsAt: Date; timezone: string })[]>`
        select a.id as ask_id, pl.id as plan_id, md5(a.id::text || pl.id::text)::uuid as pass_id,
               pl.starts_at, pl.timezone
        from standing_asks a
        join people pe on pe.id = a.person_id and pe.status = 'active'
        cross join lateral (
          select p.id, p.starts_at, p.timezone
          from plans_for(a.person_id, a.words, now(), now() + interval '14 days') p
          order by p.starts_at, p.id limit 5) pl
        where standing_ask_due(a, now())
        order by a.created_at, a.id, pl.starts_at, pl.id`;
      const now = new Date();
      const matches: StandingAskMatch[] = [];
      for (const { askId, planId, passId, startsAt, timezone } of rows) {
        if (startsAt > nextTextingTime(now, timezone) && !matches.some((m) => m.askId === askId))
          matches.push({ askId, planId, passId });
      }
      return matches;
    },

    /**
     * The pass for a standing ask's match, and the ask marked sent, together: the week starts
     * now, whether the plan goes out at once or waits for a person (so an ask waiting for one
     * never queues a second). A plan offerable at once (its plan or source approved, 0036) is
     * `approved` already, with no option number, so it never takes over a list of options the
     * member is answering; any other waits for a person as `suggested`. Returns whether it is offerable, or null
     * if there is no pass: the ask was dropped or isn't due, or the plan is taken meanwhile. Safe
     * to retry: the second run finds the pass it wrote.
     */
    async queueStandingAskPass(
      askId: string,
      planId: string,
      passId: string,
    ): Promise<boolean | null> {
      const [ask] = await sql<{ words: string }[]>`
        select words from standing_asks where id = ${askId}`;
      if (!ask) return null;
      // Their words go on the pass page; the text says nothing sensitive (decision 0030).
      const reason = copy.reasonFromAsk(ask.words);
      const textReason = hasSensitiveWord(reason) ? copy.reasonKeptLooking() : null;
      await sql`
        with a as (
          select a.id, a.person_id from standing_asks a
          where a.id = ${askId} and standing_ask_due(a, now())
        ), ins as (
          insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id,
                              asked, status)
          select ${passId}, a.person_id, pl.id, ${reason}, ${textReason}, 'maybe',
                 ${passWorkflowId(passId)}, true,
                 case when offerable_at_once(pl) then 'approved' else 'suggested' end
          from a join plans pl on pl.id = ${planId}
          on conflict do nothing
          returning id
        )
        update standing_asks set last_sent_at = now()
        where id in (select id from a) and exists (select 1 from ins)`;
      const [row] = await sql<{ offerable: boolean }[]>`
        select status <> 'suggested' as offerable from passes where id = ${passId}`;
      return row ? row.offerable : null;
    },

    /**
     * Tuesday's matching (design 0006, section 7): for each hosted session in the next 8 days,
     * the active members plans_for finds it for, so blocks, the cost limit, a full plan and plans
     * they've had are left out. Last time's people first (0037, item 4): a yes to the series'
     * last session, kept, answered "loved" or "fine", is found whatever their words; anyone else
     * by their words from sign-up. Someone who said they wouldn't see that group again isn't
     * suggested its next session. The pass id is made from the member and the session, so a
     * retry finds the same pass. Read only: queueSessionPass writes.
     * ponytail: every active member times every session, each through plans_for; fine for a
     * pilot's hundreds, a set-based match when members number in the thousands.
     */
    async sessionMatches(): Promise<SessionMatch[]> {
      return sql<SessionMatch[]>`
        with s as (
          select pl.id, pl.series_id, pl.starts_at,
            -- The last one that happened: 'live' until the import marks it 'done', never one
            -- called off, which would hide the people who came the time before.
            (select l.id from plans l
             where l.series_id = pl.series_id and l.starts_at < now()
               and l.status <> 'cancelled' and l.off_at is null
             order by l.starts_at desc limit 1) as last_id
          from plans pl
          where pl.hosted and pl.status = 'live'
            and pl.starts_at > now() and pl.starts_at <= now() + interval '8 days'
        ), m as (
          select s.id as plan_id, s.starts_at, pe.id as person_id, pe.created_at, pe.about,
            coalesce(last.feedback in ('loved', 'fine')
                     and last.see_again is distinct from false, false) as returner,
            last.see_again is false as other_group
          from s cross join people pe
          -- A member has at most one accepted pass to a plan (passes_one_open_per_plan).
          left join passes last on last.plan_id = s.last_id and last.person_id = pe.id
            and last.status = 'accepted'
          where pe.status = 'active'
        )
        select md5(m.person_id::text || m.plan_id::text)::uuid as pass_id, m.person_id, m.plan_id,
               m.returner
        from m
        where not m.other_group
          and m.plan_id in (
            select f.id from plans_for(m.person_id, case when m.returner then '' else m.about end,
                                       now(), now() + interval '8 days') f)
          -- plans_for matches every plan for no words: only a returner may have none.
          and (m.returner or m.about ~ '[^[:space:]]')
        order by m.starts_at, m.plan_id, m.returner desc, m.created_at, m.person_id`;
    },

    /**
     * The pass for one of sessionMatches, waiting for a person (0029): unasked, so it counts
     * toward the weekly limit when it goes out. A returner's reason is that they came; anyone
     * else's is their own words, kept off the text if sensitive (0030). Returners are fit
     * 'strong', so the inbox can list them first. True if the pass is there to start: written
     * now or by an earlier try. False if they got another pass for the session meanwhile.
     */
    async queueSessionPass(m: SessionMatch): Promise<boolean> {
      const [pe] = await sql<
        { about: string }[]
      >`select about from people where id = ${m.personId}`;
      if (!pe) return false;
      const reason = m.returner ? copy.reasonCameLastTime() : copy.reasonFromAbout(pe.about);
      const textReason = hasSensitiveWord(reason) ? copy.reasonMightSuit() : null;
      await sql`
        insert into passes (id, person_id, plan_id, reason, text_reason, fit, workflow_id, asked,
                            status)
        values (${m.passId}, ${m.personId}, ${m.planId}, ${reason}, ${textReason},
                ${m.returner ? "strong" : "maybe"}, ${passWorkflowId(m.passId)}, false, 'suggested')
        on conflict do nothing`;
      const [row] = await sql`select 1 from passes where id = ${m.passId}`;
      return !!row;
    },

    /** The sources the daily import reads: every one that isn't switched off. */
    async listImportSources(): Promise<string[]> {
      const rows = await sql<{ id: string }[]>`
        select id from sources where status <> 'off' order by created_at`;
      return rows.map((r) => r.id);
    },

    /**
     * Reads one feed and adds or updates its coming plans. Safe to run twice: a plan is keyed by
     * its source and the feed's id for the event. A feed that can't be read or isn't a calendar
     * is recorded on the source and returned, not thrown: tomorrow's run is the retry, and
     * asking again sooner isn't polite. Everything in a feed is text from outside: it is stored,
     * with its length capped, and never run.
     */
    async importSource(sourceId: string): Promise<ImportResult> {
      const [source] = await sql<
        { url: string; city: string; timezone: string; kind: SourceKind }[]
      >`
        select url, city, timezone, kind from sources where id = ${sourceId} and status <> 'off'`;
      if (!source) return { plans: 0, skipped: 0, error: "no such source, or it is off" };

      let parsed: ParsedFeed;
      try {
        if (source.kind === "bibliocommons") parsed = await readPages(source.url, feed);
        else {
          const text = await feed(source.url);
          if (!text.includes("BEGIN:VCALENDAR")) throw new Error("not a calendar");
          parsed = parseIcal(text, source.timezone);
        }
      } catch (e) {
        const error = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        await sql`
          update sources set last_fetched_at = now(), last_error = ${error} where id = ${sourceId}`;
        return { plans: 0, skipped: 0, error };
      }

      const now = Date.now();
      const rows = parsed.events
        // Feeds list past events too. An id too long to store is left out, not cut short: two
        // cut ids could be the same, and an event must keep its own.
        .filter((e) => e.startsAt.getTime() > now && e.uid.length <= 300)
        .map((e) => ({
          title: e.title.slice(0, 200),
          description: e.description.slice(0, 4000),
          tags: e.tags.slice(0, 10).map((t) => t.slice(0, 40)),
          city: source.city,
          timezone: source.timezone,
          venue: e.venue.slice(0, 300),
          meetPoint: "", // a feed has none; the texts fall back to the venue (design 0005)
          startsAt: e.startsAt,
          endsAt: e.endsAt,
          sourceId,
          sourceEventId: e.uid,
          sourceUrl: e.url?.slice(0, 500) ?? null,
          // The library's events are free [S, research note 21]; an iCal feed says nothing.
          priceCents: source.kind === "bibliocommons" ? 0 : null,
        }));
      // In batches: one statement holds about 65,000 values, and a row uses 13.
      for (let i = 0; i < rows.length; i += 500) {
        // A changed event updates its plan. Whether a person approved it, switched it off or
        // cancelled it is left as it is. A plan marked done that the feed has moved to a later
        // date is live again.
        await sql`
          insert into plans ${sql(rows.slice(i, i + 500))}
          on conflict (source_id, source_event_id) do update set
            title = excluded.title, description = excluded.description, tags = excluded.tags,
            venue = excluded.venue, starts_at = excluded.starts_at, ends_at = excluded.ends_at,
            source_url = excluded.source_url, price_cents = coalesce(excluded.price_cents, plans.price_cents),
            status = case when plans.status = 'done' and excluded.starts_at > now()
                          then 'live' else plans.status end`;
      }
      await sql`update sources set last_fetched_at = now(), last_error = null where id = ${sourceId}`;
      return {
        plans: rows.length,
        skipped: parsed.skipped + parsed.events.length - rows.length,
        error: null,
      };
    },

    /** Marks plans that are over as done: past their end, or 3 hours past a start with no end. */
    async finishPassedPlans(): Promise<number> {
      const done = await sql`
        update plans set status = 'done'
        where status = 'live' and coalesce(ends_at, starts_at + interval '3 hours') < now()`;
      return done.count;
    },

    /**
     * Each active series gets its next session, if it hasn't one (design 0006, section 5): a
     * hosted plan, approved, as it's overlap's own, so it may be offered at once. Safe to run
     * twice: a session is unique by its series and start, and a series with a live session to
     * come gets none, so one whose time was changed doesn't get two that week. A series that
     * fails (a bad time zone) is counted, not thrown, so the others and standing asks still go.
     */
    async makeSessions(): Promise<{ made: number; failed: number }> {
      const series = await sql<
        { id: string; timezone: string; weekday: number; hour: number; minute: number }[]
      >`
        select id, timezone, weekday, extract(hour from starts_at)::int as hour,
               extract(minute from starts_at)::int as minute
        from series where status = 'active'`;
      let made = 0;
      let failed = 0;
      for (const s of series) {
        try {
          const startsAt = nextWeekly(new Date(), s.timezone, s.weekday, s.hour, s.minute);
          const inserted = await sql`
            insert into plans (title, description, tags, city, timezone, venue, meet_point,
                               starts_at, ends_at, capacity, series_id, hosted, approved_at)
            select title, description, tags, city, timezone, venue, meet_point, ${startsAt},
                   ${startsAt}::timestamptz + make_interval(mins => minutes), capacity, id, true,
                   now()
            from series where id = ${s.id}
              and not exists (select 1 from plans p where p.series_id = series.id
                              and p.status = 'live' and p.starts_at > now())
            on conflict (series_id, starts_at) do nothing`;
          made += inserted.count;
        } catch {
          failed++;
        }
      }
      return { made, failed };
    },

    // A hosted session (design 0006, section 6): SessionWorkflow's activities.

    /** Hosted plans still to come, for the import to start each one's SessionWorkflow. */
    async comingSessions(): Promise<string[]> {
      const rows = await sql<{ id: string }[]>`
        select id from plans
        where hosted and status = 'live' and off_at is null and starts_at > now()`;
      return rows.map((r) => r.id);
    },

    async getSessionPlan(planId: string): Promise<PassPlan> {
      const [row] = await sql<{ startsAt: Date; timezone: string; status: PlanStatus }[]>`
        select starts_at, timezone, case when off_at is null then status else 'cancelled' end as status
        from plans where id = ${planId}`;
      if (!row) throw gone(`plan ${planId}`);
      return { startsAt: row.startsAt.getTime(), timezone: row.timezone, status: row.status };
    },

    /**
     * Active members with a yes, for nextGreeter: a stopped or paused one can't be texted, so
     * asking them would only use up 2 hours. `acceptedAt` is in ms: it crosses into the workflow
     * as JSON.
     */
    async greeterCandidates(
      planId: string,
    ): Promise<(Omit<GreeterCandidate, "acceptedAt"> & { acceptedAt: number })[]> {
      const rows = await sql<
        {
          passId: string;
          host: boolean;
          greetedBefore: boolean;
          acceptedAt: Date;
          asked: boolean;
        }[]
      >`
        select p.id as pass_id, p.greeter is not null as asked,
               coalesce(p.answered_at, p.updated_at) as accepted_at,
               p.person_id is not distinct from pl.host_id as host,
               exists (select 1 from passes before join plans earlier on earlier.id = before.plan_id
                       where before.person_id = p.person_id and before.greeter = 'yes'
                         and earlier.series_id = pl.series_id and earlier.id <> pl.id)
                 as greeted_before
        from passes p join plans pl on pl.id = p.plan_id join people pe on pe.id = p.person_id
        where p.plan_id = ${planId} and p.status = 'accepted' and pe.status = 'active'`;
      return rows.map((r) => ({ ...r, acceptedAt: r.acceptedAt.getTime() }));
    },

    /** Marks the pass asked, then asks them, once. Only while their yes stands. */
    async askGreeter(passId: string): Promise<void> {
      const [row] = await sql<(Plan & { personId: string })[]>`
        update passes p set greeter = 'asked', greeter_asked_at = now()
        from plans pl
        where p.id = ${passId} and pl.id = p.plan_id and p.status = 'accepted'
          and (p.greeter is null or p.greeter = 'asked')
        returning pl.*, p.person_id`;
      if (!row) return; // answered already, or can't make it after all
      await text(
        row.personId,
        "greeter_ask",
        copy.greeterAsk(row),
        `greeter-ask:${passId}`,
        passId,
      );
    },

    /**
     * Their answer. A yes gets the first names of everyone else with a yes, and only those
     * (decision 0037, item 2): never a number or anything they said. Never anyone they are kept
     * apart from (a block, decision 0024), even one resolved after both said yes, and never a
     * member who has stopped or paused.
     */
    async answerGreeter(passId: string, yes: boolean): Promise<void> {
      const answer = yes ? "yes" : "no";
      const [row] = await sql<{ personId: string; planId: string; firstName: string }[]>`
        update passes p set greeter = ${answer}
        from people pe
        where p.id = ${passId} and pe.id = p.person_id and p.greeter in ('asked', ${answer})
        returning p.person_id, p.plan_id, pe.first_name`;
      if (!row || !yes) return;
      const names = await sql<{ firstName: string }[]>`
        select pe.first_name from passes p join people pe on pe.id = p.person_id
        where p.plan_id = ${row.planId} and p.status = 'accepted' and p.id <> ${passId}
          and pe.status = 'active'
          and not exists (select 1 from blocks b
                          where b.person_a = least(pe.id, ${row.personId}::uuid)
                            and b.person_b = greatest(pe.id, ${row.personId}::uuid))
        order by p.answered_at`;
      await text(
        row.personId,
        "greeter_names",
        copy.greeterNames(
          row.firstName,
          names.map((n) => n.firstName),
        ),
        `greeter-names:${passId}`,
        passId,
      );
    },

    /** "Still in?" to everyone with a yes, once each. */
    async askStillIn(planId: string): Promise<void> {
      const rows = await sql<(Plan & { passId: string; personId: string })[]>`
        update passes p set still_in_asked_at = coalesce(p.still_in_asked_at, now())
        from plans pl, people pe
        where p.plan_id = ${planId} and pl.id = p.plan_id and pe.id = p.person_id
          and p.status = 'accepted' and pe.status = 'active'
        returning pl.*, p.id as pass_id, p.person_id`;
      for (const row of rows) {
        const body = copy.stillIn(row, sameDay(new Date(), row.startsAt, row.timezone));
        await text(row.personId, "still_in", body, `still-in:${row.passId}`, row.passId);
      }
    },

    /** Their first answer to "still in?". A no is "can't make it": the pass stops counting. */
    async answerStillIn(passId: string, yes: boolean): Promise<void> {
      await sql`
        update passes set still_in = ${yes}, updated_at = now(),
          status = case when ${yes} then status else 'cant_make_it' end
        where id = ${passId} and status = 'accepted' and still_in is null
          and still_in_asked_at is not null`;
    },

    /**
     * The call (design 0006, section 6). Fewer than SESSION.minStillIn still in (a yes, or no
     * answer yet) and the plan is cancelled, which ends each pass's reminder and follow-up
     * quietly; everyone with a yes is told, with one other plan that fits if there is one.
     * Otherwise the greeter, if any, gets the count and the others' first names. Safe to repeat:
     * a plan already cancelled is told again, keyed, so nobody gets it twice.
     */
    async callSession(planId: string, greeter: string | null): Promise<"off" | "on"> {
      const [plan] = await sql<Plan[]>`select * from plans where id = ${planId}`;
      if (!plan) throw gone(`plan ${planId}`);
      const coming = await sql<{ passId: string; personId: string }[]>`
        select p.id as pass_id, p.person_id
        from passes p join people pe on pe.id = p.person_id
        where p.plan_id = ${planId} and p.status = 'accepted' and pe.status = 'active'`;
      const today = sameDay(new Date(), plan.startsAt, plan.timezone);

      if (plan.status === "cancelled" || coming.length < SESSION.minStillIn) {
        await sql`update plans set status = 'cancelled' where id = ${planId} and status = 'live'`;
        const words = [plan.title, ...plan.tags].join(" ");
        for (const c of coming) {
          const [other] = await sql<Plan[]>`
            select pl.* from plans_for(${c.personId}, ${words}, now(),
                                    now() + make_interval(days => ${SESSION.otherPlanDays})) pl
            where offerable_at_once(pl) order by pl.starts_at limit 1`;
          const body = copy.callOff(plan, today, other);
          await text(c.personId, "call_off", body, `call-off:${c.passId}`, c.passId);
        }
        return "off";
      }

      const [g] = await sql<{ personId: string }[]>`
        select person_id from passes where id = ${greeter} and status = 'accepted'`;
      // No greeter, or theirs was a no to "still in?": it goes ahead without one, as when nobody
      // says yes the day before (the owner's choice, 2026-12-21).
      if (!greeter || !g) return "on";
      const names = await sql<{ firstName: string }[]>`
        select pe.first_name from passes p join people pe on pe.id = p.person_id
        where p.plan_id = ${planId} and p.status = 'accepted' and p.id <> ${greeter}
          and pe.status = 'active'
          and not exists (select 1 from blocks b
                          where b.person_a = least(pe.id, ${g.personId}::uuid)
                            and b.person_b = greatest(pe.id, ${g.personId}::uuid))
        order by p.answered_at`;
      const body = copy.headcount(
        plan,
        coming.length,
        names.map((n) => n.firstName),
      );
      await text(g.personId, "headcount", body, `headcount:${greeter}`, greeter);
      return "on";
    },
  };
}
