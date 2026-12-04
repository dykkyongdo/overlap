-- migrate:up

-- An option's number in the text that offered it (design 0005, section 6), so a reply of "2"
-- picks that pass without the model. Null for every other pass. The options of one text share
-- their sent_at, which is how the newest list is told from an older one. Works with the running
-- code (decision 0017): a new nullable column, which the code before it ignores.
alter table passes add column option_no smallint check (option_no between 1 and 3);

-- migrate:down

alter table passes drop column option_no;
