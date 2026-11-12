-- migrate:up

-- Things a person must read, starting with "felt unsafe" (decisions 0018, 0029). The member's
-- words stay in messages, found by the sid; a report only points at them. Kept, unlinked, when
-- a member is deleted, like their texts (decision 0021).
create table reports (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid references people (id) on delete set null,
  kind        text not null check (kind in ('felt_unsafe')),
  message_sid text not null,                        -- Twilio's id of the text that raised it
  created_at  timestamptz not null default now(),
  handled_at  timestamptz,                          -- set by the person who followed up
  unique (kind, message_sid)                        -- a retried turn reports once
);

create index reports_open on reports (created_at) where handled_at is null;

-- migrate:down

drop table reports;
