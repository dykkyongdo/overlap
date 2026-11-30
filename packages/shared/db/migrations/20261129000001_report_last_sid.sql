-- migrate:up

-- Two columns for the REPORT conversation (design 0004, section 5).
--
-- last_sid: the last text the conversation applied. It is written in the same statement as the
-- step, so a turn that runs again after a crash can tell which texts it already answered and
-- never files one twice.
--
-- asked_at: when the open question was asked. It lapses an hour after this, not an hour after
-- the report opened, so someone who picks a category late still has the hour to say who.
alter table reports
  add column last_sid text,
  add column asked_at timestamptz not null default now();

-- migrate:down

alter table reports drop column last_sid, drop column asked_at;
