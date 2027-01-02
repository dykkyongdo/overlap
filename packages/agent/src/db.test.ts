// The agent's SQL against a real Postgres, migrated by `pnpm db:up`. Runs when DATABASE_URL is
// set (CI sets it); skipped otherwise. Mirrors packages/workers/src/activities.test.ts.

import {
  CONSENT_WORDING,
  canIntroduce,
  copy,
  MAX_PASSES_PER_WEEK,
  OPEN_PASS_STATUSES,
  type SignUp,
} from "@overlap/shared";
import postgres from "postgres";
import { afterAll, describe, expect, test, vi } from "vitest";
import { createDb } from "./db.ts";
import { runTurn } from "./turn.ts";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("the agent's queries against Postgres", () => {
  const sql = postgres(url ?? "", { onnotice: () => {} });
  const db = createDb(sql);
  const phone = `+1604556${String(Date.now()).slice(-4)}`;
  const otherPhone = `+1604557${String(Date.now()).slice(-4)}`; // the second member, for blocks
  // Its own city: the workers' tests run at the same time on the same database, and their
  // request search would find this file's plans in Vancouver.
  const CITY = "Agent Test City";

  /** A text from the member, as the webhook saves it. */
  const text = (personId: string, sid: string, body = "hm") => sql`
    insert into messages (person_id, phone, direction, body, kind, provider_sid, status)
    values (${personId}, ${phone}, 'in', ${body}, 'inbound', ${sid}, 'received')`;

  async function clear() {
    await sql`delete from messages where phone = ${phone}`;
    // Reports outlive their member (decision 0021), so they go first, by hand.
    await sql`delete from reports where person_id in (select id from people where phone = ${phone})`;
    await sql`delete from people where phone in (${phone}, ${otherPhone})`; // passes, requests and blocks cascade
    await sql`delete from plans where venue = 'Agent Test Park'`;
  }

  afterAll(async () => {
    await clear();
    await sql.end();
  });

  /** A person and five plans, so each pass below has its own plan. */
  async function seed() {
    await clear();
    const [person] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${phone}, 'Ari', ${CITY}, 'America/Vancouver') returning id`;
    const plans = await sql<{ id: string }[]>`
      insert into plans (title, city, timezone, venue, meet_point, starts_at)
      select 'Plan ' || n, ${CITY}, 'America/Vancouver', 'Agent Test Park', 'the gate',
             now() + interval '3 days'
      from generate_series(1, 5) n returning id`;
    if (!person) throw new Error("seed failed");
    return { personId: person.id, planIds: plans.map((p) => p.id) };
  }

  async function pass(personId: string, planId: string | undefined, status: string) {
    const [row] = await sql<{ id: string }[]>`
      insert into passes (person_id, plan_id, reason, fit, status)
      values (${personId}, ${planId ?? ""}, 'You said parks.', 'good', ${status}) returning id`;
    return row?.id ?? "";
  }

  async function followUp(personId: string, passId: string, ago: string) {
    await sql`
      insert into messages (person_id, phone, direction, body, kind, pass_id, status, created_at)
      values (${personId}, ${phone}, 'out', 'How was it?', 'follow_up', ${passId}, 'dry_run',
              now() - ${ago}::interval)`;
  }

  test("finds a member by phone and saves a repeated inbound text once", async () => {
    const { personId } = await seed();
    expect(await db.findPersonByPhone(phone)).toEqual({ id: personId });
    expect(await db.findPersonByPhone("+10000000000")).toBeUndefined();

    const text = { personId, phone, body: "yep", sid: "SMtest", key: `in:SMtest:${phone}` };
    await db.saveInbound(text);
    await db.saveInbound(text); // Twilio's retry
    const rows =
      await sql`select direction, kind, status from messages where idempotency_key = ${text.key}`;
    expect(rows).toEqual([{ direction: "in", kind: "inbound", status: "received" }]);
  });

  test("the approval endpoint's status, claim and undo", async () => {
    const { personId, planIds } = await seed();
    const id = await pass(personId, planIds[0], "suggested");
    expect(await db.passStatus(id)).toBe("suggested");
    expect(await db.passStatus("00000000-0000-4000-8000-00000000dead")).toBeUndefined();
    // A claim works once, only from suggested; undoing it puts the pass back.
    expect(await db.claimPass(id, "approved")).toBe(true);
    expect(await db.claimPass(id, "expired")).toBe(false);
    expect(await db.passStatus(id)).toBe("approved");
    await db.unclaimPass(id, "approved");
    expect(await db.passStatus(id)).toBe("suggested");
    // Undo only touches its own claim: a pass that moved on stays where it is.
    const sent = await pass(personId, planIds[1], "sent");
    await db.unclaimPass(sent, "approved");
    expect(await db.passStatus(sent)).toBe("sent");
  });

  test("open questions: a sent offer and a recent unanswered follow-up, nothing else", async () => {
    const { personId, planIds } = await seed();
    const sent = await pass(personId, planIds[0], "sent");
    const asked = await pass(personId, planIds[1], "accepted");
    await followUp(personId, asked, "1 day");
    const old = await pass(personId, planIds[2], "accepted");
    await followUp(personId, old, "5 days");
    const answered = await pass(personId, planIds[3], "accepted");
    await followUp(personId, answered, "1 day");
    await sql`update passes set feedback = 'loved' where id = ${answered}`;

    const open = await db.openQuestions(personId);
    expect(open).toHaveLength(2);
    expect(open).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ passId: sent, kind: "offer", title: "Plan 1" }),
        expect.objectContaining({ passId: asked, kind: "follow_up", title: "Plan 2" }),
      ]),
    );
  });

  test("open questions: greeting until still in? is asked, still in? until the call", async () => {
    const { personId, planIds } = await seed();
    const [p0, p1, p2, p3, p4] = planIds;
    const greeter = await pass(personId, p0, "accepted");
    const stillIn = await pass(personId, p1, "accepted");
    const greeterNo = await pass(personId, p2, "accepted");
    const both = await pass(personId, p3, "accepted");
    const cancelled = await pass(personId, p4, "accepted");
    await sql`update passes set greeter = 'asked', greeter_asked_at = now()
              where id in (${greeter}, ${both})`;
    await sql`update passes set greeter = 'no', greeter_asked_at = now() where id = ${greeterNo}`;
    await sql`update passes set still_in_asked_at = now() where id in (${stillIn}, ${both}, ${cancelled})`;
    await sql`update plans set status = 'cancelled' where id = ${p4 ?? ""}`;

    const kinds = async (now?: Date) =>
      (await db.openQuestions(personId, now)).map((q) => [q.passId, q.kind]).sort();
    expect(await kinds()).toEqual(
      [
        [greeter, "greeter"],
        [stillIn, "still_in"],
        [both, "still_in"],
      ].sort(),
    );
    // After the call (noon on the day, or 8:30 pm the day before), still in? is closed.
    const [plan] = await sql<{ startsAt: Date }[]>`
      select starts_at as "startsAt" from plans where id = ${p1 ?? ""}`;
    const late = new Date((plan?.startsAt.getTime() ?? 0) - 60_000);
    expect(await kinds(late)).toEqual([[greeter, "greeter"]]);

    // Someone else said yes to greeting this session.
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
    const theirs = await pass(other?.id ?? "", p0, "accepted");
    expect(await db.greeterTaken(p0 ?? "", greeter)).toBe(false);
    await sql`update passes set greeter = 'yes', greeter_asked_at = now() where id = ${theirs}`;
    expect(await db.greeterTaken(p0 ?? "", greeter)).toBe(true);
    expect(await db.greeterTaken(p0 ?? "", theirs)).toBe(false); // not their own yes
  });

  test("stopping cancels open work; only a stopped member restarts", async () => {
    const { personId, planIds } = await seed();
    const suggested = await pass(personId, planIds[0], "suggested");
    const approved = await pass(personId, planIds[1], "approved");
    const sent = await pass(personId, planIds[2], "sent");
    const accepted = await pass(personId, planIds[3], "accepted");
    const declined = await pass(personId, planIds[4], "declined");
    const [request] = await sql<{ id: string }[]>`
      insert into requests (person_id, text, expires_at)
      values (${personId}, 'a walk', now() + interval '7 days') returning id`;

    await db.keepStandingAsk({ id: crypto.randomUUID(), personId, words: "climbing" });

    const work = await db.openWork(personId);
    expect(work.passIds.sort()).toEqual([suggested, approved, sent, accepted].sort());
    expect(work.requestIds).toEqual([request?.id]);

    await db.setStopped(personId);
    await db.closeOpenWork(personId);
    expect(await db.personStatus(personId)).toBe("stopped");
    const passes = await sql<{ id: string; status: string }[]>`
      select id, status from passes where person_id = ${personId}`;
    expect(Object.fromEntries(passes.map((p) => [p.id, p.status]))).toMatchObject({
      [suggested]: "expired",
      [approved]: "expired",
      [sent]: "expired",
      [accepted]: "accepted",
      [declined]: "declined",
    });
    const [req] = await sql`select status from requests where id = ${request?.id ?? ""}`;
    expect(req?.status).toBe("cancelled");
    expect(await db.standingAsks(personId)).toEqual([]); // STOP ends them all

    await db.restart(personId);
    expect(await db.personStatus(personId)).toBe("active");
    await sql`update people set status = 'paused' where id = ${personId}`;
    await db.restart(personId);
    expect(await db.personStatus(personId)).toBe("paused");
  });

  test("standing asks: kept once per id, listed oldest first, dropped only if theirs", async () => {
    const { personId } = await seed();
    const [a, b] = [crypto.randomUUID(), crypto.randomUUID()];
    await db.keepStandingAsk({ id: a, personId, words: "climbing" });
    await db.keepStandingAsk({ id: a, personId, words: "climbing" }); // a retried turn
    await db.keepStandingAsk({ id: b, personId, words: "pottery" });
    expect(await db.standingAsks(personId)).toEqual([
      { id: a, words: "climbing" },
      { id: b, words: "pottery" },
    ]);
    expect(await db.dropStandingAsk(crypto.randomUUID(), a)).toBe(false); // someone else's
    expect(await db.dropStandingAsk(personId, a)).toBe(true);
    expect(await db.dropStandingAsk(personId, a)).toBe(false); // already dropped
    expect(await db.standingAsks(personId)).toEqual([{ id: b, words: "pottery" }]);
    // Keep, drop, keep in one turn: the same id, active again.
    await db.keepStandingAsk({ id: a, personId, words: "climbing" });
    expect((await db.standingAsks(personId)).map((x) => x.id)).toEqual([a, b]);
  });

  test("last plan: their latest answered plan, not a later one unanswered or missed", async () => {
    const { personId, planIds } = await seed();
    expect(await db.lastPlan(personId)).toBeUndefined();
    const [older, newer, , missed] = [
      await pass(personId, planIds[0], "accepted"),
      await pass(personId, planIds[1], "accepted"),
      await pass(personId, planIds[2], "accepted"),
      await pass(personId, planIds[3], "accepted"),
    ];
    await sql`update plans set starts_at = now() - interval '9 days' where id = ${planIds[0] ?? ""}`;
    await sql`update plans set starts_at = now() - interval '2 days' where id = ${planIds[1] ?? ""}`;
    await sql`update passes set feedback = 'loved' where id = ${older}`;
    await sql`update passes set feedback = 'not_for_me', feedback_note = 'too loud'
              where id = ${newer}`;
    // Later ones left out: plan 3 with no answer yet, plan 4 they didn't make it to.
    await sql`update plans set starts_at = now() + interval '1 day' where id = ${planIds[2] ?? ""}`;
    await sql`update plans set starts_at = now() - interval '1 day' where id = ${planIds[3] ?? ""}`;
    await sql`update passes set feedback = 'didnt_make_it' where id = ${missed}`;
    expect(await db.lastPlan(personId)).toMatchObject({
      title: "Plan 2",
      timezone: "America/Vancouver",
      feedback: "not_for_me",
      note: "too loud",
    });
    expect(await db.lastPlan(crypto.randomUUID())).toBeUndefined();
  });

  test("a forwarded link: an accepted pass's plan, its facts only, over after it", async () => {
    const { personId, planIds } = await seed();
    const accepted = await pass(personId, planIds[0], "accepted");
    const sent = await pass(personId, planIds[1], "sent");
    const tokens = await sql<{ id: string; share_token: string }[]>`
      select id, share_token from passes where id in (${accepted}, ${sent})`;
    const token = (id: string) => tokens.find((t) => t.id === id)?.share_token ?? "";
    expect(token(accepted)).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(token(accepted)).not.toBe(token(sent));

    // Exactly these keys: no reason, no name, no count.
    expect(await db.sharedPlan(token(accepted))).toEqual({
      title: "Plan 1",
      startsAt: expect.any(Date),
      timezone: "America/Vancouver",
      venue: "Agent Test Park",
      url: null,
    });
    expect(await db.sharedPlan(token(sent))).toBeUndefined(); // not a yes
    expect(await db.sharedPlan("AAAAAAAAAAAAAAAAAAAAAA")).toBeUndefined();

    // Each way a plan ends, one at a time from a live plan tomorrow.
    const plan = planIds[0] ?? "";
    const live = () =>
      sql`update plans set starts_at = now() + interval '1 day', ends_at = null,
                           status = 'live', off_at = null where id = ${plan}`;
    const over = async (change: () => Promise<unknown>) => {
      await live();
      expect(await db.sharedPlan(token(accepted))).not.toBe("over");
      await change();
      return db.sharedPlan(token(accepted));
    };
    expect(
      await over(
        () => sql`update plans set starts_at = now() - interval '2 hours' where id = ${plan}`,
      ),
    ).not.toBe("over"); // still on: 3 hours after the start
    expect(
      await over(
        () => sql`update plans set starts_at = now() - interval '4 hours' where id = ${plan}`,
      ),
    ).toBe("over");
    expect(
      await over(
        () => sql`update plans set starts_at = now() - interval '5 hours',
                                   ends_at = now() + interval '1 hour' where id = ${plan}`,
      ),
    ).not.toBe("over"); // a set end wins over the 3 hours
    expect(
      await over(
        () => sql`update plans set starts_at = now() - interval '2 hours',
                                   ends_at = now() - interval '1 minute' where id = ${plan}`,
      ),
    ).toBe("over");
    for (const status of ["done", "cancelled"]) {
      expect(await over(() => sql`update plans set status = ${status} where id = ${plan}`)).toBe(
        "over",
      );
    }
    expect(await over(() => sql`update plans set off_at = now() where id = ${plan}`)).toBe("over");
  });

  test("can't make it: only their own accepted pass to a coming plan, once", async () => {
    const { personId, planIds } = await seed();
    const yes = await pass(personId, planIds[0], "accepted");
    await pass(personId, planIds[1], "sent"); // not a yes
    await pass(personId, planIds[2], "accepted"); // its plan has started, below
    await sql`update plans set starts_at = now() - interval '1 hour' where id = ${planIds[2] ?? ""}`;

    const yeses = await db.comingYeses(personId, new Date());
    expect(yeses.map((y) => [y.passId, y.planId, y.title])).toEqual([[yes, planIds[0], "Plan 1"]]);
    expect(await db.cantMakeIt(yes, "00000000-0000-4000-8000-000000000000")).toBe(false); // not theirs
    expect(await db.cantMakeIt(yes, personId)).toBe(true);
    expect(await db.cantMakeIt(yes, personId)).toBe(false); // already
    expect(await db.comingYeses(personId, new Date())).toEqual([]);
    const [row] = await sql<{ status: string }[]>`select status from passes where id = ${yes}`;
    expect(row?.status).toBe("cant_make_it");
  });

  test("member context, and the short summary for matching", async () => {
    const { personId } = await seed();
    await db.setAbout(personId, "new to Vancouver, likes evening runs");
    expect(await db.memberContext(personId)).toEqual({
      firstName: "Ari",
      city: CITY,
      timezone: "America/Vancouver",
      about: "new to Vancouver, likes evening runs",
      status: "active",
    });
    expect(await db.memberContext(crypto.randomUUID())).toBeUndefined();
  });

  test("search: their city, the window, any word, nothing they've had a pass for", async () => {
    const { personId, planIds } = await seed();
    const day = 86_400_000;
    const now = Date.now();
    // Plan 1: a run on Thursday; plan 2: board games; plan 3: in Toronto; plan 4: too late.
    await sql`update plans set title = '5k run + coffee', tags = '{running}',
                description = ${"x".repeat(400)} where id = ${planIds[0] ?? ""}`;
    await sql`update plans set title = 'Board games night' where id = ${planIds[1] ?? ""}`;
    await sql`update plans set title = 'Run club', city = 'Toronto' where id = ${planIds[2] ?? ""}`;
    await sql`update plans set title = 'Long run', starts_at = now() + interval '20 days'
              where id = ${planIds[3] ?? ""}`;
    const window = [new Date(now), new Date(now + 14 * day)] as const;

    const mine = <T extends { id: string }>(plans: T[]) =>
      plans.filter((p) => planIds.includes(p.id));
    const runs = mine(await db.searchPlans(personId, "anyone up for a run?", ...window));
    expect(runs.map((p) => p.title)).toEqual(["5k run + coffee"]);
    expect(runs[0]?.description).toHaveLength(300);
    expect(runs[0]).toMatchObject({ venue: "Agent Test Park", tags: ["running"] });
    expect(runs[0]?.startsAt).toBeInstanceOf(Date);

    // An empty query lists the window; plan 5 is untouched and in it too. Only this test's
    // plans are compared, since a local database may hold others.
    const all = mine(await db.searchPlans(personId, " ", ...window));
    expect(all.map((p) => p.id).sort()).toEqual([planIds[0], planIds[1], planIds[4]].sort());
    // Tabs and newlines are empty too, not words that match nothing.
    expect(mine(await db.searchPlans(personId, "\n\t ", ...window))).toHaveLength(3);

    // A member's plan waiting for a person (design 0006, H4) is never found or offered, even
    // marked approved: only its status makes it live.
    await sql`update plans set status = 'proposed', hosted = true, host_id = ${personId},
                approved_at = now() where id = ${planIds[4] ?? ""}`;
    expect(
      mine(await db.searchPlans(personId, "", ...window))
        .map((p) => p.id)
        .sort(),
    ).toEqual([planIds[0], planIds[1]].sort());
    expect(await db.offerableNow(personId, [planIds[4] ?? ""])).toEqual([]);

    // A pass for a plan, even a closed one, hides it.
    await pass(personId, planIds[0], "declined");
    expect(mine(await db.searchPlans(personId, "run", ...window))).toEqual([]);
  });

  test("a member's plan is saved once, proposed and hosted by them, and isn't offered", async () => {
    const { personId } = await seed();
    const plan = {
      id: crypto.randomUUID(),
      hostId: personId,
      title: "Sunday hike",
      city: CITY,
      timezone: "America/Vancouver",
      venue: "Agent Test Park",
      meetPoint: "the cafe",
      startsAt: new Date(Date.now() + 3 * 86_400_000),
      capacity: 8,
    };
    await db.proposePlan(plan);
    await db.proposePlan(plan); // a retried confirm
    const rows = await sql`
      select status, hosted, host_id, capacity, approved_at from plans where title = 'Sunday hike'
        and city = ${CITY}`;
    expect(rows).toEqual([
      { status: "proposed", hosted: true, host_id: personId, capacity: 8, approved_at: null },
    ]);
    const week = [new Date(), new Date(Date.now() + 7 * 86_400_000)] as const;
    expect((await db.searchPlans(personId, "hike", ...week)).map((p) => p.id)).not.toContain(
      plan.id,
    );
  });

  test("offerable at once: approved by a person or through its source; off and over-limit hidden", async () => {
    const { personId, planIds } = await seed();
    const [typed = "", proposed = "", approved = "", offPlan = "", priced = ""] = planIds;
    const FEED = "https://feeds.test/agent-offerable.ics";
    await sql`delete from sources where url like ${`${FEED}%`}`;
    const source = async (suffix: string, status: string) => {
      const [row] = await sql<{ id: string }[]>`
        insert into sources (name, url, city, timezone, status, approved_at)
        values ('t', ${FEED + suffix}, ${CITY}, 'UTC', ${status},
                case when ${status} = 'approved' then now() end)
        returning id`;
      return row?.id ?? "";
    };
    const [p, a, o] = [
      await source("#p", "proposed"),
      await source("#a", "approved"),
      await source("#o", "off"),
    ];
    const from = async (planId: string, sourceId: string) => {
      await sql`update plans set source_id = ${sourceId}, source_event_id = ${planId} where id = ${planId}`;
    };
    await sql`update plans set approved_at = now() where id = ${typed}`; // a person typed it in
    await from(proposed, p);
    await from(approved, a);
    await sql`update plans set approved_at = now(), off_at = now() where id = ${offPlan}`;
    await from(priced, o); // its source is off

    try {
      const window = [new Date(), new Date(Date.now() + 14 * 86_400_000)] as const;
      const found = async () =>
        Object.fromEntries(
          (await db.searchPlans(personId, "", ...window))
            .filter((pl) => planIds.includes(pl.id))
            .map((pl) => [pl.id, pl.offerable]),
        );
      // No limit and no prices yet. A proposed source's plan is found, and waits for a person;
      // switched off is not found.
      expect(await found()).toEqual({ [typed]: true, [proposed]: false, [approved]: true });
      // Read again when options are written: the same rule, only the offerable ones.
      const all = [typed, proposed, approved, offPlan, priced];
      expect((await db.offerableNow(personId, all)).sort()).toEqual([typed, approved].sort());

      // Approving the plan itself makes it offerable whatever its source.
      await sql`update plans set approved_at = now() where id = ${proposed}`;
      expect((await found())[proposed]).toBe(true);

      // "Free only": a plan whose price isn't known to be 0 is hidden.
      await sql`update people set max_cost_cents = 0 where id = ${personId}`;
      await sql`update plans set price_cents = 0 where id = ${typed}`;
      await sql`update plans set price_cents = 1500 where id = ${proposed}`;
      expect(await found()).toEqual({ [typed]: true });
      // A higher limit hides a known price over it, and not an unknown price; equal is within.
      await sql`update people set max_cost_cents = 1500 where id = ${personId}`;
      expect(await found()).toEqual({ [typed]: true, [proposed]: true, [approved]: true });
      await sql`update people set max_cost_cents = 1499 where id = ${personId}`;
      expect(await found()).toEqual({ [typed]: true, [approved]: true });
    } finally {
      // Plans first: they point at the sources. The person goes in the next seed().
      await sql`delete from plans where venue = 'Agent Test Park'`;
      await sql`delete from sources where url like ${`${FEED}%`}`;
    }
  });

  test("a block hides a plan the other person holds a pass to, from either side", async () => {
    const { personId, planIds } = await seed();
    const [other] = await sql<{ id: string }[]>`
      insert into people (phone, first_name, city, timezone)
      values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
    const otherId = other?.id ?? "";
    const [p0 = "", p1 = "", p2 = ""] = planIds;
    await pass(otherId, p0, "sent"); // the other is going, or may be
    await pass(otherId, p1, "declined"); // the other said no: they won't be there
    await pass(personId, p2, "accepted");
    const window = [new Date(), new Date(Date.now() + 14 * 86_400_000)] as const;
    const seen = async (who: string) =>
      (await db.searchPlans(who, "", ...window))
        .map((p) => p.id)
        .filter((id) => planIds.includes(id));

    // No block yet: both see every plan they hold no pass for.
    expect(await seen(personId)).toEqual(expect.arrayContaining([p0, p1]));
    expect(await seen(otherId)).toContain(p2);
    expect((await db.passFacts(personId, p0)).blockedAtPlan).toBe(false);

    await sql`
      insert into blocks (person_a, person_b)
      values (least(${personId}::uuid, ${otherId}::uuid), greatest(${personId}::uuid, ${otherId}::uuid))`;

    const mine = await seen(personId);
    expect(mine).not.toContain(p0);
    expect(mine).toContain(p1);
    expect(await seen(otherId)).not.toContain(p2);
    // queue_pass's own check, for a plan found before the block was made.
    expect((await db.passFacts(personId, p0)).blockedAtPlan).toBe(true);
    expect((await db.passFacts(personId, p1)).blockedAtPlan).toBe(false);
  });

  test("blocked_at_plan counts the same pass statuses as OPEN_PASS_STATUSES", async () => {
    const [fn] = await sql<{ def: string }[]>`
      select pg_get_functiondef('blocked_at_plan(uuid, uuid)'::regprocedure) as def`;
    const listed = /p\.status in \(([^)]*)\)/.exec(fn?.def ?? "")?.[1] ?? "";
    expect(listed.replace(/['\s]/g, "").split(",").sort()).toEqual([...OPEN_PASS_STATUSES].sort());
  });

  test("a pass they asked for: inserted once, and the facts for the weekly rule", async () => {
    const { personId, planIds } = await seed();
    await pass(personId, planIds[1], "sent");
    await sql`update passes set sent_at = now() where person_id = ${personId}`;
    const planId = planIds[0] ?? "";
    expect(await db.passFacts(personId, planId)).toEqual({
      personStatus: "active",
      passesSentInLast7Days: 1,
      hasOpenPassForPlan: false,
      blockedAtPlan: false,
    });

    const id = crypto.randomUUID();
    const row = {
      id,
      personId,
      planId,
      reason: "You said you're sober and want runs.",
      textReason: "You said easy runs.",
      workflowId: `pass-${id}`,
    };
    expect(await db.insertPass(row)).toBe(true);
    expect(await db.insertPass(row)).toBe(true); // the same turn, run again
    // Another id for the same plan: the open pass blocks it.
    const again = crypto.randomUUID();
    expect(await db.insertPass({ ...row, id: again, workflowId: `pass-${again}` })).toBe(false);
    const [saved] = await sql`
      select status, asked, text_reason, workflow_id from passes where id = ${id}`;
    expect(saved).toEqual({
      status: "suggested",
      asked: true,
      text_reason: "You said easy runs.",
      workflow_id: `pass-${id}`,
    });
    expect((await db.passFacts(personId, planId)).hasOpenPassForPlan).toBe(true);
    // A retried turn checks its own pass out of the way.
    expect((await db.passFacts(personId, planId, id)).hasOpenPassForPlan).toBe(false);

    // An option sent at once (design 0005, section 6): already sent, and not counted weekly.
    const option = crypto.randomUUID();
    const otherPlan = planIds[2] ?? "";
    expect(
      await db.insertPass({
        ...row,
        id: option,
        planId: otherPlan,
        reason: "",
        textReason: null,
        workflowId: `pass-${option}`,
        option: { no: 1, sentAt: new Date() },
      }),
    ).toBe(true);
    const [sent] = await sql`
      select status, asked, sent_at is not null as "sentAt" from passes where id = ${option}`;
    expect(sent).toEqual({ status: "sent", asked: true, sentAt: true });
    expect((await db.passFacts(personId, planId)).passesSentInLast7Days).toBe(1);

    // Undoing a failed offer deletes only sent options, never the pass waiting for a person.
    await db.deleteOptions(personId, [option, id]);
    const left = await sql`select id from passes where id in ${sql([option, id])}`;
    expect(left.map((r) => r.id)).toEqual([id]);
  });

  test("a digit picks from the newest list of options; a retried turn does the same once", async () => {
    const { personId, planIds } = await seed();
    const option = async (i: number, no: number, sentAt: Date) => {
      const id = crypto.randomUUID();
      await db.insertPass({
        id,
        personId,
        planId: planIds[i] ?? "",
        reason: "",
        textReason: null,
        workflowId: `pass-${id}`,
        option: { no, sentAt },
      });
      return id;
    };
    const older = await option(0, 3, new Date(Date.now() - 3_600_000));
    const now = new Date();
    const first = await option(1, 1, now);
    const second = await option(2, 2, now);
    expect(await db.optionList(personId, [])).toEqual([
      { id: first, optionNo: 1, status: "sent" },
      { id: second, optionNo: 2, status: "sent" },
    ]);

    const signals: unknown[][] = [];
    const cancelled: string[] = [];
    let reachable = false;
    const deps = {
      db,
      signal: async (...args: unknown[]) => {
        if (!reachable) throw new Error("Temporal unreachable");
        signals.push(args);
        return true;
      },
      cancel: async (id: string) => void cancelled.push(id),
    };
    // The first run ends the others, then fails at the signal; the turn runs again.
    await expect(runTurn(personId, ["2"], deps)).rejects.toThrow("unreachable");
    reachable = true;
    expect(await runTurn(personId, ["2"], deps)).toBe("answered");
    expect(signals).toEqual([[`pass-${second}`, "answer", [true]]]);
    expect(cancelled).toEqual([`pass-${first}`]); // once: by the retry it had expired
    await sql`update passes set status = 'accepted' where id = ${second}`; // as the workflow does
    const statuses = await sql`
      select id, status from passes where id in ${sql([older, first, second])}`;
    expect(Object.fromEntries(statuses.map((r) => [r.id, r.status]))).toEqual({
      [older]: "sent", // an older list stays open for the model; a digit reads the newest
      [first]: "expired",
      [second]: "accepted",
    });

    // Picked already, no such option, or no longer open: the model's, never swallowed.
    for (const digit of ["2", "3", "1"]) {
      expect(await runTurn(personId, [digit], deps)).toBe("for the model");
    }
    expect(signals).toHaveLength(1);
    // An accepted pass is never expired.
    await db.expireOptions(personId, [second]);
    const [kept] = await sql`select status from passes where id = ${second}`;
    expect(kept?.status).toBe("accepted");
  });

  test("a digit is a pick only as the next thing they text after the list", async () => {
    const { personId, planIds } = await seed();
    const id = crypto.randomUUID();
    await db.insertPass({
      id,
      personId,
      planId: planIds[0] ?? "",
      reason: "",
      textReason: null,
      workflowId: `pass-${id}`,
      option: { no: 1, sentAt: new Date(Date.now() - 60_000) },
    });
    // This turn's own "1", sent after the list: a pick.
    await text(personId, "SMpick1");
    expect(await db.optionList(personId, ["SMpick1"])).toHaveLength(1);
    // A text in between (they chatted with the agent since): a later "1" is the model's.
    await text(personId, "SMbetween");
    expect(await db.optionList(personId, ["SMpick1"])).toEqual([]);
  });

  test("a digit sent before the list went out isn't a pick", async () => {
    const { personId, planIds } = await seed();
    // They texted "1" while the agent was still writing the list.
    await text(personId, "SMearly", "1");
    const id = crypto.randomUUID();
    await db.insertPass({
      id,
      personId,
      planId: planIds[0] ?? "",
      reason: "",
      textReason: null,
      workflowId: `pass-${id}`,
      option: { no: 1, sentAt: new Date(Date.now() + 1_000) },
    });
    expect(await db.optionList(personId, ["SMearly"])).toEqual([]);
    const signal = vi.fn(async () => true);
    expect(
      await runTurn(personId, ["1"], { db, signal, cancel: async () => {} }, ["SMearly"]),
    ).toBe("for the model");
    expect(signal).not.toHaveBeenCalled();
  });

  test("a list is timed by its text, so a digit that came in while it was written isn't a pick", async () => {
    const { personId, planIds } = await seed();
    const id = crypto.randomUUID();
    await db.insertPass({
      id,
      personId,
      planId: planIds[0] ?? "",
      reason: "",
      textReason: null,
      workflowId: `pass-${id}`,
      option: { no: 1, sentAt: new Date(Date.now() - 60_000) }, // the turn's start
    });
    await text(personId, "SMmid", "1"); // after the pass, before the text
    await db.saveReply({ personId, body: "1) ...", kind: "reply", key: `turn:${id}:reply:0` });
    await db.timeOptions(personId, [id], `turn:${id}:reply:0`);
    const [row] = await sql`
      select p.sent_at = m.created_at as "same" from passes p, messages m
      where p.id = ${id} and m.idempotency_key = ${`turn:${id}:reply:0`}`;
    expect(row?.same).toBe(true);
    expect(await db.optionList(personId, ["SMmid"])).toEqual([]);
  });

  test("one open request per member", async () => {
    const { personId } = await seed();
    const request = (id: string) => ({
      id,
      personId,
      text: "a run thursday",
      expiresAt: new Date(Date.now() + 7 * 86_400_000),
      workflowId: `request-${id}`,
    });
    const first = crypto.randomUUID();
    expect(await db.insertRequest(request(first))).toEqual({
      id: first,
      text: "a run thursday",
      ours: true,
    });
    // Another ask gets the open one back, with its words.
    expect(await db.insertRequest({ ...request(crypto.randomUUID()), text: "a hike" })).toEqual({
      id: first,
      text: "a run thursday",
      ours: false,
    });
    // The same turn run again after its request closed finds its own row, not an error.
    await sql`update requests set status = 'found' where id = ${first}`;
    expect((await db.insertRequest(request(first))).ours).toBe(true);
    // Two at once: the unique index lets only one in, and both see the same request.
    const [a, b] = await Promise.all([
      db.insertRequest(request(crypto.randomUUID())),
      db.insertRequest(request(crypto.randomUUID())),
    ]);
    expect([a?.ours, b?.ours].sort()).toEqual([false, true]);
    expect(a?.id).toBe(b?.id);
    await sql`update requests set status = 'found' where person_id = ${personId}`;
    const second = crypto.randomUUID();
    expect((await db.insertRequest(request(second))).ours).toBe(true);
  });

  // Who may be introduced (design 0004, section 8): company_for in SQL and canIntroduce in
  // shared are the same rule, so each case sets up the rows, states the facts, and both must
  // give the answer written beside it.
  describe("who may be introduced", () => {
    type Facts = Parameters<typeof canIntroduce>[0];
    interface Ids {
      me: string;
      other: string;
      plan: string;
      spare: string[];
    }
    const base: Facts = {
      asker: { status: "active", pairWith: "anyone", gender: null, hasPassForPlan: true },
      other: {
        status: "active",
        pairWith: "anyone",
        gender: null,
        wantsCompany: true,
        hasPassForPlan: true,
        unaskedInLast7Days: 0,
      },
      planIsOpen: true,
      keptApart: false,
      alreadyOffered: false,
    };
    const other = (patch: Partial<Facts["other"]>): Facts => ({
      ...base,
      other: { ...base.other, ...patch },
    });
    const SID = "SMintro-test";
    const sentPasses = (i: Ids, asked: boolean, ago: string) => sql`
      insert into passes (person_id, plan_id, reason, fit, status, asked, sent_at)
      select ${i.other}, id, 'You said parks.', 'good', 'sent', ${asked}, now() - ${ago}::interval
      from plans where id in ${sql(i.spare.slice(0, 2))}`;
    const report = (from: string, about: string) => sql`
      insert into reports (person_id, kind, message_sid, about_person_id)
      values (${from}, 'other', ${SID}, ${about})`;

    const cases: [string, (i: Ids) => Promise<unknown>, Facts, boolean][] = [
      ["an active member with a pass who asked for company", async () => {}, base, true],
      [
        "the other is paused",
        (i) => sql`update people set status = 'paused' where id = ${i.other}`,
        other({ status: "paused" }),
        false,
      ],
      [
        "the other has stopped",
        (i) => sql`update people set status = 'stopped' where id = ${i.other}`,
        other({ status: "stopped" }),
        false,
      ],
      [
        "the asker is paused",
        (i) => sql`update people set status = 'paused' where id = ${i.me}`,
        { ...base, asker: { ...base.asker, status: "paused" } },
        false,
      ],
      [
        "the other never asked for company",
        (i) => sql`update people set wants_company = false where id = ${i.other}`,
        other({ wantsCompany: false }),
        false,
      ],
      [
        "the other said no to the plan",
        (i) => sql`update passes set status = 'declined' where person_id = ${i.other}`,
        other({ hasPassForPlan: false }),
        false,
      ],
      [
        "the asker holds no pass to the plan",
        (i) => sql`delete from passes where person_id = ${i.me}`,
        { ...base, asker: { ...base.asker, hasPassForPlan: false } },
        false,
      ],
      [
        "the other's pass is still waiting for a person",
        (i) => sql`update passes set status = 'suggested' where person_id = ${i.other}`,
        other({ hasPassForPlan: false }),
        false,
      ],
      [
        "an introduction that was never offered doesn't count toward the other's week",
        async (i) => {
          await sql`
            insert into passes (person_id, plan_id, reason, fit, status, sent_at)
            values (${i.other}, ${i.spare[0] ?? ""}, 'You said parks.', 'good', 'sent', now())`;
          await sql`
            insert into intros (plan_id, asker_id, other_id, status)
            values (${i.spare[1] ?? ""}, ${i.me}, ${i.other}, 'suggested')`;
        },
        other({ unaskedInLast7Days: 1 }),
        true,
      ],
      [
        "the asker pairs with women only and the other hasn't said",
        (i) => sql`update people set pair_with = 'women' where id = ${i.me}`,
        { ...base, asker: { ...base.asker, pairWith: "women" } },
        false,
      ],
      [
        "the asker pairs with women only and the other is a woman",
        async (i) => {
          await sql`update people set pair_with = 'women' where id = ${i.me}`;
          await sql`update people set gender = 'woman' where id = ${i.other}`;
        },
        { ...other({ gender: "woman" }), asker: { ...base.asker, pairWith: "women" } },
        true,
      ],
      [
        "the other pairs with men only and the asker is a woman",
        async (i) => {
          await sql`update people set gender = 'woman' where id = ${i.me}`;
          await sql`update people set pair_with = 'men' where id = ${i.other}`;
        },
        { ...other({ pairWith: "men" }), asker: { ...base.asker, gender: "woman" } },
        false,
      ],
      [
        "a block between them",
        (i) => sql`
          insert into blocks (person_a, person_b)
          values (least(${i.me}::uuid, ${i.other}::uuid), greatest(${i.me}::uuid, ${i.other}::uuid))`,
        { ...base, keptApart: true },
        false,
      ],
      [
        "the asker reported the other",
        (i) => report(i.me, i.other),
        { ...base, keptApart: true },
        false,
      ],
      [
        "the other reported the asker",
        (i) => report(i.other, i.me),
        { ...base, keptApart: true },
        false,
      ],
      [
        "they were offered this plan together before, the other way round",
        (i) => sql`
          insert into intros (plan_id, asker_id, other_id, status)
          values (${i.plan}, ${i.other}, ${i.me}, 'declined')`,
        { ...base, alreadyOffered: true },
        false,
      ],
      [
        "the other got two passes they didn't ask for this week",
        (i) => sentPasses(i, false, "1 day"),
        other({ unaskedInLast7Days: 2 }),
        false,
      ],
      ["passes the other asked for don't count", (i) => sentPasses(i, true, "1 day"), base, true],
      [
        "nor do passes from more than a week ago",
        (i) => sentPasses(i, false, "8 days"),
        base,
        true,
      ],
      [
        "an introduction offered to the other counts toward their week",
        async (i) => {
          await sql`
            insert into passes (person_id, plan_id, reason, fit, status, sent_at)
            values (${i.other}, ${i.spare[0] ?? ""}, 'You said parks.', 'good', 'sent', now())`;
          await sql`
            insert into intros (plan_id, asker_id, other_id, status, offered_at)
            values (${i.spare[1] ?? ""}, ${i.me}, ${i.other}, 'offered', now())`;
        },
        other({ unaskedInLast7Days: 2 }),
        false,
      ],
      [
        "the plan was cancelled",
        (i) => sql`update plans set status = 'cancelled' where id = ${i.plan}`,
        { ...base, planIsOpen: false },
        false,
      ],
      [
        "the plan has started",
        (i) => sql`update plans set starts_at = now() - interval '1 hour' where id = ${i.plan}`,
        { ...base, planIsOpen: false },
        false,
      ],
    ];

    test.each(cases)("%s", async (_name, arrange, facts, expected) => {
      const { personId, planIds } = await seed();
      const [row] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone, wants_company)
        values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver', true) returning id`;
      const [plan = "", ...spare] = planIds;
      const ids = { me: personId, other: row?.id ?? "", plan, spare };
      await pass(ids.other, plan, "sent");
      await pass(ids.me, plan, "accepted");
      try {
        await arrange(ids);
        const found = await sql<{ id: string }[]>`
          select id from company_for(${ids.me}, ${plan}, now(), ${MAX_PASSES_PER_WEEK})`;
        expect(found.map((p) => p.id)).toEqual(expected ? [ids.other] : []);
        expect(canIntroduce(facts).ok).toBe(expected);
      } finally {
        await sql`delete from reports where message_sid = ${SID}`;
      }
    });
    test("find_company's plans and propose_intro's row: one at a time, the server picks who", async () => {
      const { personId, planIds } = await seed();
      const [row] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone, wants_company)
        values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver', true) returning id`;
      const otherId = row?.id ?? "";
      const [plan = "", spare = ""] = planIds;
      const now = new Date();
      const intro = (n: number) => ({
        id: `00000000-0000-4000-8000-00000000000${n}`,
        personId,
        planId: plan,
        workflowId: `intro-test-${n}`,
        now,
      });
      await pass(otherId, plan, "accepted");

      // No pass of their own yet: the plan isn't theirs to bring anyone to.
      expect(await db.companyPlans(personId, now)).toEqual([]);
      expect(await db.insertIntro(intro(1))).toBe(false);

      await pass(personId, plan, "sent");
      await pass(personId, spare, "sent"); // a plan nobody else holds a pass to
      const plans = await db.companyPlans(personId, now);
      expect(plans.map((p) => [p.id, p.someone])).toEqual(
        expect.arrayContaining([
          [plan, true],
          [spare, false],
        ]),
      );
      // Nothing of the other member is in what the tool gets.
      expect(JSON.stringify(plans)).not.toContain("Bo");
      expect(JSON.stringify(plans)).not.toContain(otherId);

      expect(await db.insertIntro(intro(1))).toBe(true);
      expect(await db.insertIntro(intro(1))).toBe(true); // the turn runs again
      expect(await db.insertIntro(intro(2))).toBe(false); // a later turn, the first still waiting
      expect(await db.insertIntro({ ...intro(3), planId: spare })).toBe(false);
      // A third member asks while Bo, the only one they could go with, is still waiting on Ari.
      const [third] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        values (${`${otherPhone}9`}, 'Cy', ${CITY}, 'America/Vancouver') returning id`;
      const thirdId = third?.id ?? "";
      await pass(thirdId, plan, "sent");
      const found = await sql`
        select id from company_for(${thirdId}, ${plan}, ${now}, ${MAX_PASSES_PER_WEEK})`;
      expect(found.map((p) => p.id)).toEqual([otherId]);
      expect(await db.insertIntro({ ...intro(4), personId: thirdId })).toBe(false);
      await sql`delete from people where id = ${thirdId}`;
      const rows = await sql`
        select asker_id, other_id, status, workflow_id from intros where plan_id = ${plan}`;
      expect(rows).toEqual([
        { asker_id: personId, other_id: otherId, status: "suggested", workflow_id: "intro-test-1" },
      ]);
      // Once proposed, the pair isn't offered this plan again.
      expect((await db.companyPlans(personId, now)).find((p) => p.id === plan)?.someone).toBe(
        false,
      );
    });
  });

  describe("an introduction waiting for a person, then for its two answers", () => {
    async function introduction() {
      const { personId, planIds } = await seed();
      const [other] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
      const otherId = other?.id ?? "";
      const [row] = await sql<{ id: string }[]>`
        insert into intros (plan_id, asker_id, other_id)
        values (${planIds[0] ?? ""}, ${personId}, ${otherId}) returning id`;
      return { personId, otherId, id: row?.id ?? "" };
    }
    const waiting = async (id: string) => (await db.inbox()).intros.filter((i) => i.id === id);

    test("the inbox lists it until a person decides; one decision wins and can be undone", async () => {
      const { id } = await introduction();
      expect(await waiting(id)).toMatchObject([
        { askerName: "Ari", otherName: "Bo", title: "Plan 1" },
      ]);
      expect(await db.introStatus("00000000-0000-4000-8000-00000000dead")).toBeUndefined();

      expect(await db.claimIntro(id, "approve")).toBe(true);
      expect(await db.claimIntro(id, "reject")).toBe(false);
      expect(await db.claimIntro(id, "approve")).toBe(false);
      // Still `suggested` until the workflow sends the offers, and out of the inbox already.
      expect(await db.introStatus(id)).toBe("approved");
      expect(await waiting(id)).toEqual([]);

      await db.unclaimIntro(id, "approve");
      expect(await db.introStatus(id)).toBe("suggested");
      expect(await waiting(id)).toHaveLength(1);

      expect(await db.claimIntro(id, "reject")).toBe(true);
      expect(await db.introStatus(id)).toBe("rejected");
      await db.unclaimIntro(id, "approve"); // not its claim: nothing changes
      expect(await db.introStatus(id)).toBe("rejected");
      await db.unclaimIntro(id, "reject");
      expect(await db.introStatus(id)).toBe("suggested");
    });

    test("the question is open for each of the two until that one answers", async () => {
      const { personId, otherId, id } = await introduction();
      expect(await db.openIntros(personId)).toEqual([]); // not asked yet
      await db.saveIntroAnswer(id, "asker", true); // an answer before the question isn't kept
      await sql`update intros set status = 'offered', offered_at = now() where id = ${id}`;
      expect(await db.openIntros(personId)).toMatchObject([
        { introId: id, side: "asker", title: "Plan 1" },
      ]);
      expect(await db.openIntros(otherId)).toMatchObject([{ introId: id, side: "other" }]);

      await db.saveIntroAnswer(id, "asker", true);
      await db.saveIntroAnswer(id, "asker", false); // the first answer stands
      expect(await db.openIntros(personId)).toEqual([]);
      expect(await db.openIntros(otherId)).toHaveLength(1);
      const [row] = await sql`select asker_yes, other_yes from intros where id = ${id}`;
      expect(row).toEqual({ asker_yes: true, other_yes: null });
    });
  });

  // The REPORT conversation end to end: the real queries under the real fast path.
  describe("REPORT and BLOCK", () => {
    const turn = (personId: string, texts: string[], sids: string[]) =>
      runTurn(personId, texts, { db, signal: async () => true, cancel: async () => {} }, sids);
    const reports = (personId: string) => sql<
      { kind: string; step: string | null; messageSid: string; detailsSid: string | null }[]
    >`select kind, step, message_sid as "messageSid", details_sid as "detailsSid"
      from reports where person_id = ${personId} order by created_at, id`;
    const sent = async (personId: string) =>
      (
        await sql<{ body: string }[]>`
          select body from messages where person_id = ${personId} and direction = 'out'
          order by created_at, id`
      ).map((m) => m.body);

    test("REPORT, a category, then who: one report, three texts, each written once", async () => {
      const { personId } = await seed();
      expect(await turn(personId, ["REPORT"], ["SMr1"])).toBe("report");
      expect(await reports(personId)).toEqual([
        { kind: "other", step: "category", messageSid: "SMr1", detailsSid: null },
      ]);
      expect(await turn(personId, ["2"], ["SMr2"])).toBe("report");
      expect(await turn(personId, ["the thursday run, tall guy in a red jacket"], ["SMr3"])).toBe(
        "report",
      );
      const done = [{ kind: "harassment", step: null, messageSid: "SMr1", detailsSid: "SMr3" }];
      expect(await reports(personId)).toEqual(done);
      const texts = [copy.reportCategory(), copy.reportWho(), copy.reportThanks()];
      expect(await sent(personId)).toEqual(texts);

      // Each turn again, as after a crash before its texts were marked read: nothing changes.
      await turn(personId, ["REPORT"], ["SMr1"]);
      await turn(personId, ["2"], ["SMr2"]);
      await turn(personId, ["the thursday run, tall guy in a red jacket"], ["SMr3"]);
      expect(await reports(personId)).toEqual(done);
      expect(await sent(personId)).toEqual(texts);

      // The conversation is over, so the next text is an ordinary one.
      expect(await turn(personId, ["thanks"], ["SMr4"])).toBe("for the model");
    });

    test("a run that died between the step and its reply sends the reply the second time", async () => {
      const { personId } = await seed();
      await db.startReport({ personId, kind: "other", step: "category", sid: "SMc1" });
      expect(await sent(personId)).toEqual([]);
      expect(await turn(personId, ["REPORT"], ["SMc1"])).toBe("report");
      expect(await reports(personId)).toHaveLength(1);
      expect(await sent(personId)).toEqual([copy.reportCategory()]);
    });

    test("words where a number was asked for are filed as their own account", async () => {
      const { personId } = await seed();
      await turn(personId, ["report"], ["SMw1"]);
      await turn(personId, ["he kept messaging me after the run"], ["SMw2"]);
      expect(await reports(personId)).toEqual([
        { kind: "other", step: null, messageSid: "SMw1", detailsSid: "SMw2" },
      ]);
    });

    test("4 is felt unsafe: the emergency words, then who", async () => {
      const { personId } = await seed();
      await turn(personId, ["REPORT"], ["SMu1"]);
      await turn(personId, ["4"], ["SMu2"]);
      expect((await reports(personId))[0]).toMatchObject({ kind: "felt_unsafe", step: "who" });
      expect((await sent(personId)).slice(1)).toEqual([copy.feltUnsafe(), copy.reportWho()]);
    });

    test("BLOCK asks who; STOP in the middle stops them and closes it as it stands", async () => {
      const { personId } = await seed();
      await turn(personId, ["block"], ["SMb1"]);
      expect(await sent(personId)).toEqual([copy.blockWho()]);
      expect(await turn(personId, ["STOP"], ["SMb2"])).toBe("stopped");
      expect(await reports(personId)).toEqual([
        { kind: "block", step: null, messageSid: "SMb1", detailsSid: null },
      ]);
      expect(await db.personStatus(personId)).toBe("stopped");

      // Stopped: a new REPORT is saved for a person and nothing is sent.
      expect(await turn(personId, ["REPORT"], ["SMb3"])).toBe("report");
      expect(await turn(personId, ["REPORT"], ["SMb3"])).toBe("report");
      expect(await reports(personId)).toHaveLength(2);
      expect(await sent(personId)).toEqual([copy.blockWho()]);
    });

    test("someone overlap introduced them to: picked by number, blocked before anyone reads it", async () => {
      const { personId, planIds } = await seed();
      const [other] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
      const otherId = other?.id ?? "";
      const [plan = "", later = ""] = planIds;
      // Bo asked, Ari said yes too, and the names went out yesterday. One still waiting, and
      // one made after the report opens, aren't people Ari has been told about.
      await sql`
        insert into intros (plan_id, asker_id, other_id, status, updated_at)
        values (${plan}, ${otherId}, ${personId}, 'introduced', now() - interval '1 day'),
               (${later}, ${personId}, ${otherId}, 'offered', now() - interval '1 day')`;

      expect(await turn(personId, ["BLOCK"], ["SMp1"])).toBe("report");
      const [bo, ...rest] = await db.introducedTo((await db.openReport(personId))?.id ?? "");
      expect(rest).toEqual([]);
      expect(bo).toMatchObject({ personId: otherId, planId: plan, firstName: "Bo" });
      if (!bo) throw new Error("nobody listed");
      expect(await sent(personId)).toEqual([copy.blockWho([bo])]);
      await sql`update intros set status = 'introduced', updated_at = now() where plan_id = ${later}`;

      expect(await turn(personId, ["1"], ["SMp2"])).toBe("report");
      expect(await turn(personId, ["1"], ["SMp2"])).toBe("report"); // the turn runs again
      expect(await sent(personId)).toEqual([copy.blockWho([bo]), copy.reportThanks()]);
      // Kept apart already, with the report still waiting for a person.
      const [kept] = await sql`select kept_apart(${personId}, ${otherId}) as apart`;
      expect(kept?.apart).toBe(true);
      const [report] = await sql`
        select about_person_id, plan_id, handled_at, step, details_sid from reports
        where person_id = ${personId}`;
      expect(report).toEqual({
        about_person_id: otherId,
        plan_id: plan,
        handled_at: null,
        step: null,
        details_sid: null,
      });
      expect((await db.inbox()).reports.find((r) => r.personId === personId)).toMatchObject({
        kind: "block",
        aboutPersonId: otherId,
      });
      // The other member is told nothing.
      expect(await sql`select 1 from messages where person_id = ${otherId}`).toEqual([]);
    });

    test("an unanswered question lapses after an hour, and a new REPORT closes it", async () => {
      const { personId } = await seed();
      await turn(personId, ["REPORT"], ["SMl1"]);
      await sql`update reports set asked_at = now() - interval '61 minutes' where person_id = ${personId}`;
      expect(await turn(personId, ["anything on saturday?"], ["SMl2"])).toBe("for the model");
      expect(await turn(personId, ["REPORT"], ["SMl3"])).toBe("report");
      expect((await reports(personId)).map((r) => r.step)).toEqual([null, "category"]);
    });

    test("the hour runs from the question, not from REPORT", async () => {
      const { personId } = await seed();
      await turn(personId, ["REPORT"], ["SMh1"]);
      await sql`
        update reports set created_at = now() - interval '59 minutes',
                           asked_at = now() - interval '59 minutes'
        where person_id = ${personId}`;
      await turn(personId, ["1"], ["SMh2"]);
      // An hour and a half after REPORT, half an hour after "who?" was asked.
      await sql`
        update reports set created_at = now() - interval '90 minutes',
                           asked_at = now() - interval '30 minutes'
        where person_id = ${personId}`;
      expect(await turn(personId, ["sam, from the run"], ["SMh3"])).toBe("report");
      expect(await reports(personId)).toEqual([
        { kind: "uncomfortable", step: null, messageSid: "SMh1", detailsSid: "SMh3" },
      ]);
    });

    test("REPORT or BLOCK while a report is open starts a new one and closes the old", async () => {
      const { personId } = await seed();
      await turn(personId, ["BLOCK"], ["SMn1"]);
      await turn(personId, ["sam from the run"], ["SMn2"]);
      await turn(personId, ["block"], ["SMn3"]); // a second person
      await turn(personId, ["REPORT"], ["SMn4"]); // then something else, before answering
      expect(await reports(personId)).toEqual([
        { kind: "block", step: null, messageSid: "SMn1", detailsSid: "SMn2" },
        { kind: "block", step: null, messageSid: "SMn3", detailsSid: null },
        { kind: "other", step: "category", messageSid: "SMn4", detailsSid: null },
      ]);
      expect(await sent(personId)).toEqual([
        copy.blockWho(),
        copy.reportThanks(),
        copy.blockWho(),
        copy.reportCategory(),
      ]);
      // And each of those again changes nothing.
      await turn(personId, ["block"], ["SMn3"]);
      await turn(personId, ["REPORT"], ["SMn4"]);
      expect(await reports(personId)).toHaveLength(3);
    });

    test("felt unsafe in the model's turn isn't mistaken for a conversation on a retry", async () => {
      const { personId } = await seed();
      await db.saveReport({ personId, kind: "felt_unsafe", sid: "SMm1" });
      expect(await turn(personId, ["it got weird at the end"], ["SMm1"])).toBe("for the model");
    });
  });

  // Sign-up (signup.ts), on the real tables.
  describe("sign-up", () => {
    const form: SignUp = {
      words: "easy evening runs",
      freeTimes: ["Weekend days"],
      wantsCompany: true,
      wantsIntro: false,
      pairWith: "women",
      gender: null,
      firstName: "Ari",
      phone,
      consentText: CONSENT_WORDING,
    };
    const NOW = new Date("2026-12-01T18:00:00Z");
    const confirms = async () =>
      (await sql`select body, status from messages where phone = ${phone} and kind = 'confirm'`)
        .length;

    test("the same number twice is one pending row and one text", async () => {
      await clear();
      const id = await db.signUp(form, NOW);
      const again = await db.signUp({ ...form, firstName: "Arielle", words: "board games" }, NOW);
      expect(again).toBe(id);
      const rows = await sql`
        select status, first_name, about, consent_text, consented_at, adult_confirmed_at,
               free_times, wants_company, pair_with, gender, city, timezone
        from people where phone = ${phone}`;
      expect(rows).toEqual([
        {
          status: "pending",
          first_name: "Arielle", // the later answers replace the earlier ones
          about: "board games",
          consent_text: CONSENT_WORDING,
          consented_at: NOW,
          adult_confirmed_at: NOW,
          free_times: ["Weekend days"],
          wants_company: true,
          pair_with: "women",
          gender: null,
          city: "Vancouver",
          timezone: "America/Vancouver",
        },
      ]);

      const text = { personId: id ?? "", body: copy.confirmNumber("Ari"), key: `confirm:${id}:d1` };
      await db.sendConfirm(text);
      await db.sendConfirm(text); // the same day: the same key
      expect(await confirms()).toBe(1);
    });

    test("YES makes a pending member active and welcomes them once", async () => {
      await clear();
      const id = (await db.signUp(form, NOW)) ?? "";
      expect(await db.confirmNumber(id)).toBe(true);
      expect(await db.personStatus(id)).toBe("active");
      expect(await db.confirmNumber(id)).toBe(false); // already a member: nothing more
      const sent = await sql`select body from messages where phone = ${phone} and kind = 'reply'`;
      expect(sent.map((m) => m.body)).toEqual([copy.welcome("Ari")]);

      // A turn that failed after the text and before the status runs again: no second text.
      await sql`update people set status = 'pending' where id = ${id}`;
      expect(await db.confirmNumber(id)).toBe(true);
      expect(
        (await sql`select 1 from messages where phone = ${phone} and kind = 'reply'`).length,
      ).toBe(1);
      expect(await db.personStatus(id)).toBe("active");
    });

    test("a member's or a stopped number's row is left alone, and gets no text", async () => {
      for (const status of ["active", "stopped", "paused"]) {
        await clear();
        const { personId } = await seed();
        await sql`update people set status = ${status} where id = ${personId}`;
        expect(await db.signUp({ ...form, firstName: "Someone Else" }, NOW)).toBeNull();
        const [row] = await sql`select first_name, status from people where id = ${personId}`;
        expect(row).toEqual({ first_name: "Ari", status });
        // Even handed the id, the confirmation only goes to someone still pending.
        await db.sendConfirm({ personId, body: "x", key: `confirm:${personId}:d1` });
        expect(await confirms()).toBe(0);
      }
    });
  });

  // The owner's inbox (admin.ts), on the real tables.
  describe("the inbox", () => {
    async function two() {
      const { personId, planIds } = await seed();
      const [other] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        values (${otherPhone}, 'Bo', ${CITY}, 'America/Vancouver') returning id`;
      return { personId, otherId: other?.id ?? "", planIds };
    }
    const inbound = (personId: string, sid: string, body: string) => sql`
      insert into messages (person_id, phone, direction, body, kind, provider_sid, status, idempotency_key)
      values (${personId}, ${phone}, 'in', ${body}, 'inbound', ${sid}, 'received', ${`in:${sid}`})`;

    test("suggested passes come by session, the soonest first, last time's people first in each", async () => {
      const { personId, otherId, planIds } = await two();
      const [soon = "", later = ""] = planIds;
      const suggest = async (person: string, plan: string, fit: string) => {
        const [row] = await sql<{ id: string }[]>`
          insert into passes (person_id, plan_id, reason, fit)
          values (${person}, ${plan}, 'x', ${fit}) returning id`;
        return row?.id ?? "";
      };
      await sql`update plans set starts_at = now() + interval '2 days' where id = ${soon}`;
      await sql`update plans set starts_at = now() + interval '3 days' where id = ${later}`;
      const a = await suggest(personId, later, "maybe");
      const b = await suggest(personId, soon, "maybe");
      const c = await suggest(otherId, soon, "strong");
      const listed = (await db.inbox()).passes.filter((p) => [a, b, c].includes(p.id));
      expect(listed.map((p) => [p.id, p.planId, p.cameLastTime])).toEqual([
        [c, soon, true],
        [b, soon, false],
        [a, later, false],
      ]);
    });

    test("lists what waits for a person, felt unsafe first, and nothing that's done", async () => {
      const { personId, otherId, planIds } = await two();
      await db.startReport({ personId, kind: "block", step: null, sid: "SMi1" });
      await db.saveReport({ personId, kind: "felt_unsafe", sid: "SMi2" });
      await inbound(personId, "SMi0", "two hours ago");
      await sql`update messages set created_at = now() - interval '2 hours' where provider_sid = 'SMi0'`;
      await inbound(otherId, "SMi9", "someone else's text");
      await inbound(personId, "SMi3", "bo was weird at the run");
      await db.saveReply({ personId, body: "About Bo...", kind: "reply_held", key: "SMi3:held" });
      await db.saveReply({ personId, body: "Hi!", kind: "reply", key: "SMi3:sent" });
      const suggested = await pass(personId, planIds[0], "suggested");
      await pass(personId, planIds[1], "sent");

      const mine = async () => {
        const all = await db.inbox();
        return {
          reports: all.reports.filter((r) => r.personId === personId).map((r) => r.kind),
          held: all.held.filter((h) => h.personId === personId).map((h) => h.body),
          passes: all.passes.filter((p) => p.id === suggested).map((p) => p.title),
        };
      };
      expect(await mine()).toEqual({
        reports: ["felt_unsafe", "block"],
        held: ["About Bo..."],
        passes: ["Plan 1"],
      });
      const [first] = (await db.inbox()).reports.filter((r) => r.personId === personId);
      expect(first).toMatchObject({ firstName: "Ari", aboutPersonId: null });
      // A held reply comes with the member's texts it answers: theirs only, from the last hour.
      const [held] = (await db.inbox()).held.filter((h) => h.personId === personId);
      expect(held?.texts).toEqual(["bo was weird at the run"]);

      expect(await db.handleReport(first?.id ?? "")).toBe(true);
      expect(await db.handleReport(first?.id ?? "")).toBe(false);
      expect((await mine()).reports).toEqual(["block"]);
    });

    test("the daily read: plans that went out on their source's approval in the last day", async () => {
      const { personId, otherId, planIds } = await two();
      const [fromSource = "", readByPerson = "", old = "", asked = ""] = planIds;
      const FEED = "https://feeds.test/agent-daily-read.ics";
      await sql`delete from sources where url = ${FEED}`;
      const [src] = await sql<{ id: string }[]>`
        insert into sources (name, url, city, timezone, status, approved_at)
        values ('Library', ${FEED}, ${CITY}, 'UTC', 'approved', now()) returning id`;
      await sql`
        update plans set source_id = ${src?.id ?? ""}, source_event_id = id::text
        where id in ${sql([fromSource, readByPerson, old, asked])}`;
      await sql`update plans set approved_at = now() where id = ${readByPerson}`;
      const option = async (who: string, planId: string, ago: string, status = "sent") => {
        const id = crypto.randomUUID();
        await db.insertPass({
          id,
          personId: who,
          planId,
          reason: "",
          textReason: null,
          workflowId: `pass-${id}`,
          option: { no: 1, sentAt: new Date() },
        });
        await sql`
          update passes set status = ${status}, sent_at = now() - ${ago}::interval where id = ${id}`;
      };
      await option(personId, fromSource, "2 hours", "accepted");
      // A standing ask's match: asked, and sent with no option number.
      const match = await pass(otherId, fromSource, "sent");
      await sql`update passes set asked = true, sent_at = now() - interval '1 hour' where id = ${match}`;
      await option(personId, readByPerson, "1 hour"); // a person approved the plan: read already
      await option(personId, old, "25 hours"); // yesterday's read
      await pass(personId, asked, "sent"); // a pass a person approved, not an option

      const offered = (await db.inbox()).offered.filter((o) => o.sourceId === src?.id);
      expect(offered).toEqual([
        expect.objectContaining({
          id: fromSource,
          sourceName: "Library",
          sourceStatus: "approved",
          offAt: null,
          offers: 2,
          yes: 1,
        }),
      ]);
    });

    test("a report's page: their texts, their own count, and who else went to their plans", async () => {
      const { personId, otherId, planIds } = await two();
      const [p0 = "", p1 = ""] = planIds;
      await pass(personId, p0, "accepted");
      await pass(otherId, p0, "accepted"); // Bo went to the same plan
      await pass(personId, p1, "declined"); // a plan they didn't go to isn't offered
      await inbound(personId, "SMd1", "REPORT");
      const id = await db.startReport({ personId, kind: "other", step: "who", sid: "SMd1" });
      await inbound(personId, "SMd2", "the run, tall guy in a red jacket");
      await db.moveReport(id, { kind: "harassment", step: null, details: true, sid: "SMd2" });

      const detail = await db.reportDetail(id);
      expect(detail?.report).toMatchObject({
        kind: "harassment",
        firstName: "Ari",
        messageSid: "SMd1",
        detailsSid: "SMd2",
        reportsMade: 1,
        aboutPersonId: null,
      });
      expect(detail?.texts.map((t) => [t.sid, t.body])).toEqual([
        ["SMd1", "REPORT"],
        ["SMd2", "the run, tall guy in a red jacket"],
      ]);
      expect(detail?.plans).toEqual([
        expect.objectContaining({
          id: p0,
          attendees: [{ id: otherId, firstName: "Bo", reportsAbout: 0 }],
        }),
      ]);
      expect(await db.reportDetail(crypto.randomUUID())).toBeUndefined();
    });

    test("resolving blocks the pair once, whoever's id is smaller, and counts against them", async () => {
      const { personId, otherId, planIds } = await two();
      const [p0 = ""] = planIds;
      await pass(personId, p0, "accepted");
      await pass(otherId, p0, "accepted");
      const id = await db.startReport({ personId, kind: "uncomfortable", step: null, sid: "SMv1" });
      const blocks = () =>
        sql`select report_id from blocks where ${personId} in (person_a, person_b)`;

      expect(await db.resolveReport(id, personId, null)).toBe("same person");
      expect(await db.resolveReport(id, crypto.randomUUID(), null)).toBe("no such person or plan");
      expect(await db.resolveReport(id, otherId, crypto.randomUUID())).toBe(
        "no such person or plan",
      );
      expect(await db.resolveReport(crypto.randomUUID(), otherId, null)).toBe("no report");
      expect(await blocks()).toHaveLength(0);

      expect(await db.resolveReport(id, otherId, p0)).toBe("blocked");
      expect(await db.resolveReport(id, otherId, p0)).toBe("blocked"); // pressed twice
      expect(await blocks()).toEqual([{ report_id: id }]);
      // Naming a second person would leave the first block behind, so it's refused.
      const [third] = await sql<{ id: string }[]>`
        insert into people (phone, first_name, city, timezone)
        values (${`${otherPhone}9`}, 'Cy', ${CITY}, 'America/Vancouver') returning id`;
      expect(await db.resolveReport(id, third?.id ?? "", p0)).toBe("already resolved");
      await sql`delete from people where id = ${third?.id ?? ""}`;
      const detail = await db.reportDetail(id);
      expect(detail?.report).toMatchObject({ aboutPersonId: otherId, planId: p0 });
      expect(detail?.plans[0]?.attendees[0]?.reportsAbout).toBe(1);

      // The block does its work: the other no longer sees a plan this member is going to.
      const window = [new Date(), new Date(Date.now() + 14 * 86_400_000)] as const;
      await sql`delete from passes where person_id = ${otherId}`;
      const seen = (await db.searchPlans(otherId, "", ...window)).map((p) => p.id);
      expect(seen).not.toContain(p0);

      // Once a person has followed up, the report is closed to changes.
      await db.handleReport(id);
      expect(await db.resolveReport(id, otherId, p0)).toBe("already handled");
    });

    test("a held reply: claimed by one caller, sent as a new reply, out of history either way", async () => {
      const { personId } = await two();
      const hold = async (key: string) => {
        await db.saveReply({ personId, body: "About Bo...", kind: "reply_held", key });
        const [row] = await sql<{ id: string }[]>`
          select id from messages where idempotency_key = ${key}`;
        return row?.id ?? "";
      };
      const id = await hold("SMh1:held");
      expect(await db.heldReply(id)).toEqual({
        personId,
        body: "About Bo...",
        kind: "reply_held",
        status: "active",
        timezone: "America/Vancouver",
      });

      // Send and discard at the same moment: the database lets one through.
      const claims = await Promise.all([
        db.claimHeldReply(id, "sent"),
        db.claimHeldReply(id, "discarded"),
      ]);
      expect(claims.filter(Boolean)).toHaveLength(1);
      await db.unclaimHeldReply(id); // back in the inbox only if it was the send that won
      await db.claimHeldReply(id, "sent");
      const sentOrDiscarded = (await db.heldReply(id))?.kind;
      expect(["reply_held_sent", "reply_held_discarded"]).toContain(sentOrDiscarded);

      const second = await hold("SMh2:held");
      expect(await db.claimHeldReply(second, "sent")).toBe(true);
      expect(await db.sendHeldReply(second, { personId, body: "About Bo..." })).toBe(true);
      expect(await db.sendHeldReply(second, { personId, body: "About Bo..." })).toBe(true);
      expect((await db.inbox()).held.map((h) => h.id)).not.toContain(second);
      // The model's history shows what was sent, once, and neither held original.
      expect((await db.recentMessages(personId, [])).map((m) => m.kind)).toEqual(["reply"]);

      // A member who stopped since it was held gets nothing, and the caller is told.
      const third = await hold("SMh3:held");
      await db.setStopped(personId);
      expect(await db.sendHeldReply(third, { personId, body: "About Bo..." })).toBe(false);
      expect((await db.heldReply(third))?.status).toBe("stopped");
    });
  });

  test("replies are saved once per key; recent history leaves out this turn and held replies", async () => {
    const { personId } = await seed();
    const inbound = (sid: string, body: string, ago: string) => sql`
      insert into messages (person_id, phone, direction, body, kind, provider_sid, status,
                            idempotency_key, created_at)
      values (${personId}, ${phone}, 'in', ${body}, 'inbound', ${sid}, 'received', ${`in:${sid}`},
              now() - ${ago}::interval)`;
    await inbound("SMold", "hi", "2 hours");
    await db.saveReply({ personId, body: "Hey!", kind: "reply", key: "turn:SMold:reply:0" });
    await db.saveReply({ personId, body: "Hey again", kind: "reply", key: "turn:SMold:reply:0" });
    await db.saveReply({
      personId,
      body: "about Sam",
      kind: "reply_held",
      key: "turn:SMold:reply:1",
    });
    await inbound("SMnow", "anyone for a run thu?", "1 second");

    const recent = await db.recentMessages(personId, ["SMnow"]);
    expect(recent.map((m) => [m.direction, m.kind, m.body])).toEqual([
      ["in", "inbound", "hi"],
      ["out", "reply", "Hey!"],
    ]);
    const [held] =
      await sql`select status from messages where idempotency_key = 'turn:SMold:reply:1'`;
    expect(held?.status).toBe("dry_run");
    expect(await db.recentMessages(personId, [], 1)).toHaveLength(1);
  });

  // Sources and the catalogue (admin.ts; design 0005), on the real tables.
  describe("the catalogue", () => {
    const FEED = "https://feeds.test/agent-test.ics";
    async function clearSource() {
      await sql`delete from plans where source_id in (select id from sources where url = ${FEED})`;
      await sql`delete from sources where url = ${FEED}`;
    }
    afterAll(clearSource);
    const source = async (id: string) => (await db.listSources()).find((s) => s.id === id);

    test("a source: added once, approved once, listed with its coming plans, switched off", async () => {
      await clearSource();
      const feed = {
        name: "Agent test feed",
        url: FEED,
        city: CITY,
        timezone: "America/Vancouver",
      };
      const id = (await db.addSource(feed)) ?? "";
      expect(await db.addSource(feed)).toBeNull(); // the same address again
      expect(await source(id)).toMatchObject({
        status: "proposed",
        approvedAt: null,
        comingPlans: 0,
      });

      expect(await db.approveSource(id, "owner")).toBe("approved");
      const first = (await source(id))?.approvedAt;
      expect(await db.approveSource(id, "someone else")).toBe("already");
      const [row] = await sql<{ approved_by: string; approved_at: Date }[]>`
        select approved_by, approved_at from sources where id = ${id}`;
      expect([row?.approved_by, row?.approved_at]).toEqual(["owner", first]);
      expect(await db.approveSource("00000000-0000-4000-8000-000000000000", "owner")).toBe("none");

      // Two coming plans from it, one of them switched off, and one that's over.
      await sql`
        insert into plans (title, city, timezone, venue, meet_point, starts_at, source_id, source_event_id)
        select 'Feed plan ' || n, ${CITY}, 'America/Vancouver', 'Agent Test Park', '',
               now() + (n - 2) * interval '3 days', ${id}, 'e' || n
        from generate_series(1, 3) n`;
      const coming = await db.cataloguePlans(id);
      expect(coming.map((p) => p.title)).toEqual(["Feed plan 3"]); // 1 is past, 2 starts now
      expect(coming[0]).toMatchObject({ approvedAt: null, offAt: null, status: "live" });
      expect((await source(id))?.comingPlans).toBe(1);
      expect(await db.switchOffPlan(coming[0]?.id ?? "")).toBe(true);
      expect((await source(id))?.comingPlans).toBe(0);
      // Still listed, marked off, and the first time is the one kept.
      const offAt = (await db.cataloguePlans(id))[0]?.offAt;
      expect(offAt).not.toBeNull();
      await db.switchOffPlan(coming[0]?.id ?? "");
      expect((await db.cataloguePlans(id))[0]?.offAt).toEqual(offAt);

      expect(await db.switchOffSource(id)).toBe(true);
      expect((await source(id))?.status).toBe("off");
      // Approving it again doesn't turn it back on, and the first approval's record stays.
      expect(await db.approveSource(id, "someone else")).toBe("off");
      expect(await source(id)).toMatchObject({ status: "off", approvedAt: first });
      expect(await db.switchOffSource("00000000-0000-4000-8000-000000000000")).toBe(false);
    });

    test("a typed-in plan is approved by the person who typed it, and listed apart from feeds", async () => {
      await clear();
      const id = await db.addPlan({
        title: "Typed-in plan",
        description: "Bring a game.",
        tags: ["games"],
        city: CITY,
        timezone: "America/Vancouver",
        venue: "Agent Test Park",
        meetPoint: "the gate",
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: null,
        capacity: 8,
        priceCents: 0,
      });
      const [row] = await sql<
        { approved_at: Date | null; source_id: string | null; price_cents: number }[]
      >`
        select approved_at, source_id, price_cents from plans where id = ${id}`;
      expect(row?.approved_at).not.toBeNull();
      expect([row?.source_id, row?.price_cents]).toEqual([null, 0]);
      expect((await db.cataloguePlans(null)).map((p) => p.id)).toContain(id);
    });

    test("unanswered offers are found by plan and by source, and an accepted pass is left", async () => {
      await clearSource();
      const { personId, planIds } = await seed();
      const id = (await db.addSource({ name: "t", url: FEED, city: CITY, timezone: "UTC" })) ?? "";
      await sql`update plans set source_id = ${id}, source_event_id = id::text
                where id in ${sql(planIds.slice(0, 4))}`;
      const suggested = await pass(personId, planIds[0], "suggested");
      const sent = await pass(personId, planIds[1], "sent");
      const accepted = await pass(personId, planIds[2], "accepted");
      const declined = await pass(personId, planIds[3], "declined");
      const elsewhere = await pass(personId, planIds[4], "sent"); // not this source's plan

      expect(await db.unansweredOffers({ planId: planIds[1] ?? "" })).toEqual([sent]);
      expect((await db.unansweredOffers({ sourceId: id })).sort()).toEqual(
        [suggested, sent].sort(),
      );

      // An id that was answered meanwhile isn't touched.
      // One of the four had said yes by the time they were expired.
      expect(await db.expireOffers([suggested, sent, accepted, declined])).toBe(1);
      expect(await db.expireOffers([])).toBe(0);
      const rows = await sql<{ id: string; status: string }[]>`
        select id, status from passes where person_id = ${personId}`;
      const status = (passId: string) => rows.find((r) => r.id === passId)?.status;
      expect([suggested, sent, accepted, declined, elsewhere].map(status)).toEqual([
        "expired",
        "expired",
        "accepted",
        "declined",
        "sent",
      ]);
    });

    test("a series: added active, listed with its next session, paused, resumed, ended for good", async () => {
      const id = await db.addSeries(
        {
          title: "Agent test run",
          description: "",
          tags: ["run"],
          city: CITY,
          timezone: "America/Vancouver",
          venue: "Test Beach",
          meetPoint: "the pool steps",
          weekday: 4,
          startsAt: "18:30",
          minutes: 90,
          capacity: 8,
        },
        "owner",
      );
      try {
        const listed = async () => (await db.listSeries()).find((r) => r.id === id);
        expect(await listed()).toMatchObject({
          startsAt: "18:30",
          status: "active",
          nextSession: null,
        });
        const soon = new Date(Date.now() + 86_400_000);
        await sql`insert into plans (title, city, timezone, venue, meet_point, starts_at, series_id, hosted)
                  values ('Agent test run', ${CITY}, 'America/Vancouver', 'Test Beach', 'steps',
                          ${soon}, ${id}, true)`;
        expect((await listed())?.nextSession?.getTime()).toBe(soon.getTime());

        expect(await db.setSeriesStatus(id, "paused", ["active"])).toBe("paused");
        expect(await db.setSeriesStatus(id, "paused", ["active"])).toBe("paused"); // twice
        expect(await db.setSeriesStatus(id, "active", ["paused"])).toBe("active");
        expect(await db.setSeriesStatus(id, "ended", ["active", "paused"])).toBe("ended");
        expect(await db.setSeriesStatus(id, "active", ["paused"])).toBe("ended"); // stays ended
        expect(
          await db.setSeriesStatus("00000000-0000-4000-8000-000000000000", "paused", ["active"]),
        ).toBeNull();
      } finally {
        await sql`delete from plans where series_id = ${id}`;
        await sql`delete from series where id = ${id}`;
      }
    });
  });
});
