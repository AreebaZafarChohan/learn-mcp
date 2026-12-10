-- CSRF synchronizer tokens for the custom login and consent pages.
--
-- Only hashes are stored. A row is bound to the browser-held secret cookie, the
-- route, and one signed OAuth transaction, and is consumed atomically with one
-- conditional UPDATE. See `src/csrf.ts`.
create table if not exists csrf_token (
  token_hash text not null primary key,
  secret_hash text not null,
  route text not null check (route in ('login', 'consent')),
  query_hash text not null,
  created_at integer not null,
  expires_at integer not null,
  consumed_at integer
);

create index if not exists csrf_token_expires_at_idx on csrf_token (expires_at);

-- Cleanup: expired rows can never be consumed again (`expires_at > now` is part
-- of the UPDATE), so deleting them is safe and cannot affect an active token.
-- Run it out of band, for example from a scheduled Worker or a manual command:
--
--   delete from csrf_token where expires_at < unixepoch() - 3600;
--
-- The index above keeps that scan cheap. Do not run cleanup inside the request
-- path: a form GET should not pay for a table sweep.
