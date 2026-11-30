-- migrate:up

-- Sign-up (design 0004, section 7; design 0003, round 2). Works with the running code
-- (decision 0017): every new column has a default or is nullable, and nothing writes 'pending'
-- until the sign-up form does.

-- A member starts pending and becomes active by replying YES from their own phone. Pending
-- members get no passes: every sender already asks for status = 'active'.
alter table people drop constraint people_status_check;
alter table people add constraint people_status_check
  check (status in ('pending', 'active', 'paused', 'stopped'));

alter table people
  -- The two boxes (decisions 0023, 0018). Null for anyone added by hand before the form.
  add column consent_text       text,                        -- the exact wording they agreed to
  add column consented_at       timestamptz,
  add column adult_confirmed_at timestamptz,                 -- "I'm 18 or older"
  add column free_times         text[] not null default '{}', -- the form's chips, as shown
  -- Plans and groups always; people only if they ask (decision 0024).
  add column wants_company      boolean not null default false, -- someone to go with
  add column wants_intro        boolean not null default false, -- an introduction
  -- Hard limits (decision 0030): named fields, so matching can check each in SQL. The defaults
  -- here limit nothing, for rows added by hand; the form has its own (design 0003, round 2) and
  -- writes every field.
  add column pair_with          text not null default 'anyone'
                                check (pair_with in ('anyone', 'women', 'men')),
  add column gender             text check (gender in ('woman', 'man', 'nonbinary')), -- null: not said
  add column travel             text not null default 'metro'
                                check (travel in ('close', 'city', 'metro')),
  add column alcohol_ok         boolean not null default true,
  add column max_cost_cents     integer check (max_cost_cents >= 0);  -- null: any; 0: free only

-- "A row is saved only with both boxes ticked" (design 0004, section 7), held here as well as
-- in the form's action.
alter table people add constraint people_pending_consented
  check (status <> 'pending' or (consent_text is not null and consented_at is not null
                                 and adult_confirmed_at is not null));

-- migrate:down

-- A pending member never confirmed their number, so the row goes. Their passes, requests and
-- blocks go with it; their texts and reports stay, unlinked, as for any deleted member
-- (decision 0021).
alter table people drop constraint people_pending_consented;
delete from people where status = 'pending';

alter table people
  drop column consent_text,
  drop column consented_at,
  drop column adult_confirmed_at,
  drop column free_times,
  drop column wants_company,
  drop column wants_intro,
  drop column pair_with,
  drop column gender,
  drop column travel,
  drop column alcohol_ok,
  drop column max_cost_cents;

alter table people drop constraint people_status_check;
alter table people add constraint people_status_check
  check (status in ('active', 'paused', 'stopped'));
