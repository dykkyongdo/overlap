-- migrate:up

-- One open request per member, held by the database, not only by the agent's check: two
-- inserts at once can't both pass "none open yet" (design 0001, keep_looking).
drop index requests_open_by_person;
create unique index requests_one_open_per_person on requests (person_id) where status = 'open';

-- migrate:down

drop index requests_one_open_per_person;
create index requests_open_by_person on requests (person_id) where status = 'open';
