// The agent's SQL against a real Postgres, migrated by `pnpm db:up`. Runs when DATABASE_URL is
// set (CI sets it); skipped otherwise. Mirrors packages/workers/src/activities.test.ts.

import postgres from "postgres";
import { afterAll, describe, expect, test } from "vitest";
import { createDb } from "./db.ts";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("the agent's queries against Postgres", () => {
  const sql = postgres(url ?? "", { onnotice: () => {} });
  const db = createDb(sql);
  const phone = `+1604556${String(Date.now()).slice(-4)}`;

  async function clear() {
    await sql`delete from messages where phone = ${phone}`;
    await sql`delete from people where phone = ${phone}`; // passes and requests cascade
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
      values (${phone}, 'Ari', 'Vancouver', 'America/Vancouver') returning id`;
    const plans = await sql<{ id: string }[]>`
      insert into plans (title, city, timezone, venue, meet_point, starts_at)
      select 'Plan ' || n, 'Vancouver', 'America/Vancouver', 'Agent Test Park', 'the gate',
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
        { passId: sent, kind: "offer" },
        { passId: asked, kind: "follow_up" },
      ]),
    );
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

    await db.restart(personId);
    expect(await db.personStatus(personId)).toBe("active");
    await sql`update people set status = 'paused' where id = ${personId}`;
    await db.restart(personId);
    expect(await db.personStatus(personId)).toBe("paused");
  });
});
