-- migrate:up

-- Capacity is enforced (design 0006, section 6): plans_for hides a plan whose accepted passes
-- reach it, and a yes after it fills makes the pass 'full' (the worker's setPassStatus), which
-- gets "it's full" instead of "You're in". Works with the running code (decision 0017):
-- plans_for keeps its name, arguments and columns, and only returns fewer plans.
-- ponytail: the count reads passes by plan without an index on plan_id; add one
-- (passes (plan_id) where status = 'accepted') when plans number in the thousands.

alter table passes drop constraint passes_status_check;
alter table passes add constraint passes_status_check
  check (status in ('suggested', 'approved', 'sent', 'accepted', 'declined', 'expired', 'cant_make_it', 'full'));

-- As before (20261204000000_offerable.sql), and also hidden: a plan that is full.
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
    and (pl.capacity is null
         or (select count(*) from passes a where a.plan_id = pl.id and a.status = 'accepted') < pl.capacity)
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

update passes set status = 'declined' where status = 'full';
alter table passes drop constraint passes_status_check;
alter table passes add constraint passes_status_check
  check (status in ('suggested', 'approved', 'sent', 'accepted', 'declined', 'expired', 'cant_make_it'));
