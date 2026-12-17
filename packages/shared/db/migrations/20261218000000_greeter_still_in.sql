-- migrate:up

-- The greeter, "still in?" and "can't make it" (design 0006, section 6; decision 0037, items 2
-- and 3; decision 0031). Works with the running code (decision 0017): new columns that are null
-- until a session asks, and a status nothing writes yet.

-- A member with a yes, asked the day before to arrive early and say hi. `asked`: no answer yet,
-- or none in time; `yes` and `no` are their answer. The list must match GREETER_ANSWERS in
-- src/types.ts (checked by src/types.test.ts).
alter table passes
  add column greeter          text check (greeter in ('asked', 'yes', 'no')),
  add column greeter_asked_at timestamptz,
  add constraint passes_greeter_asked check ((greeter is null) = (greeter_asked_at is null)),
  -- "Still in?" on the day: null until they answer, or for good if they don't.
  add column still_in          boolean,
  add column still_in_asked_at timestamptz,
  add constraint passes_still_in_asked check (still_in is null or still_in_asked_at is not null);

-- A yes taken back: the pass's reminder and follow-up stop, and it no longer counts as coming.
alter table passes drop constraint passes_status_check;
alter table passes add constraint passes_status_check
  check (status in ('suggested', 'approved', 'sent', 'accepted', 'declined', 'expired', 'cant_make_it'));

-- migrate:down

update passes set status = 'declined' where status = 'cant_make_it';
alter table passes drop constraint passes_status_check;
alter table passes add constraint passes_status_check
  check (status in ('suggested', 'approved', 'sent', 'accepted', 'declined', 'expired'));
alter table passes
  drop constraint passes_still_in_asked,
  drop column still_in_asked_at,
  drop column still_in,
  drop constraint passes_greeter_asked,
  drop column greeter_asked_at,
  drop column greeter;
