-- migrate:up

-- Introductions (decision 0024; design 0004, section 8). Works with the running code
-- (decision 0017): a new table and new functions that nothing reads until the workflow and the
-- agent's tools do.

-- One introduction: two members and the plan they'd go to together. The plan is the only place
-- it can name (the public-place rule, decision 0018), so there is no column for a place, a time
-- or an address. Each side's yes is its own column: a no is never shown to the other (0024,
-- rule 1). The members' passes to the plan stay in `passes` and are found by person and plan.
create table intros (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references plans (id) on delete cascade,
  asker_id    uuid not null references people (id) on delete cascade,  -- who asked for company
  other_id    uuid not null references people (id) on delete cascade,
  asker_yes   boolean,                              -- null: hasn't answered
  other_yes   boolean,
  -- suggested: waiting for a person (rule 2). offered: both asked, waiting for two yeses.
  -- introduced: both said yes, first names released. declined: one said no. expired: no answer
  -- in time. cancelled: a block or report arrived while it waited. rejected: the person said no.
  status      text not null default 'suggested'
              check (status in ('suggested', 'offered', 'introduced', 'declined', 'expired', 'cancelled', 'rejected')),
  workflow_id text unique,                          -- intro-<id>
  offered_at  timestamptz,                          -- counts toward the other's weekly limit
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (asker_id <> other_id)
);

-- Two members are offered the same plan together once, whoever asked and however it ended: a
-- quiet no stays quiet.
create unique index intros_one_per_pair_and_plan
  on intros (plan_id, least(asker_id, other_id), greatest(asker_id, other_id));

create index intros_asker on intros (asker_id);
-- The weekly limit counts the offers a member didn't ask for. Not partial, so deleting a member
-- finds their rows here too.
create index intros_other_offered on intros (other_id, offered_at);

-- True if the two must be kept apart: a block between them, or a report by either about the
-- other, reviewed or not (0024, rule 2).
create function kept_apart(a uuid, b uuid) returns boolean
language sql stable as $$
  select exists (select 1 from blocks
                 where person_a = least(a, b) and person_b = greatest(a, b))
      or exists (select 1 from reports
                 where (person_id = a and about_person_id = b)
                    or (person_id = b and about_person_id = a))
$$;

-- True if someone whose limit is `pair_with` may be paired with someone who describes
-- themselves as `gender` (decision 0030). A limit and no answer: no.
create function pairs_with(pair_with text, gender text) returns boolean
language sql immutable as $$
  select pair_with = 'anyone'
      or (pair_with = 'women' and gender is not distinct from 'woman')
      or (pair_with = 'men' and gender is not distinct from 'man')
$$;

-- The members who may be introduced to `member` at `plan`, as of `at`: canIntroduce in
-- packages/shared/src/rules.ts is the same rule as a pure function, and the agent's db.test.ts
-- checks the two agree. The plan is live and still to come. Both are active and hold a pass to
-- the plan that they were sent or said yes to. The other asked for someone to go with and is
-- under the weekly limit for texts they didn't ask for. Each is inside the other's pairing
-- limit, the two aren't kept apart, and they haven't been offered this plan together before.
-- It returns an id and a first name and nothing else of the other member's row (rule 1).
create function company_for(member uuid, plan uuid, at timestamptz, weekly_limit integer)
returns table (id uuid, first_name text)
language sql stable as $$
  select o.id, o.first_name
  from people me
  join plans pl on pl.id = plan and pl.status = 'live' and pl.starts_at > at
  join people o on o.id <> me.id
  where me.id = member and me.status = 'active'
    and o.status = 'active' and o.wants_company
    and exists (select 1 from passes p
                where p.person_id = me.id and p.plan_id = plan and p.status in ('sent', 'accepted'))
    and exists (select 1 from passes p
                where p.person_id = o.id and p.plan_id = plan and p.status in ('sent', 'accepted'))
    and pairs_with(me.pair_with, o.gender) and pairs_with(o.pair_with, me.gender)
    and not kept_apart(me.id, o.id)
    and not exists (select 1 from intros i
                    where i.plan_id = plan
                      and least(i.asker_id, i.other_id) = least(me.id, o.id)
                      and greatest(i.asker_id, i.other_id) = greatest(me.id, o.id))
    and (select count(*) from passes p
         where p.person_id = o.id and not p.asked and p.sent_at > at - interval '7 days' and p.sent_at <= at)
      + (select count(*) from intros i
         where i.other_id = o.id and i.offered_at > at - interval '7 days' and i.offered_at <= at) < weekly_limit
$$;

-- migrate:down

drop function company_for(uuid, uuid, timestamptz, integer);
drop function pairs_with(text, text);
drop function kept_apart(uuid, uuid);
drop table intros;
