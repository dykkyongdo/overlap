-- migrate:up

-- When a person approved an introduction (design 0004, section 6). The workflow sends the two
-- offers at the next texting hour, so an approved introduction can stay `suggested` overnight:
-- this is what takes it out of the inbox, and what makes a reject after an approve a refusal
-- and not a signal the workflow drops. Works with the running code (decision 0017): a new
-- nullable column nothing reads yet.
alter table intros add column approved_at timestamptz;

-- migrate:down

alter table intros drop column approved_at;
