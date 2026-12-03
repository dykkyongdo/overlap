-- migrate:up

-- Sources (design 0005, section 4; decision 0036). A source is one named feed or calendar that
-- a person approves once. Works with the running code (decision 0017): a new table, and new
-- nullable columns on plans that nothing reads yet.

create table sources (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  kind            text not null default 'ical' check (kind in ('ical')),
  url             text not null unique,
  city            text not null,
  timezone        text not null,                    -- IANA; for events whose times carry no zone
  -- proposed: imported and findable, each plan waits for a person. approved: its plans may
  -- answer a member's question at once. off: not imported, its plans hidden.
  status          text not null default 'proposed'
                  check (status in ('proposed', 'approved', 'off')),
  approved_by     text,
  approved_at     timestamptz,
  last_fetched_at timestamptz,
  last_error      text,                             -- null after a fetch that worked
  created_at      timestamptz not null default now(),
  check (status <> 'approved' or approved_at is not null)
);

alter table plans
  -- Both null for a plan someone typed in, which is never a source (0036, limit 2).
  add column source_id       uuid references sources (id),
  add column source_event_id text,                  -- the feed's own id for the event (iCal UID)
  add column source_url      text,                  -- the link back to the listing
  add column price_cents     integer check (price_cents >= 0),  -- null: unknown; 0: known free
  add column approved_at     timestamptz,           -- a person looked at this plan
  add column off_at          timestamptz,           -- a person switched it off; not `cancelled`,
                                                    -- which means the plan isn't happening
  add constraint plans_source_pair check ((source_id is null) = (source_event_id is null)),
  -- An event is imported once. Typed-in plans have nulls here, which never collide.
  add constraint plans_source_event unique (source_id, source_event_id);

-- Every plan so far was typed in by a person, so a person looked at it.
update plans set approved_at = created_at;

-- migrate:down

alter table plans
  drop constraint plans_source_event,
  drop constraint plans_source_pair,
  drop column off_at,
  drop column approved_at,
  drop column price_cents,
  drop column source_url,
  drop column source_event_id,
  drop column source_id;

drop table sources;
