-- migrate:up

-- "May this plan be offered at once?" (design 0005, sections 3 and 4; decisions 0029, 0036), and
-- what plans_for now hides. Works with the running code (decision 0017): plans_for keeps its
-- name, arguments and columns, and only returns fewer plans.

-- A plan may answer a member's question at once when it isn't switched off and a person approved
-- either the plan itself or its source. Any other plan can be found, and waits for a person. Read
-- by the agent's search and RequestWorkflow through plans_for's rows, so both say the same.
create function offerable_at_once(pl plans) returns boolean
language sql stable as $$
  select pl.off_at is null
    and (pl.approved_at is not null
         or exists (select 1 from sources s where s.id = pl.source_id and s.status = 'approved'))
$$;

-- As before (20261129000002_plans_for.sql), and also hidden: a plan a person switched off, every
-- plan of a source that is off, and a plan over the member's cost limit. A limit is a hard one
-- (decision 0030): a plan whose price isn't known is over it, so "free only" sees only plans
-- known to be free.
create or replace function plans_for(member uuid, words text, starts_from timestamptz, starts_to timestamptz)
returns setof plans
language sql stable as $$
  select pl.*
  from plans pl
  join people pe on pe.id = member and pe.city = pl.city
  where pl.status = 'live'
    and pl.off_at is null
    and not exists (select 1 from sources s where s.id = pl.source_id and s.status = 'off')
    and (pe.max_cost_cents is null or pl.price_cents <= pe.max_cost_cents)
    and pl.starts_at >= starts_from and pl.starts_at <= starts_to
    and (words !~ '[^[:space:]]' or
         to_tsvector('english', pl.title || ' ' || pl.description || ' ' || array_to_string(pl.tags, ' '))
         @@ replace(plainto_tsquery('english', words)::text, '&', '|')::tsquery)
    and not exists (select 1 from passes p where p.person_id = member and p.plan_id = pl.id)
    and not blocked_at_plan(member, pl.id)
$$;

-- migrate:down

create or replace function plans_for(member uuid, words text, starts_from timestamptz, starts_to timestamptz)
returns setof plans
language sql stable as $$
  select pl.*
  from plans pl
  join people pe on pe.id = member and pe.city = pl.city
  where pl.status = 'live'
    and pl.starts_at >= starts_from and pl.starts_at <= starts_to
    and (words !~ '[^[:space:]]' or
         to_tsvector('english', pl.title || ' ' || pl.description || ' ' || array_to_string(pl.tags, ' '))
         @@ replace(plainto_tsquery('english', words)::text, '&', '|')::tsquery)
    and not exists (select 1 from passes p where p.person_id = member and p.plan_id = pl.id)
    and not blocked_at_plan(member, pl.id)
$$;

drop function offerable_at_once(plans);
