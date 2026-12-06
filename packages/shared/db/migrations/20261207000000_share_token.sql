-- migrate:up

-- The forwarded link (decision 0035, item 4; design 0005, section 8): a token on each pass,
-- served only while the pass is accepted and its plan isn't over. 22 characters (a random uuid
-- in base64url), so the link stays short in a text. The default is volatile, so each existing
-- pass gets its own. Works with the running code (decision 0017): a new column it never names.
alter table passes add column share_token text not null unique
  default translate(rtrim(encode(uuid_send(gen_random_uuid()), 'base64'), '='), '+/', '-_');

-- migrate:down

alter table passes drop column share_token;
