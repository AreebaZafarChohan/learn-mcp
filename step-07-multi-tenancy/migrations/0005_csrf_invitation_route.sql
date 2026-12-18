-- Allows the invitation acceptance page to use the same CSRF synchronizer
-- tokens as the sign-in and consent pages.
--
-- SQLite cannot alter a CHECK constraint, so the table is rebuilt and the
-- existing rows are copied: their routes are 'login' or 'consent', which the
-- new check still accepts. Tokens are short-lived (5 minutes), so even a
-- failure here would only ask a user to retry.
create table csrf_token_next (
  token_hash text not null primary key,
  secret_hash text not null,
  route text not null check (route in ('login', 'consent', 'invitation')),
  query_hash text not null,
  created_at integer not null,
  expires_at integer not null,
  consumed_at integer
);

insert into csrf_token_next
  (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
  select token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at
  from csrf_token;

drop table csrf_token;

alter table csrf_token_next rename to csrf_token;

create index if not exists csrf_token_expires_at_idx on csrf_token (expires_at);
