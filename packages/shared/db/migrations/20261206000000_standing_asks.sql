-- migrate:up

-- Standing asks (design 0005, section 7; decision 0035): "tell me when there's a climbing night",
-- kept until the member drops it. Not a request (design 0001): it never expires. Works with the
-- running code (decision 0017): a new table nothing reads yet.

create table standing_asks (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references people (id) on delete cascade,
  words        text not null check (words ~ '[^[:space:]]'),  -- their words, matched by plans_for
  status       text not null default 'active' check (status in ('active', 'dropped')),
  last_sent_at timestamptz,                                    -- its last text; null: none yet
  created_at   timestamptz not null default now()
);

create index standing_asks_active_by_person on standing_asks (person_id) where status = 'active';

-- At most 3 active per member (shared/src/rules.ts, MAX_STANDING_ASKS). The person's row is locked
-- first, so two inserts at once can't both see 2. FOR NO KEY UPDATE, not FOR UPDATE: it doesn't
-- wait on the KEY SHARE lock every insert that references the person takes (a pass, a message).
create function standing_asks_limit() returns trigger
language plpgsql as $$
begin
  perform 1 from people where id = new.person_id for no key update;
  if (select count(*) from standing_asks
      where person_id = new.person_id and status = 'active' and id <> new.id) >= 3 then
    raise exception 'standing_ask_limit' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger standing_asks_limit
before insert or update of status on standing_asks
for each row when (new.status = 'active') execute function standing_asks_limit();

-- May this ask send a text at `at`? At most one a week (rules.ts, standingAskDue). 168 hours, not
-- '7 days': a day is calendar arithmetic in the session's time zone, an hour off across DST.
create function standing_ask_due(a standing_asks, at timestamptz) returns boolean
language sql immutable as $$
  select a.status = 'active' and (a.last_sent_at is null or a.last_sent_at <= at - interval '168 hours')
$$;

-- migrate:down

drop function standing_ask_due(standing_asks, timestamptz);
drop table standing_asks;
drop function standing_asks_limit();
