-- ORDER IMPORTS: background import records and per-row results.
--
-- `imports` is the job the tool creates before it queues batches: whose import
-- it is, how many rows the CSV held and whether it is still running. The
-- consumer reads it again for every queue message, which is how it proves the
-- import belongs to the company and user in the tenant envelope.
--
-- Status:
--   in_progress  the batches are still being processed
--   completed    every row has a recorded result (done or failed)
--   refused      the user lost the authority to import, so the rest was stopped
--   failed       the import could not be queued, so nothing ran
--
-- `import_rows` holds one result per processed CSV row: either done (with the
-- order it created) or failed (with a reason). Its primary key
-- (org_id, import_id, row_number) is the idempotency key: a retried queue
-- message finds the row already recorded and skips it, so an order is never
-- created twice. A row that has no result yet is still pending.
--
-- RLS: both tables copy 0006's tenant_isolation policy, with USING and
-- WITH CHECK against the transaction-local app.tenant_id. The connector role
-- gets SELECT, INSERT and UPDATE only: no DELETE (no tool removes an import)
-- and no TRUNCATE (RLS does not cover TRUNCATE).

create table if not exists public.imports (
  org_id text not null check (btrim(org_id) <> ''),
  import_id uuid not null,
  created_by text not null check (btrim(created_by) <> ''),
  request_id text not null check (btrim(request_id) <> ''),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'refused', 'failed')),
  total_rows integer not null check (total_rows between 1 and 500),
  stop_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, import_id),
  constraint imports_stop_reason_check
    check ((status in ('refused', 'failed')) = (stop_reason is not null))
);

create table if not exists public.import_rows (
  org_id text not null check (btrim(org_id) <> ''),
  import_id uuid not null,
  row_number integer not null check (row_number >= 2),
  outcome text not null,
  order_id text,
  reason text,
  recorded_at timestamptz not null default now(),
  primary key (org_id, import_id, row_number),
  constraint import_rows_import_fk
    foreign key (org_id, import_id)
    references public.imports (org_id, import_id)
    on delete cascade,
  constraint import_rows_outcome_check
    check (
      (outcome = 'done' and order_id is not null and reason is null)
      or
      (outcome = 'failed' and order_id is null and reason is not null)
    )
);

alter table public.imports enable row level security;
alter table public.imports force row level security;

drop policy if exists tenant_isolation on public.imports;
create policy tenant_isolation on public.imports
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

alter table public.import_rows enable row level security;
alter table public.import_rows force row level security;

drop policy if exists tenant_isolation on public.import_rows;
create policy tenant_isolation on public.import_rows
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

grant select, insert, update on table public.imports to stockroom_app;
grant select, insert, update on table public.import_rows to stockroom_app;

-- Self-check: any failed expectation rolls the whole migration back.
do $$
declare
  expected record;
  enabled boolean;
  forced boolean;
  using_clause text;
  check_clause text;
begin
  for expected in
    select *
    from (values ('public', 'imports'), ('public', 'import_rows'))
      as t(schema_name, table_name)
  loop
    select relrowsecurity, relforcerowsecurity into enabled, forced
    from pg_class
    where oid = format('%I.%I', expected.schema_name, expected.table_name)::regclass;

    if enabled is not true or forced is not true then
      raise exception 'order imports self-check failed: %.% RLS is not enabled and forced',
        expected.schema_name, expected.table_name;
    end if;

    select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
    into using_clause, check_clause
    from pg_policy
    where polrelid = format('%I.%I', expected.schema_name, expected.table_name)::regclass
      and polname = 'tenant_isolation';

    if using_clause is null or check_clause is null then
      raise exception 'order imports self-check failed: %.% policy needs USING and WITH CHECK',
        expected.schema_name, expected.table_name;
    end if;

    if using_clause not like '%app.tenant_id%' or check_clause not like '%app.tenant_id%' then
      raise exception 'order imports self-check failed: %.% policy does not use app.tenant_id',
        expected.schema_name, expected.table_name;
    end if;

    if has_table_privilege('stockroom_app', format('%I.%I', expected.schema_name, expected.table_name), 'TRUNCATE') then
      raise exception 'order imports self-check failed: %.% connector can TRUNCATE',
        expected.schema_name, expected.table_name;
    end if;

    if not has_table_privilege('stockroom_app', format('%I.%I', expected.schema_name, expected.table_name), 'SELECT')
       or not has_table_privilege('stockroom_app', format('%I.%I', expected.schema_name, expected.table_name), 'INSERT')
       or not has_table_privilege('stockroom_app', format('%I.%I', expected.schema_name, expected.table_name), 'UPDATE') then
      raise exception 'order imports self-check failed: %.% connector lacks SELECT/INSERT/UPDATE',
        expected.schema_name, expected.table_name;
    end if;
  end loop;
end
$$;
