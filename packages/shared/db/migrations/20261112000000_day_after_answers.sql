-- migrate:up

-- The day-after text asks how it went and whether they'd see anyone again (decision 0025).
-- "Didn't make it" is an answer too, so a no-show isn't read as no feedback.
-- The list must match FEEDBACKS in src/types.ts (checked by src/types.test.ts).
alter table passes drop constraint passes_feedback_check;
alter table passes add constraint passes_feedback_check
  check (feedback in ('loved', 'fine', 'not_for_me', 'didnt_make_it'));

-- Would they see any of the people from this plan again? Null until they say.
alter table passes add column see_again boolean;

-- migrate:down

alter table passes drop column see_again;
update passes set feedback = null where feedback = 'didnt_make_it';
alter table passes drop constraint passes_feedback_check;
alter table passes add constraint passes_feedback_check
  check (feedback in ('loved', 'fine', 'not_for_me'));
