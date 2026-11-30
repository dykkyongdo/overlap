-- migrate:up

-- REPORT and BLOCK by text (decisions 0018, 0024; design 0004, sections 4 and 5).
--
-- A report's `kind` is now its category. The column keeps its name and the unique key the
-- running code inserts with (`on conflict (kind, message_sid)`), so this works before the new
-- code is deployed (decision 0017). 'block' is a member asking never to be put with someone.
alter table reports drop constraint reports_kind_check;
alter table reports add constraint reports_kind_check
  check (kind in ('uncomfortable', 'harassment', 'no_show', 'felt_unsafe', 'other', 'block'));

alter table reports
  -- The question the member hasn't answered yet; null once the conversation is over. A report
  -- opened by the word REPORT is 'other' until they pick a category.
  add column step            text check (step in ('category', 'who')),
  add column plan_id         uuid references plans (id) on delete set null,
  -- Who it is about: null until the member picks someone overlap introduced them to, or the
  -- owner works it out in the inbox (0024, amended 2026-11-29).
  add column about_person_id uuid references people (id) on delete set null,
  add column details_sid     text;                  -- the text that says who; its words stay in messages

-- One conversation at a time per member, held by the database like the one open request.
create unique index reports_one_open_conversation on reports (person_id) where step is not null;

-- Two people who are never offered the same small plan or introduced again. One row per pair,
-- smaller id first, so it reads the same from either side. Kept when the report is handled;
-- gone with either member (decision 0021).
create table blocks (
  person_a   uuid not null references people (id) on delete cascade,
  person_b   uuid not null references people (id) on delete cascade,
  report_id  uuid references reports (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (person_a, person_b),
  check (person_a < person_b)
);

create index blocks_person_b on blocks (person_b);

-- migrate:down

drop table blocks;
drop index reports_one_open_conversation;
alter table reports
  drop column step, drop column plan_id, drop column about_person_id, drop column details_sid;
-- The old check allows only felt_unsafe, so the other reports go with the feature.
delete from reports where kind <> 'felt_unsafe';
alter table reports drop constraint reports_kind_check;
alter table reports add constraint reports_kind_check check (kind in ('felt_unsafe'));
