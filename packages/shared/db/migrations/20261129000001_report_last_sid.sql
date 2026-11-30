-- migrate:up

-- The last text the REPORT conversation applied (design 0004, section 5). It is written in the
-- same statement as the step, so a turn that runs again after a crash can tell which texts it
-- already answered and never files one twice.
alter table reports add column last_sid text;

-- migrate:down

alter table reports drop column last_sid;
