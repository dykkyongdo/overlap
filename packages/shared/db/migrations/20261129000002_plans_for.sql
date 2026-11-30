-- migrate:up

-- Blocks are checked in SQL, never only in the prompt (decision 0018; design 0004, section 4).

-- True if someone across a block from this member holds a pass to the plan that is still
-- waiting or was accepted. The plan is then not offered to them, and neither is told why.
create function blocked_at_plan(member uuid, plan uuid) returns boolean
language sql stable as $$
  select exists (
    select 1
    from blocks b
    join passes p
      on p.person_id = case when b.person_a = member then b.person_b else b.person_a end
    where member in (b.person_a, b.person_b)
      and p.plan_id = plan
      -- OPEN_PASS_STATUSES in packages/shared/src/types.ts; the agent's db.test.ts checks the
      -- two lists agree.
      and p.status in ('suggested', 'approved', 'sent', 'accepted')
  )
$$;

-- The plans a member may be offered: live, in their city, starting in the window, matching any
-- word of `words`, with no pass of theirs already, and not blocked. Words that are empty or only
-- white space (spaces, tabs, newlines) match every plan: the agent lists a window that way. The
-- agent's search and RequestWorkflow both read this, so the same words find the same plans.
create function plans_for(member uuid, words text, starts_from timestamptz, starts_to timestamptz)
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

-- migrate:down

drop function plans_for(uuid, text, timestamptz, timestamptz);
drop function blocked_at_plan(uuid, uuid);
