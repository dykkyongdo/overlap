-- migrate:up

-- A member starts a plan (design 0006, section 8; decision 0037, item 5). Works with the running
-- code (decision 0017): a column that is null and a status that nothing writes yet, and every
-- query that offers a plan or starts its session (plans_for, sessionMatches, comingSessions)
-- already asks for 'live'.

alter table plans
  -- The member who started it, asked first to greet. Null: overlap's own, or their account is
  -- gone; others may have said yes, so the plan outlives them.
  add column host_id uuid references people (id) on delete set null,
  add constraint plans_host_hosted check (host_id is null or hosted);

-- proposed: waiting for a person, never found or offered. The list must match PLAN_STATUSES in
-- src/types.ts (checked by src/types.test.ts).
alter table plans drop constraint plans_status_check;
alter table plans add constraint plans_status_check
  check (status in ('proposed', 'live', 'done', 'cancelled'));

-- migrate:down

-- Not 'live': nobody has approved them.
update plans set status = 'cancelled' where status = 'proposed';
alter table plans drop constraint plans_status_check;
alter table plans add constraint plans_status_check
  check (status in ('live', 'done', 'cancelled'));
alter table plans
  drop constraint plans_host_hosted,
  drop column host_id;
