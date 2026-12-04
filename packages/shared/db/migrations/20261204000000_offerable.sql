-- migrate:up

-- "May this plan be offered at once?" (design 0005, sections 3 and 4; decisions 0029, 0036), and
-- what plans_for now hides. Works with the running code (decision 0017): plans_for keeps its
-- name, arguments and columns, and only returns fewer plans.

-- A plan may answer a member's question at once when it isn't switched off and a person approved
-- either the plan itself or its source. Any other plan can be found, and waits for a person.
-- Callers apply it to plans_for's rows. Today only the agent's search reads it: every pass,
-- RequestWorkflow's included, still waits for a person's approval in PassWorkflow, so a plan that
-- isn't offerable is rightly queued there. Sending at once (design 0005, section 6) must check it.
create function offerable_at_once(pl plans) returns boolean
language sql stable as $$
  select pl.off_at is null
    and (pl.approved_at is not null
         or exists (select 1 from sources s where s.id = pl.source_id and s.status = 'approved'))
$$;

-- As before (20261129000002_plans_for.sql), and also hidden: a plan a person switched off, every
-- plan of a source that is off, and a plan over the member's cost limit (design 0005, section 4).
-- A known price must be within the limit. An unknown price (null) is hidden only from "free
-- only" (a limit of 0): those members see only plans known to be free.
create or replace function plans_for(member uuid, words text, starts_from timestamptz, starts_to timestamptz)
returns setof plans
language sql stable as $$
  select pl.*
  from plans pl
  join people pe on pe.id = member and pe.city = pl.city
  where pl.status = 'live'
    and pl.off_at is null
    and not exists (select 1 from sources s where s.id = pl.source_id and s.status = 'off')
    and (pe.max_cost_cents is null
         or pl.price_cents <= pe.max_cost_cents
         or (pl.price_cents is null and pe.max_cost_cents > 0))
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
