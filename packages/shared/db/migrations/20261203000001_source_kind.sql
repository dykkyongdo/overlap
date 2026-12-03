-- migrate:up

-- A second kind of source (design 0005, section 5; F1.7): a BiblioCommons events RSS feed, the
-- library's. Works with the running code (decision 0017): the old code only ever writes 'ical'.

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical', 'bibliocommons'));

-- migrate:down

-- Fails while a bibliocommons source exists: switch it off and delete it (and its plans) first.

alter table sources drop constraint sources_kind_check;
alter table sources add constraint sources_kind_check check (kind in ('ical'));
