-- migrate:up

-- Slice 1 (design 0001): people, plans, passes, requests, messages.
-- Status lists here must match the unions in src/types.ts (checked by src/types.test.ts).
-- A member's conversation and the agent's memory live in their Durable Object, not here
-- (decision 0010).

create table people (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null unique,                 -- E.164, e.g. +16045551234
  first_name  text not null,
  city        text not null,
  timezone    text not null,                        -- IANA, e.g. America/Vancouver
  about       text not null default '',             -- short summary for matching, their own words
  status      text not null default 'active'
              check (status in ('active', 'paused', 'stopped')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table plans (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  tags        text[] not null default '{}',
  city        text not null,
  timezone    text not null,
  venue       text not null,
  meet_point  text not null,
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  capacity    integer check (capacity > 0),
  status      text not null default 'live'
              check (status in ('live', 'done', 'cancelled')),
  created_at  timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create index plans_city_starts_at on plans (city, starts_at) where status = 'live';

-- One pass = one person, one thing (decision 0006). Slice 1 only has plans; group_id and
-- intro_id arrive with communities and introductions, and plan_id then becomes nullable.
create table passes (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid not null references people (id) on delete cascade,
  plan_id       uuid not null references plans (id) on delete cascade,
  reason        text not null,                      -- shown to them: their words + plan facts
  fit           text not null check (fit in ('strong', 'good', 'maybe')),
  status        text not null default 'suggested'
                check (status in ('suggested', 'approved', 'sent', 'accepted', 'declined', 'expired')),
  workflow_id   text unique,                        -- pass-<id>
  sent_at       timestamptz,                        -- counts toward the weekly limit
  answered_at   timestamptz,
  feedback      text check (feedback in ('loved', 'fine', 'not_for_me')),
  feedback_note text,                               -- their words
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- The weekly limit counts passes sent in the last 7 days.
create index passes_person_sent_at on passes (person_id, sent_at) where sent_at is not null;

-- Never two open passes for the same person and plan.
create unique index passes_one_open_per_plan on passes (person_id, plan_id)
  where status in ('suggested', 'approved', 'sent', 'accepted');

-- "Keep looking" (design 0001, RequestWorkflow).
create table requests (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references people (id) on delete cascade,
  text        text not null,                        -- their words
  status      text not null default 'open'
              check (status in ('open', 'found', 'expired', 'cancelled')),
  expires_at  timestamptz not null,
  workflow_id text unique,                          -- request-<id>
  created_at  timestamptz not null default now()
);

create index requests_open_by_person on requests (person_id) where status = 'open';

-- Every text in or out. Kept, unlinked, when a member is deleted (decision 0021).
create table messages (
  id              uuid primary key default gen_random_uuid(),
  person_id       uuid references people (id) on delete set null,
  phone           text not null,
  direction       text not null check (direction in ('in', 'out')),
  body            text not null,
  kind            text not null,                    -- e.g. on_it, pass_offer, reminder, follow_up, reply
  pass_id         uuid references passes (id) on delete set null,
  provider_sid    text,                             -- Twilio's id
  status          text not null
                  check (status in ('received', 'dry_run', 'queued', 'sent', 'failed')),
  idempotency_key text unique,                      -- out: a retry never texts twice; in: in:<MessageSid>
  created_at      timestamptz not null default now()
);

create index messages_person_created_at on messages (person_id, created_at);
create index messages_phone_created_at on messages (phone, created_at);

-- migrate:down

drop table messages;
drop table requests;
drop table passes;
drop table plans;
drop table people;
