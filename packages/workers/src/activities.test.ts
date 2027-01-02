// The activities' SQL against a real Postgres, migrated by `pnpm db:up`. Runs when
// DATABASE_URL is set (CI sets it); skipped otherwise.

import { copy, fromLocal, nextTextingTime, standingAskDue } from "@overlap/shared";
import postgres from "postgres";
import { afterAll, describe, expect, test } from "vitest";
import { createActivities } from "./activities.ts";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("activities against Postgres", () => {
  const sql = postgres(url ?? "", { transform: postgres.camel, onnotice: () => {} });
  const act = createActivities(sql);
  const phone = `+1604555${String(Date.now()).slice(-4)}`;
  const otherPhone = `+1604558${String(Date.now()).slice(-4)}`; // the second member, for blocks
  const thirdPhone = `+1604559${String(Date.now()).slice(-4)}`; // a third, who has stopped
  const fourthPhone = `+1604557${String(Date.now()).slice(-4)}`;
  const startsAt = new Date(Date.now() + 3 * 86_400_000);

  async function clear() {
    await sql`delete from people where phone in (${phone}, ${otherPhone}, ${thirdPhone}, ${fourthPhone})`; // passes, requests and blocks cascade
    await sql`delete from plans where venue = 'Test Beach'`;
    await sql`delete from series where venue = 'Test Beach'`; // after its sessions
  }

  afterAll(async () => {
    await clear();
    await sql.end();
  });

  // Its own city: the request search matches any live plan in the member's city, so a local
  // run's plans in Vancouver (pnpm story, a by-hand test) would be found too.
  const CITY = "Workers Test City";

  async function seed() {
    await clear();
    const [person] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${phone}, 'Sam', ${CITY}, 'America/Vancouver') returning id`;
    const [plan] = await sql<{ id: string }[]>`
      insert into plans (title, tags, city, timezone, venue, meet_point, starts_at)
      values ('5k run + coffee', '{running}', ${CITY}, 'America/Vancouver', 'Test Beach',
              'the pool steps', ${startsAt}) returning id`;
    if (!person || !plan) throw new Error("seed failed");
    return { personId: person.id, planId: plan.id };
  }

  test("a session's greeter: candidates, one ask, a yes gets the others' first names", async () => {
    const { personId, planId } = await seed();
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone, status)
      values (${otherPhone}, 'Ana', ${CITY}, 'America/Vancouver', 'active') returning id`;
    await sql`update people set status = 'active' where id = ${personId}`;
    const [series] = await sql<{ id: string }[]>`
      insert into series (title, city, timezone, venue, meet_point, weekday, starts_at, minutes,
                          capacity, created_by)
      values ('Run', ${CITY}, 'America/Vancouver', 'Test Beach', 'steps', 4, '18:00', 60, 8, 'test')
      returning id`;
    const seriesId = series?.id ?? "";
    // Last week's session, which Sam greeted; this week's is the seeded plan.
    const [earlier] = await sql<{ id: string }[]>`
      insert into plans (title, city, timezone, venue, meet_point, starts_at, series_id, hosted, status)
      values ('Run', ${CITY}, 'America/Vancouver', 'Test Beach', 'steps',
              now() - interval '7 days', ${seriesId}, true, 'done') returning id`;
    await sql`update plans set series_id = ${seriesId}, hosted = true where id = ${planId}`;
    const pass = async (person: string, plan: string, greeter: string | null = null) => {
      const [row] = await sql<{ id: string }[]>`
        insert into passes (person_id, plan_id, reason, fit, status, answered_at, greeter,
                            greeter_asked_at)
        values (${person}, ${plan}, 'You said runs.', 'good', 'accepted', now(), ${greeter},
                ${greeter ? new Date() : null})
        returning id`;
      return row?.id ?? "";
    };
    await pass(personId, earlier?.id ?? "", "yes");
    const sam = await pass(personId, planId);
    const ana = await pass(other?.id ?? "", planId);
    // Bo said yes, then stopped texts: never asked, never named.
    const [stopped] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone, status)
      values (${thirdPhone}, 'Bo', ${CITY}, 'America/Vancouver', 'stopped') returning id`;
    const bo = await pass(stopped?.id ?? "", planId);
    try {
      expect(await act.comingSessions()).toContain(planId);
      expect((await act.getSessionPlan(planId)).status).toBe("live");
      const candidates = await act.greeterCandidates(planId);
      expect(candidates.map((c) => [c.passId, c.greetedBefore, c.asked]).sort()).toEqual(
        [
          [sam, true, false],
          [ana, false, false],
        ].sort(),
      );
      expect(candidates.map((c) => c.host)).toEqual([false, false]); // overlap's own plan

      // A plan Ana started, so Ana is its host. Proposed, it has no session until it's approved.
      await sql`update plans set host_id = ${other?.id ?? ""}, status = 'proposed' where id = ${planId}`;
      expect(await act.comingSessions()).not.toContain(planId);
      const hosts = (await act.greeterCandidates(planId)).filter((c) => c.host);
      expect(hosts.map((c) => c.passId)).toEqual([ana]);
      await sql`update plans set host_id = null, status = 'live' where id = ${planId}`;

      await act.askGreeter(sam);
      await act.askGreeter(sam); // a retry: one text
      await act.answerGreeter(ana, true); // never asked: nothing
      await act.answerGreeter(sam, true);
      await act.answerGreeter(sam, true); // a retry: one text
      const texts = await sql<{ kind: string; body: string }[]>`
        select kind, body from messages where pass_id in (${sam}, ${ana}) order by created_at`;
      expect(texts.map((t) => t.kind)).toEqual(["greeter_ask", "greeter_names"]);
      expect(texts[1]?.body).toBe("Thanks, Sam. Coming so far: Ana.");
      const greeters = await sql<{ id: string; greeter: string | null }[]>`
        select id, greeter from passes where id in (${sam}, ${ana})`;
      expect(Object.fromEntries(greeters.map((g) => [g.id, g.greeter]))).toEqual({
        [sam]: "yes",
        [ana]: null,
      });

      // A block resolved after both said yes: Ana, asked now, isn't told Sam's name.
      const [a, b] = [personId, other?.id ?? ""].sort();
      await sql`insert into blocks (person_a, person_b) values (${a ?? ""}, ${b ?? ""})`;
      await act.askGreeter(ana);
      await act.answerGreeter(ana, true);
      const [anaNames] = await sql<{ body: string }[]>`
        select body from messages where pass_id = ${ana} and kind = 'greeter_names'`;
      expect(anaNames?.body).toBe(copy.greeterNames("Ana", []));

      // A pass that is no longer a yes isn't asked.
      await sql`update passes set status = 'cant_make_it' where id = ${bo}`;
      await act.askGreeter(bo);
      const [boPass] = await sql<{ greeter: string | null }[]>`
        select greeter from passes where id = ${bo}`;
      expect(boPass?.greeter).toBeNull();
    } finally {
      await clear();
      await sql`delete from plans where series_id = ${seriesId}`;
      await sql`delete from series where id = ${seriesId}`;
    }
  });

  test("still in? once each; three still in goes ahead, two calls it off with another plan", async () => {
    const { personId, planId } = await seed();
    const member = async (phoneNo: string, name: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone, status)
        values (${phoneNo}, ${name}, ${CITY}, 'America/Vancouver', 'active') returning id`;
      return row?.id ?? "";
    };
    await sql`update people set status = 'active' where id = ${personId}`;
    const pass = async (person: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into passes (person_id, plan_id, reason, fit, status, answered_at)
        values (${person}, ${planId}, 'You said runs.', 'good', 'accepted', now()) returning id`;
      return row?.id ?? "";
    };
    const sam = await pass(personId);
    const ana = await pass(await member(otherPhone, "Ana"));
    const bo = await pass(await member(thirdPhone, "Bo"));
    // Another run in two days, approved: what Sam and Ana are offered if this one is off.
    await sql`
      insert into plans (title, tags, city, timezone, venue, meet_point, starts_at, approved_at)
      values ('Sunset run', '{running}', ${CITY}, 'America/Vancouver', 'Test Beach', 'the pier',
              now() + interval '2 days', now())`;
    const texts = async (kind: string) =>
      sql<{ passId: string; body: string }[]>`
        select pass_id, body from messages where kind = ${kind} and pass_id in (${sam}, ${ana}, ${bo})`;

    await act.answerStillIn(bo, false); // not asked yet: nothing
    await act.askStillIn(planId);
    await act.askStillIn(planId); // a retry: one text each
    expect((await texts("still_in")).length).toBe(3);

    await act.answerStillIn(ana, true);
    expect(await act.callSession(planId, sam)).toBe("on");
    await act.callSession(planId, sam); // a retry: one headcount
    expect((await texts("headcount")).map((t) => [t.passId, t.body])).toEqual([
      [sam, "3 still in: Ana, Bo. Meet at the pool steps."],
    ]);

    // A greeter who said no: three others are still in, so it goes ahead, with no headcount.
    const cy = await pass(await member(fourthPhone, "Cy"));
    await act.askStillIn(planId);
    await act.answerStillIn(cy, false);
    expect(await act.callSession(planId, cy)).toBe("on");
    const [cyCount] =
      await sql`select 1 from messages where kind = 'headcount' and pass_id = ${cy}`;
    expect(cyCount).toBeUndefined();

    await act.answerStillIn(bo, false);
    await act.answerStillIn(bo, true); // only the first answer counts
    const [boPass] = await sql<{ status: string; stillIn: boolean }[]>`
      select status, still_in from passes where id = ${bo}`;
    expect(boPass).toEqual({ status: "cant_make_it", stillIn: false });

    expect(await act.callSession(planId, sam)).toBe("off");
    expect(await act.callSession(planId, sam)).toBe("off"); // a retry: no second text
    const [plan] = await sql<{ status: string }[]>`select status from plans where id = ${planId}`;
    expect(plan?.status).toBe("cancelled");
    const off = await texts("call_off");
    expect(off.map((t) => t.passId).sort()).toEqual([sam, ana].sort()); // not Bo, who said no
    expect(off[0]?.body).toMatch(
      /is off: too few could make it\. Sunset run is on .* at Test Beach\./,
    );
  });

  test("a pass: plan, rules, status times, texts sent once, feedback", async () => {
    const { personId, planId } = await seed();
    const [pass] = await sql<{ id: string }[]>`
      insert into passes (person_id, plan_id, reason, fit)
      values (${personId}, ${planId}, 'You said easy evening runs.', 'good') returning id`;
    const id = pass?.id ?? "";

    expect(await act.getPassPlan(id)).toEqual({
      startsAt: startsAt.getTime(),
      timezone: "America/Vancouver",
      status: "live",
    });
    expect(await act.canSend(id)).toEqual({ ok: true });

    await act.sendPassText(id, "offer");
    await act.sendPassText(id, "offer"); // a retry
    await act.setPassStatus(id, "sent");
    const texts = await sql<{ body: string; status: string }[]>`
      select body, status from messages where pass_id = ${id}`;
    expect(texts).toHaveLength(1);
    expect(texts[0]?.status).toBe("dry_run");
    expect(texts[0]?.body).toMatch(
      /^\w{3} \d.*5k run \+ coffee at Test Beach\. You said easy evening runs\. Want in\?\noverlap\. STOP to stop texts$/,
    );

    await act.setPassStatus(id, "accepted");
    // The yes offers the forwarded link once the web's address is set (decision 0035, item 4).
    const yes = async () => {
      const [m] = await sql<{ body: string }[]>`
        delete from messages where pass_id = ${id} and kind = 'youre_in' returning body`;
      return m?.body;
    };
    await act.sendPassText(id, "youre_in");
    expect(await yes()).toMatch(/at the pool steps\.$/);
    await createActivities(sql, undefined, undefined, "https://web.example/").sendPassText(
      id,
      "youre_in",
    );
    const [pass2] = await sql<{ shareToken: string }[]>`
      select share_token from passes where id = ${id}`;
    expect(await yes()).toMatch(
      `at the pool steps. Going with a friend? Send them this: https://web.example/p/${pass2?.shareToken}`,
    );

    await act.recordFeedback(id, "loved", "a bit fast though", true);
    const [row] =
      await sql`select status, sent_at, answered_at, feedback, feedback_note, see_again from passes where id = ${id}`;
    expect(row).toMatchObject({
      status: "accepted",
      feedback: "loved",
      feedbackNote: "a bit fast though",
      seeAgain: true,
    });
    expect(row?.sentAt).toBeInstanceOf(Date);
    expect(row?.answeredAt).toBeInstanceOf(Date);

    // A yes taken back gets no reminder or follow-up, even from a workflow that missed the
    // signal (it started before "can't make it" was deployed).
    await act.setPassStatus(id, "cant_make_it");
    await act.sendPassText(id, "reminder");
    await act.sendPassText(id, "follow_up");
    expect(
      await sql`select 1 from messages where pass_id = ${id} and kind in ('reminder', 'follow_up')`,
    ).toHaveLength(0);
    await act.setPassStatus(id, "accepted");

    // A stopped member gets nothing more, whatever a workflow asks for.
    await sql`update people set status = 'stopped' where id = ${personId}`;
    await act.sendPassText(id, "reminder");
    expect(
      await sql`select 1 from messages where pass_id = ${id} and kind = 'reminder'`,
    ).toHaveLength(0);
    expect(await act.canSend(id)).toEqual({ ok: false, reason: "not_active" });

    // A deleted pass is "Gone", which Temporal won't retry.
    await expect(act.getPassPlan(crypto.randomUUID())).rejects.toMatchObject({
      type: "Gone",
      nonRetryable: true,
    });
  });

  test("capacity: the 9th yes for 8 places is full and told so; two at once for the last place", async () => {
    const { personId, planId } = await seed();
    const found = async () =>
      (
        await sql`select 1 from plans_for(${personId}, '', now(), now() + interval '7 days')
                  where id = ${planId}`
      ).length;
    // + one digit each; random, so a rerun or a crashed run's rows don't collide.
    const extra = `+1604554${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
    try {
      await sql`update plans set capacity = 8 where id = ${planId}`;
      const people = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        select ${extra} || i, 'Member', ${CITY}, 'America/Vancouver' from generate_series(0, 8) i
        returning id`;
      expect(people).toHaveLength(9);
      const passes = await sql<{ id: string }[]>`
        insert into passes (person_id, plan_id, reason, fit, status)
        select id, ${planId}, 'You said runs.', 'good', 'sent' from people where phone like ${`${extra}_`}
        returning id`;
      const ids = passes.map((p) => p.id);
      for (const id of ids.slice(0, 7)) await act.setPassStatus(id, "accepted");
      expect(await found()).toBe(1); // a place left: still found
      // Two yeses for the last place at once: one gets it.
      await Promise.all(ids.slice(7, 9).map((id) => act.setPassStatus(id, "accepted")));
      const statuses = await sql<{ status: string }[]>`
        select status from passes where plan_id = ${planId} order by status`;
      expect(statuses.map((s) => s.status)).toEqual([...Array(8).fill("accepted"), "full"]);
      expect(await found()).toBe(0); // full: hidden from everyone else

      const [full] = await sql<{ id: string }[]>`
        select id from passes where plan_id = ${planId} and status = 'full'`;
      await act.sendPassText(full?.id ?? "", "youre_in");
      const [text] = await sql<{ body: string; kind: string }[]>`
        select body, kind from messages where pass_id = ${full?.id ?? ""}`;
      expect(text).toEqual({ body: copy.itsFull(), kind: "full" });
      // Its own key: should a retry find a place free, "You're in" isn't lost to the full text's.
      await sql`update plans set capacity = 9 where id = ${planId}`;
      await act.setPassStatus(full?.id ?? "", "accepted");
      await act.sendPassText(full?.id ?? "", "youre_in");
      expect(
        await sql`select 1 from messages where pass_id = ${full?.id ?? ""} and kind = 'youre_in'`,
      ).toHaveLength(1);
      // A retried accept of one already in keeps its place.
      await act.setPassStatus(ids[0] ?? "", "accepted");
      expect(
        await sql`select 1 from passes where id = ${ids[0] ?? ""} and status = 'accepted'`,
      ).toHaveLength(1);
    } finally {
      await sql`delete from people where phone like ${`${extra}_`}`;
    }
  });

  test("Tuesday's matching: returners first whatever their words, a different group and a block left out", async () => {
    await seed();
    const prefix = `+1604553${String(Date.now()).slice(-3)}`; // + one digit each
    try {
      const [series] = await sql<{ id: string }[]>`
        insert into series (title, city, timezone, venue, meet_point, weekday, starts_at, minutes,
                            capacity, created_by)
        values ('Thursday run + coffee', ${CITY}, 'America/Vancouver', 'Test Beach',
                'the pool steps', 4, '18:30', 90, 8, 'test')
        returning id`;
      const session = async (days: number, status = "live") => {
        const [row] = await sql<{ id: string }[]>`
          insert into plans (title, tags, city, timezone, venue, meet_point, starts_at, series_id,
                             hosted, approved_at, capacity, status)
          values ('Thursday run + coffee', '{running}', ${CITY}, 'America/Vancouver', 'Test Beach',
                  'the pool steps', now() + ${`${days} days`}::interval, ${series?.id ?? ""}, true,
                  now(), 8, ${status})
          returning id`;
        return row?.id ?? "";
      };
      const last = await session(-11, "done"); // as the import leaves a session that's over
      await session(-4, "cancelled"); // called off since: not "last time"
      const next = await session(3);
      const member = async (digit: number, about: string, status = "active") => {
        const [row] = await sql<{ id: string }[]>`
          insert into people (phone, first_name, city, timezone, about, status)
          values (${prefix + digit}, 'Member', ${CITY}, 'America/Vancouver', ${about}, ${status})
          returning id`;
        return row?.id ?? "";
      };
      const came = (personId: string, feedback: string, seeAgain: boolean | null) =>
        sql`insert into passes (person_id, plan_id, reason, fit, status, feedback, see_again)
            values (${personId}, ${last}, 'x', 'good', 'accepted', ${feedback}, ${seeAgain})`;

      const returner = await member(0, "pottery and quiet cafes"); // her words don't match
      await came(returner, "loved", null);
      await sql`insert into passes (person_id, plan_id, reason, fit, status)
                values (${returner}, ${last}, 'x', 'good', 'declined')`; // an earlier no: once only
      const words = await member(1, "easy evening runs, 8 months sober");
      const otherGroup = await member(2, "running");
      await came(otherGroup, "loved", false); // "I'd try a different group"
      const notForMe = await member(3, "pottery");
      await came(notForMe, "not_for_me", null); // not a returner, and no words that match
      const blocked = await member(4, "running");
      const going = await member(5, "running"); // already has a yes for the next one
      await sql`insert into passes (person_id, plan_id, reason, fit, status)
                values (${going}, ${next}, 'x', 'good', 'accepted')`;
      const [a, b] = [blocked, going].sort();
      await sql`insert into blocks (person_a, person_b) values (${a ?? ""}, ${b ?? ""})`;
      await member(6, ""); // no words
      await member(7, "running", "stopped");

      const matches = (await act.sessionMatches()).filter((m) => m.planId === next);
      expect(matches.map((m) => [m.personId, m.returner])).toEqual([
        [returner, true],
        [words, false],
      ]);

      for (const m of matches) expect(await act.queueSessionPass(m)).toBe(true);
      expect(await act.queueSessionPass(matches[0] as (typeof matches)[0])).toBe(true); // a retry
      const passes = await sql<
        { personId: string; reason: string; textReason: string | null; fit: string }[]
      >`
        select person_id, reason, text_reason, fit from passes
        where plan_id = ${next} and status = 'suggested' and not asked order by fit desc`;
      expect(passes).toEqual([
        {
          personId: returner,
          reason: copy.reasonCameLastTime(),
          textReason: null,
          fit: "strong",
        },
        {
          personId: words,
          reason: copy.reasonFromAbout("easy evening runs, 8 months sober"),
          textReason: copy.reasonMightSuit(), // "sober" stays off the text (0030)
          fit: "maybe",
        },
      ]);
      // Matched once: next Tuesday finds a pass already there.
      expect((await act.sessionMatches()).filter((m) => m.planId === next)).toEqual([]);
    } finally {
      await sql`delete from people where phone like ${`${prefix}_`}`;
    }
  });

  test("'people from last time are invited' only once two others have been sent theirs", async () => {
    const { personId, planId } = await seed();
    const pass = async (person: string, fit: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into passes (person_id, plan_id, reason, fit, status)
        values (${person}, ${planId}, 'You said easy evening runs.', ${fit}, 'approved')
        returning id`;
      return row?.id ?? "";
    };
    const returners: string[] = [];
    try {
      for (const digit of [0, 1]) {
        const [row] = await sql<{ id: string }[]>`
          insert into people (phone, first_name, city, timezone)
          values (${`+1604555777${digit}`}, 'Ana', ${CITY}, 'America/Vancouver') returning id`;
        returners.push(await pass(row?.id ?? "", "strong"));
      }
      const [ana = "", bo = ""] = returners;
      const id = await pass(personId, "maybe");
      const body = async (of: string) => {
        await act.sendPassText(of, "offer");
        const [text] = await sql<{ body: string }[]>`
          select body from messages where pass_id = ${of} and kind = 'offer'`;
        // Read once: the next call words it afresh.
        if (of === id) await sql`delete from messages where pass_id = ${of}`;
        return text?.body ?? "";
      };
      const LINE = "People from last time are invited.";

      // Both approved, neither sent: this one waits for them, and can't say they're invited.
      expect(await act.lastTimeGoesFirst(id)).toBe(true);
      expect(await act.lastTimeGoesFirst(ana)).toBe(false);
      // Only one approved: the line couldn't appear, so there's nothing to wait for.
      await sql`update passes set status = 'suggested' where id = ${bo}`;
      expect(await act.lastTimeGoesFirst(id)).toBe(false);
      await sql`update passes set status = 'approved' where id = ${bo}`;
      expect(await body(id)).not.toContain(LINE);

      expect(await body(ana)).not.toContain(LINE);
      expect(await body(id)).not.toContain(LINE); // one person isn't "people"
      expect(await body(bo)).not.toContain(LINE); // only Ana besides them
      await act.setPassStatus(ana, "sent");
      expect(await act.lastTimeGoesFirst(id)).toBe(true); // one sent, one to go
      await sql`update passes set status = 'cant_make_it' where id = ${ana}`;
      expect(await act.lastTimeGoesFirst(id)).toBe(true); // still invited, whatever they said
      await act.setPassStatus(bo, "sent");
      expect(await act.lastTimeGoesFirst(id)).toBe(false);

      const text = await body(id);
      expect(text).toContain(LINE);
      expect(text).not.toContain("Ana");
      // One Twilio refused was never invited.
      await sql`update messages set status = 'failed' where pass_id = ${bo}`;
      expect(await body(id)).not.toContain(LINE);
    } finally {
      await sql`delete from people where phone like '+1604555777_'`;
    }
  });

  test("a request queues one pass for a plan whose words match, safely retried", async () => {
    const { personId, planId } = await seed();
    const [request] = await sql<{ id: string }[]>`
      insert into requests (person_id, text, expires_at)
      values (${personId}, 'anyone up for a run thursday evening?', ${new Date(startsAt.getTime() + 86_400_000)})
      returning id`;
    const requestId = request?.id ?? "";
    const passId = crypto.randomUUID();

    expect(await act.getRequest(requestId)).toEqual({ expiresAt: startsAt.getTime() + 86_400_000 });
    // false: the pass exists, and waits for a person (its plan isn't approved).
    expect(await act.queuePassForRequest(requestId, passId)).toBe(false);
    expect(await act.queuePassForRequest(requestId, passId)).toBe(false); // a retry
    expect(await act.queuePassForRequest(requestId, crypto.randomUUID())).toBeNull(); // offered already
    const passes = await sql<
      { reason: string; workflowId: string; asked: boolean; status: string }[]
    >`select reason, workflow_id, asked, status from passes where person_id = ${personId}`;
    expect(passes).toEqual([
      {
        reason: copy.reasonFromRequest("anyone up for a run thursday evening?"),
        workflowId: `pass-${passId}`,
        asked: true, // they asked, so it doesn't count against the weekly limit
        status: "suggested",
      },
    ]);

    // A plan a person approved goes at once (decision 0036): approved already, no option number.
    await sql`delete from passes where person_id = ${personId}`;
    await sql`update plans set approved_at = now() where id = ${planId}`;
    const atOnce = crypto.randomUUID();
    expect(await act.queuePassForRequest(requestId, atOnce)).toBe(true);
    expect(await sql`select status, option_no from passes where id = ${atOnce}`).toEqual([
      { status: "approved", optionNo: null },
    ]);

    await act.setRequestStatus(requestId, "expired");
    await act.sendRequestExpired(requestId);
    await act.sendRequestExpired(requestId);
    expect(
      await sql`select 1 from messages where idempotency_key = ${`request:${requestId}:expired`}`,
    ).toHaveLength(1);
  });

  test("a request with no words queues nothing, though plans_for would match every plan", async () => {
    const { personId } = await seed();
    const [request] = await sql<{ id: string }[]>`
      insert into requests (person_id, text, expires_at)
      values (${personId}, ${" \n\t "}, ${new Date(startsAt.getTime() + 86_400_000)}) returning id`;
    expect(await act.queuePassForRequest(request?.id ?? "", crypto.randomUUID())).toBeNull();
  });

  test("a block: the request finds nothing where the other is going, and a queued pass doesn't go out", async () => {
    const { personId, planId } = await seed();
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
    const otherId = other?.id ?? "";
    await sql`
      insert into passes (person_id, plan_id, reason, fit, status)
      values (${otherId}, ${planId}, 'You said runs.', 'good', 'accepted')`;
    const [request] = await sql<{ id: string }[]>`
      insert into requests (person_id, text, expires_at)
      values (${personId}, 'a run this week', ${new Date(startsAt.getTime() + 86_400_000)})
      returning id`;
    const block = () => sql`
      insert into blocks (person_a, person_b)
      values (least(${personId}::uuid, ${otherId}::uuid), greatest(${personId}::uuid, ${otherId}::uuid))`;

    await block();
    expect(await act.queuePassForRequest(request?.id ?? "", crypto.randomUUID())).toBeNull();

    // Without the block the same request finds the plan; a block made afterwards stops the send.
    await sql`delete from blocks where ${personId} in (person_a, person_b)`;
    const passId = crypto.randomUUID();
    expect(await act.queuePassForRequest(request?.id ?? "", passId)).toBe(false);
    expect(await act.canSend(passId)).toEqual({ ok: true });
    await block();
    expect(await act.canSend(passId)).toEqual({ ok: false, reason: "not_available" });
  });

  test("the weekly limit counts unasked passes only, and the text uses text_reason", async () => {
    const { personId, planId } = await seed();
    // Two unasked passes already sent this week, each for its own plan.
    for (const title of ["Games night", "Book swap"]) {
      await sql`
        with pl as (
          insert into plans (title, city, timezone, venue, meet_point, starts_at)
          values (${title}, ${CITY}, 'America/Vancouver', 'Test Beach', 'the door', ${startsAt})
          returning id
        )
        insert into passes (person_id, plan_id, reason, fit, status, sent_at)
        select ${personId}, pl.id, 'x', 'good', 'sent', now() from pl`;
    }
    const insert = (asked: boolean) => sql<{ id: string }[]>`
      insert into passes (person_id, plan_id, reason, text_reason, fit, asked)
      values (${personId}, ${planId}, 'You said eight months sober.', 'You said easy evening runs.',
              'good', ${asked})
      returning id`;

    const [unasked] = await insert(false);
    expect(await act.canSend(unasked?.id ?? "")).toEqual({ ok: false, reason: "weekly_limit" });
    await sql`delete from passes where id = ${unasked?.id ?? ""}`;

    const [asked] = await insert(true);
    const id = asked?.id ?? "";
    expect(await act.canSend(id)).toEqual({ ok: true });
    await act.sendPassText(id, "offer");
    const [text] = await sql<{ body: string }[]>`select body from messages where pass_id = ${id}`;
    expect(text?.body).toContain("You said easy evening runs.");
    expect(text?.body).not.toContain("sober");
  });

  test("passes let go at the same moment don't all count themselves under the weekly limit", async () => {
    const { personId } = await seed();
    const ids: string[] = [];
    for (const title of ["Games night", "Book swap", "Pottery"]) {
      const [row] = await sql<{ id: string }[]>`
        with pl as (
          insert into plans (title, city, timezone, venue, meet_point, starts_at)
          values (${title}, ${CITY}, 'America/Vancouver', 'Test Beach', 'the door', ${startsAt})
          returning id
        )
        insert into passes (person_id, plan_id, reason, fit, status)
        select ${personId}, pl.id, 'x', 'good', 'approved' from pl returning id`;
      ids.push(row?.id ?? "");
    }
    // "Approve all" on three sessions in the evening: all three wake at 9 am.
    const first = await Promise.all(ids.map((id) => act.canSend(id)));
    expect(first.filter((can) => can.ok)).toHaveLength(2);
    // A retry gets the same answer: a pass doesn't count itself.
    expect(await Promise.all(ids.map((id) => act.canSend(id)))).toEqual(first);
  });

  test("a pass takes its place in the week only if its plan is still on", async () => {
    const { personId } = await seed();
    const counted = async (status: string, startsAt: Date) => {
      const [row] = await sql<{ id: string }[]>`
        with pl as (
          insert into plans (title, city, timezone, venue, meet_point, starts_at, status)
          values ('Games night', ${CITY}, 'America/Vancouver', 'Test Beach', 'the door',
                  ${startsAt}, ${status})
          returning id
        )
        insert into passes (person_id, plan_id, reason, fit, status)
        select ${personId}, pl.id, 'x', 'good', 'approved' from pl returning id`;
      const id = row?.id ?? "";
      expect(await act.canSend(id)).toEqual({ ok: true });
      const [pass] = await sql<{ sentAt: Date | null }[]>`
        select sent_at from passes where id = ${id}`;
      return pass?.sentAt != null;
    };
    const soon = new Date(Date.now() + 86_400_000);
    expect(await counted("cancelled", soon)).toBe(false);
    expect(await counted("live", new Date(Date.now() - 60_000))).toBe(false); // started
    expect(await counted("live", soon)).toBe(true);
  });

  test("a request with a sensitive word keeps it off the text, and on the pass page", async () => {
    const { personId } = await seed();
    const words = "I'm 8 months sober, anyone up for a run thursday?";
    const [request] = await sql<{ id: string }[]>`
      insert into requests (person_id, text, expires_at)
      values (${personId}, ${words}, ${new Date(startsAt.getTime() + 86_400_000)}) returning id`;
    const passId = crypto.randomUUID();
    expect(await act.queuePassForRequest(request?.id ?? "", passId)).toBe(false);

    const [pass] = await sql<{ reason: string; textReason: string | null }[]>`
      select reason, text_reason from passes where id = ${passId}`;
    expect(pass?.reason).toBe(copy.reasonFromRequest(words));
    expect(pass?.textReason).toBe(copy.reasonKeptLooking());
    await act.sendPassText(passId, "offer");
    const [text] = await sql<
      { body: string }[]
    >`select body from messages where pass_id = ${passId}`;
    expect(text?.body).toContain(copy.reasonKeptLooking());
    expect(text?.body).not.toContain("sober");
  });

  test("the time maths and Postgres agree on a local time", async () => {
    const t = fromLocal(
      { year: 2026, month: 11, day: 12, hour: 18, minute: 0 },
      "America/Vancouver",
    );
    const [row] = await sql<{ t: Date }[]>`
      select timestamp '2026-11-12 18:00' at time zone 'America/Vancouver' as t`;
    expect(row?.t.getTime()).toBe(t.getTime());
  });
  test("an introduction: the rule read again, names only once it is made, texts sent once", async () => {
    const { personId, planId } = await seed();
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone, wants_company)
      values (${otherPhone}, 'Priya', ${CITY}, 'America/Vancouver', true) returning id`;
    const otherId = other?.id ?? "";
    await sql`
      insert into passes (person_id, plan_id, reason, fit, status, asked)
      select id, ${planId}, 'You asked.', 'good', 'sent', true
      from people where id in (${personId}, ${otherId})`;
    const [row] = await sql<{ id: string }[]>`
      insert into intros (plan_id, asker_id, other_id)
      values (${planId}, ${personId}, ${otherId}) returning id`;
    const id = row?.id ?? "";
    const texts = (who: string) => sql<{ kind: string; body: string }[]>`
      select kind, body from messages where person_id = ${who} and kind like 'intro_%'
      order by created_at, id`;

    expect((await act.getIntroPlan(id)).startsAt).toBe(startsAt.getTime());
    expect(await act.canIntroduce(id, "offer")).toEqual({ ok: true });

    await act.sendIntroText(id, "asker", "offer");
    await act.sendIntroText(id, "asker", "offer"); // a retry
    await act.sendIntroText(id, "other", "offer");
    await act.setIntroStatus(id, "offered");
    const plan = { venue: "Test Beach", startsAt, timezone: "America/Vancouver" } as never;
    expect(await texts(personId)).toEqual([
      { kind: "intro_offer", body: copy.introOffer(plan, true) },
    ]);
    // The other didn't ask, so theirs says how to stop; neither carries a name.
    expect(await texts(otherId)).toEqual([
      { kind: "intro_offer", body: copy.introOffer(plan, false) },
    ]);
    // Its own offer doesn't count against the other's week when the rule is read again.
    expect(await act.canIntroduce(id, "offer")).toEqual({ ok: true });

    // A name can't go out before the introduction is recorded as made.
    await expect(act.sendIntroText(id, "asker", "introduced")).rejects.toThrow("isn't introduced");

    await act.setIntroStatus(id, "introduced", { asker: true, other: true });
    await act.sendIntroText(id, "asker", "introduced");
    await act.sendIntroText(id, "other", "introduced");
    expect((await texts(personId))[1]?.body).toBe(
      "You're walking in with Priya. Meet at the pool steps, " +
        `${copy.when(startsAt, "America/Vancouver")}.`,
    );
    expect((await texts(otherId))[1]?.body).toContain("walking in with Sam.");
    const [saved] = await sql`
      select status, asker_yes, other_yes, offered_at is not null as offered from intros where id = ${id}`;
    expect(saved).toEqual({ status: "introduced", askerYes: true, otherYes: true, offered: true });

    // A block between them stops it at either step; so does the other stopping.
    await sql`
      insert into blocks (person_a, person_b)
      values (least(${personId}::uuid, ${otherId}::uuid), greatest(${personId}::uuid, ${otherId}::uuid))`;
    expect(await act.canIntroduce(id, "release")).toEqual({ ok: false, reason: "not_available" });
    await sql`delete from blocks where person_a in (${personId}, ${otherId})`;
    await sql`update people set status = 'stopped' where id = ${otherId}`;
    expect(await act.canIntroduce(id, "release")).toEqual({ ok: false, reason: "not_available" });

    // A deleted member takes the introduction with them, and the workflow ends on "Gone".
    await sql`delete from people where id = ${otherId}`;
    await expect(act.getIntroPlan(id)).rejects.toThrow("no intro");
  });

  // The daily import (design 0005, section 5). The feed is text handed in: tests never fetch.

  const SOURCE_URL = "https://feeds.test/workers-test.ics";
  const vevent = (uid: string, title: string, start: Date, place = "Test Hall, 1 Main St") =>
    [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `SUMMARY:${title}`,
      `DTSTART:${start.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
      `LOCATION:${place}`,
      "URL:https://feeds.test/e",
      "END:VEVENT",
    ].join("\r\n");
  const calendar = (...events: string[]) =>
    ["BEGIN:VCALENDAR", ...events, "END:VCALENDAR"].join("\r\n");

  test("an import adds plans once, updates a changed event and records a feed it can't read", async () => {
    await sql`delete from plans where source_id in (select id from sources where url = ${SOURCE_URL})`;
    await sql`delete from sources where url = ${SOURCE_URL}`;
    const [source] = await sql<{ id: string }[]>`
      insert into sources (name, url, city, timezone)
      values ('Workers test feed', ${SOURCE_URL}, ${CITY}, 'America/Vancouver') returning id`;
    const id = source?.id ?? "";
    const soon = new Date(Date.now() + 2 * 86_400_000);
    const past = new Date(Date.now() - 86_400_000);

    let feedText = calendar(
      vevent("a", "Board games", soon),
      vevent("b", "Life drawing", soon),
      vevent("old", "Last night's talk", past),
      vevent("hidden", "Secret dinner", soon, "https://feeds.test/e"),
    );
    const importer = createActivities(sql, undefined, async (url) => {
      expect(url).toBe(SOURCE_URL);
      return feedText;
    });
    const plans = () => sql<{ title: string; status: string; approvedAt: Date | null }[]>`
      select title, status, approved_at from plans where source_id = ${id} order by source_event_id`;

    expect(await importer.listImportSources()).toContain(id);
    // The past event and the one with no place are left out.
    expect(await importer.importSource(id)).toEqual({ plans: 2, skipped: 2, error: null });
    await importer.importSource(id); // tomorrow's run, or a retry
    expect((await plans()).map((p) => p.title)).toEqual(["Board games", "Life drawing"]);
    // An imported plan hasn't been looked at by a person, and has no meeting point.
    const [first] = await sql<{ approvedAt: Date | null; meetPoint: string; sourceUrl: string }[]>`
      select approved_at, meet_point, source_url from plans where source_id = ${id} limit 1`;
    expect(first).toEqual({ approvedAt: null, meetPoint: "", sourceUrl: "https://feeds.test/e" });

    // A changed event updates its plan, and leaves a person's decisions alone.
    await sql`update plans set approved_at = now(), status = 'cancelled'
              where source_id = ${id} and source_event_id = 'a'`;
    feedText = calendar(vevent("a", "Board games, new room", soon));
    await importer.importSource(id);
    const after = await plans();
    expect(after.map((p) => p.title)).toEqual(["Board games, new room", "Life drawing"]);
    expect(after[0]?.status).toBe("cancelled");
    expect(after[0]?.approvedAt).not.toBeNull();

    // A page that isn't a calendar, and a feed that fails: recorded, not thrown, nothing lost.
    feedText = "<html>Sign in</html>";
    expect(await importer.importSource(id)).toEqual({
      plans: 0,
      skipped: 0,
      error: "not a calendar",
    });
    const failing = createActivities(sql, undefined, async () => {
      throw new Error("the feed answered 503");
    });
    expect((await failing.importSource(id)).error).toBe("the feed answered 503");
    const [recorded] = await sql<{ lastError: string | null; lastFetchedAt: Date | null }[]>`
      select last_error, last_fetched_at from sources where id = ${id}`;
    expect(recorded?.lastError).toBe("the feed answered 503");
    expect(recorded?.lastFetchedAt).not.toBeNull();
    expect(await plans()).toHaveLength(2);

    // A source that is switched off isn't read.
    await sql`update sources set status = 'off' where id = ${id}`;
    expect(await importer.listImportSources()).not.toContain(id);
    expect((await importer.importSource(id)).error).toMatch(/off/);

    // A plan that is over is marked done; one still to come is not.
    await sql`update plans set status = 'live', starts_at = now() - interval '4 hours'
              where source_id = ${id} and source_event_id = 'a'`;
    expect(await importer.finishPassedPlans()).toBeGreaterThanOrEqual(1);
    expect((await plans()).map((p) => p.status)).toEqual(["done", "live"]);

    // The feed moves a finished plan to a later date: it is live again. A cancelled one stays.
    await sql`update sources set status = 'proposed' where id = ${id}`;
    await sql`update plans set status = 'cancelled' where source_id = ${id} and source_event_id = 'b'`;
    feedText = calendar(vevent("a", "Board games", soon), vevent("b", "Life drawing", soon));
    await importer.importSource(id);
    expect((await plans()).map((p) => p.status)).toEqual(["live", "cancelled"]);

    // An id too long to store is left out, not cut short.
    feedText = calendar(vevent("x".repeat(301), "Long id", soon));
    expect(await importer.importSource(id)).toEqual({ plans: 0, skipped: 1, error: null });

    await sql`delete from plans where source_id = ${id}`;
    await sql`delete from sources where id = ${id}`;
  });

  test("each active series gets its next session once, approved and hosted; a paused one none", async () => {
    const add = async (timezone: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into series (title, city, timezone, venue, meet_point, weekday, starts_at, minutes,
                            capacity, created_by)
        values ('Thursday run + coffee', ${CITY}, ${timezone}, 'Test Beach', 'the pool steps',
                4, '18:30', 90, 8, 'test')
        returning id`;
      return row?.id ?? "";
    };
    const id = await add("America/Vancouver");
    const bad = await add("Mars/Olympus_Mons"); // fails alone; the good one is still made
    const sessions = () => sql<
      { startsAt: Date; endsAt: Date; capacity: number; hosted: boolean; offerable: boolean }[]
    >`
      select starts_at, ends_at, capacity, hosted, offerable_at_once(plans) as offerable
      from plans where series_id = ${id}`;

    expect((await act.makeSessions()).failed).toBeGreaterThanOrEqual(1);
    await act.makeSessions(); // tomorrow's run, or a retry
    const [made, ...more] = await sessions();
    expect(more).toEqual([]);
    expect(made).toMatchObject({ capacity: 8, hosted: true, offerable: true });
    expect((made?.endsAt.getTime() ?? 0) - (made?.startsAt.getTime() ?? 0)).toBe(90 * 60_000);
    expect(made?.startsAt.getTime()).toBeGreaterThan(Date.now());
    await sql`delete from series where id = ${bad}`;

    // The time is changed: the session to come stands, and no second one is made that week.
    await sql`update series set starts_at = '19:00' where id = ${id}`;
    await act.makeSessions();
    expect(await sessions()).toHaveLength(1);

    await sql`delete from plans where series_id = ${id}`;
    await sql`update series set status = 'paused' where id = ${id}`;
    await act.makeSessions();
    expect(await sessions()).toEqual([]);
    await sql`delete from series where id = ${id}`;
  });

  test("the library's feed is read page by page until one is empty, once per event, as free", async () => {
    const url = "https://gateway.bibliocommons.com/v2/libraries/test/rss/events";
    await sql`delete from plans where source_id in (select id from sources where url = ${url})`;
    await sql`delete from sources where url = ${url}`;
    const [source] = await sql<{ id: string }[]>`
      insert into sources (name, url, city, timezone, kind)
      values ('Workers test library', ${url}, ${CITY}, 'America/Vancouver', 'bibliocommons')
      returning id`;
    const id = source?.id ?? "";
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().replace(/\.\d{3}/, "");
    const item = (guid: string, title: string, virtual = false) =>
      `<item><title><![CDATA[${title}]]></title><guid isPermaLink="true">${guid}</guid>` +
      `<bc:start_date>${soon}</bc:start_date><bc:is_virtual>${virtual}</bc:is_virtual>` +
      "<bc:location><bc:name>Kitsilano Branch</bc:name></bc:location></item>";
    const pages = [
      [item("a", "Board games"), item("b", "Online talk", true)],
      [item("a", "Board games"), item("c", "Life drawing")], // "a" moved down a page meanwhile
      [],
    ];
    const asked: string[] = [];
    const importer = createActivities(sql, undefined, async (pageUrl) => {
      asked.push(new URL(pageUrl).searchParams.get("page") ?? "");
      const page = pages[Number(new URL(pageUrl).searchParams.get("page")) - 1] ?? [];
      return `<?xml version="1.0"?><rss><channel>${page.join("")}</channel></rss>`;
    });

    expect(await importer.importSource(id)).toEqual({ plans: 2, skipped: 2, error: null });
    expect(asked).toEqual(["1", "2", "3"]);
    const rows = await sql<{ title: string; priceCents: number | null }[]>`
      select title, price_cents from plans where source_id = ${id} order by source_event_id`;
    expect(rows).toEqual([
      { title: "Board games", priceCents: 0 },
      { title: "Life drawing", priceCents: 0 },
    ]);

    // A server that ignores `page` sends the same page again: the read stops there.
    asked.length = 0;
    const same = createActivities(sql, undefined, async (pageUrl) => {
      asked.push(new URL(pageUrl).searchParams.get("page") ?? "");
      return `<rss><channel>${pages[0]?.join("")}</channel></rss>`;
    });
    expect(await same.importSource(id)).toEqual({ plans: 1, skipped: 1, error: null });
    expect(asked).toEqual(["1", "2"]);

    await sql`delete from plans where source_id = ${id}`;
    await sql`delete from sources where id = ${id}`;
  });

  test("standing asks: a fourth is refused, a dropped one frees a place, and the weekly rule agrees", async () => {
    const { personId } = await seed();
    const keep = (words: string) =>
      sql<{ id: string }[]>`
        insert into standing_asks (person_id, words) values (${personId}, ${words}) returning id`;
    // Before the limit is reached, so the words check is what refuses it (the trigger runs first).
    await expect(keep("   ")).rejects.toThrow("standing_asks_words_check"); // nothing to match
    const [climbing] = await keep("climbing night");
    await keep("pottery");
    await keep("board games");
    await expect(keep("salsa")).rejects.toThrow("standing_ask_limit");

    await sql`update standing_asks set status = 'dropped' where id = ${climbing?.id ?? ""}`;
    await keep("salsa");
    // Taking a dropped one back counts too.
    await expect(
      sql`update standing_asks set status = 'active' where id = ${climbing?.id ?? ""}`,
    ).rejects.toThrow("standing_ask_limit");

    const now = new Date();
    for (const days of [null, 6.9, 7, 8]) {
      const last = days === null ? null : new Date(now.getTime() - days * 86_400_000);
      await sql`update standing_asks set last_sent_at = ${last}
                where person_id = ${personId} and words = 'pottery'`;
      const [row] = await sql<{ due: boolean }[]>`
        select standing_ask_due(a, ${now}) as due from standing_asks a
        where person_id = ${personId} and words = 'pottery'`;
      expect(row?.due).toBe(standingAskDue(last, now));
    }

    // Across the end of DST (Nov 2, 2025; BC has kept daylight time since) in Vancouver's zone:
    // 168.5 hours apart, so due, though the wall clock reads half an hour short of a week.
    const sent = fromLocal(
      { year: 2025, month: 10, day: 29, hour: 12, minute: 0 },
      "America/Vancouver",
    );
    const later = fromLocal(
      { year: 2025, month: 11, day: 5, hour: 11, minute: 30 },
      "America/Vancouver",
    );
    const [dst] = await sql.begin(async (tx) => {
      await tx`set local time zone 'America/Vancouver'`;
      await tx`update standing_asks set last_sent_at = ${sent}
               where person_id = ${personId} and words = 'pottery'`;
      return tx<{ due: boolean }[]>`
        select standing_ask_due(a, ${later}) as due from standing_asks a
        where person_id = ${personId} and words = 'pottery'`;
    });
    expect(standingAskDue(sent, later)).toBe(true);
    expect(dst?.due).toBe(true);
  });

  test("a standing ask's match: soonest plan, a pass once, then nothing for a week; a blocked plan is skipped", async () => {
    const { personId } = await seed();
    const plan = async (
      title: string,
      tags: string,
      days: number,
      approved: boolean,
      tz = "America/Vancouver",
    ) => {
      const [row] = await sql<{ id: string }[]>`
        insert into plans (title, tags, city, timezone, venue, meet_point, starts_at, approved_at)
        values (${title}, ${tags}::text[], ${CITY}, ${tz}, 'Test Beach', 'the gate',
                ${new Date(Date.now() + days * 86_400_000)}, ${approved ? new Date() : null})
        returning id`;
      return row?.id ?? "";
    };
    // Starts in half an hour where it's night now, so before the pass could be texted: skipped.
    const night = Array.from(
      { length: 25 },
      (_, i) => `Etc/GMT${i < 12 ? "-" : "+"}${Math.abs(i - 12)}`,
    ).find((tz) => nextTextingTime(new Date(), tz).getTime() > Date.now() + 3_600_000);
    if (!night) throw new Error("no time zone at night");
    await plan("Dawn bouldering", "{climbing}", 1 / 48, true, night);
    const later = await plan("Bouldering night", "{climbing}", 5, true);
    const sooner = await plan("Intro to bouldering", "{climbing}", 2, true);
    const pottery = await plan("Pottery wheel", "{pottery}", 4, false);
    const ask = async (words: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into standing_asks (person_id, words) values (${personId}, ${words}) returning id`;
      return row?.id ?? "";
    };
    const [climbing, clay, salsa] = [
      await ask("climbing"),
      await ask("pottery"),
      await ask("salsa"),
    ];
    const mine = async () =>
      (await act.matchStandingAsks()).filter((m) => [climbing, clay, salsa].includes(m.askId));

    // Each ask's soonest plan; salsa finds nothing.
    const matches = await mine();
    expect(matches.map((m) => [m.askId, m.planId])).toEqual([
      [climbing, sooner],
      [clay, pottery],
    ]);
    const [c, p] = matches;
    if (!c || !p) throw new Error("no match");

    // Approved: goes at once, with no option number. A retry finds the same pass and writes nothing new.
    expect(await act.queueStandingAskPass(c.askId, c.planId, c.passId)).toBe(true);
    expect(await act.queueStandingAskPass(c.askId, c.planId, c.passId)).toBe(true);
    const [pass] = await sql`
      select status, option_no, asked, reason, text_reason, workflow_id from passes
      where person_id = ${personId} and plan_id = ${sooner}`;
    expect(pass).toEqual({
      status: "approved",
      optionNo: null,
      asked: true,
      reason: "You asked me to tell you about climbing.",
      textReason: null,
      workflowId: `pass-${c.passId}`,
    });
    // Not approved by anyone: waits for a person.
    expect(await act.queueStandingAskPass(p.askId, p.planId, p.passId)).toBe(false);
    const [waiting] = await sql`select status, option_no from passes where id = ${p.passId}`;
    expect(waiting).toEqual({ status: "suggested", optionNo: null });

    // Both sent this week: nothing more for either, though a later climbing plan is there.
    expect(await mine()).toEqual([]);
    expect(await act.queueStandingAskPass(c.askId, later, crypto.randomUUID())).toBeNull();

    // A week on, the next climbing plan; unless someone they're kept apart from is going.
    await sql`update standing_asks set last_sent_at = now() - interval '8 days' where id = ${climbing}`;
    expect((await mine()).map((m) => m.planId)).toEqual([later]);
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
    const otherId = other?.id ?? "";
    await sql`
      insert into passes (person_id, plan_id, reason, fit, status)
      values (${otherId}, ${later}, 'You said climbing.', 'good', 'accepted')`;
    await sql`
      insert into blocks (person_a, person_b)
      values (least(${personId}::uuid, ${otherId}::uuid), greatest(${personId}::uuid, ${otherId}::uuid))`;
    expect(await mine()).toEqual([]);

    // A sensitive word stays off the text, and a stopped member is never matched.
    await sql`delete from blocks where ${personId} in (person_a, person_b)`;
    await sql`update standing_asks set words = 'climbing sober', last_sent_at = null where id = ${climbing}`;
    const [m] = await mine();
    expect(m?.planId).toBe(later);
    expect(await act.queueStandingAskPass(m?.askId ?? "", later, m?.passId ?? "")).toBe(true);
    const [kept] = await sql`select text_reason from passes where id = ${m?.passId ?? ""}`;
    expect(kept?.textReason).toBe(copy.reasonKeptLooking());
    await sql`update standing_asks set last_sent_at = null where id = ${clay}`;
    await sql`update people set status = 'stopped' where id = ${personId}`;
    expect(await mine()).toEqual([]);
  });
});
