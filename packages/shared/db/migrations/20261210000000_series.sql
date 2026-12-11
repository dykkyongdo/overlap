-- migrate:up

-- Series (design 0006, section 5; decision 0037, item 1): overlap's own weekly plans, entered
-- once in the inbox; the import makes each session a week ahead. Works with the running code
-- (decision 0017): a new table, and new plan columns with defaults that nothing reads yet.

create table series (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text not null default '',
  tags        text[] not null default '{}',
  city        text not null,
  timezone    text not null,                         -- IANA; the weekday and time are local
  venue       text not null,
  meet_point  text not null,
  weekday     smallint not null check (weekday between 0 and 6),  -- 0 is Sunday, as extract(dow)
  starts_at   time not null,                         -- local, kept across a clock change
  minutes     integer not null check (minutes > 0),  -- how long a session lasts
  capacity    integer not null check (capacity > 0), -- the group's size
  -- active: makes sessions. paused: makes none; sessions already made go ahead. ended: for good.
  status      text not null default 'active' check (status in ('active', 'paused', 'ended')),
  created_by  text not null,
  created_at  timestamptz not null default now()
);

alter table plans
  add column series_id uuid references series (id),
  -- overlap runs it (design 0006, section 4): only these get the greeter, "still in?" and the call.
  add column hosted    boolean not null default false,
  add constraint plans_series_hosted check (series_id is null or hosted),
  -- A session is made once, however often the import runs. Other plans have nulls, never equal.
  add constraint plans_series_session unique (series_id, starts_at);

-- migrate:down

alter table plans
  drop constraint plans_series_session,
  drop constraint plans_series_hosted,
  drop column hosted,
  drop column series_id;

drop table series;
