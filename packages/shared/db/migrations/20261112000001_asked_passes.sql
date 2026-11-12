-- migrate:up

-- A pass the member asked for ("anything Saturday?") doesn't count against the weekly limit
-- (decisions 0022, 0029). Existing passes were all unasked.
alter table passes add column asked boolean not null default false;

-- The reason in the text, with nothing sensitive in it; `reason` stays the full one, in their
-- own words, for the pass page (decision 0030). Null: the text uses `reason`.
alter table passes add column text_reason text;

-- migrate:down

alter table passes drop column text_reason;
alter table passes drop column asked;
