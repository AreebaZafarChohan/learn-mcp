-- COMPANY SETTINGS: one row per company, protected by row-level security.
--
-- This is business data, so it lives in Neon beside the sales tables and uses
-- the same boundary as 0006: one policy for every role, with both USING and
-- WITH CHECK against the transaction-local company. No shared default exists:
-- a company without a row gets a clear "not configured" answer, never
-- another company's values.
--
-- The connector role gets only the privileges the settings tools use:
-- SELECT for reads, INSERT and UPDATE for the upsert. No DELETE (no tool
-- removes settings) and no TRUNCATE (RLS does not cover it).

create table if not exists public.company_settings (
  org_id text not null primary key check (btrim(org_id) <> ''),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  fiscal_year_start_month smallint not null
    check (fiscal_year_start_month between 1 and 12),
  sales_threshold numeric(14, 2) not null check (sales_threshold >= 0),
  updated_at timestamptz not null default now()
);

alter table public.company_settings enable row level security;
alter table public.company_settings force row level security;

drop policy if exists tenant_isolation on public.company_settings;
create policy tenant_isolation on public.company_settings
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

grant select, insert, update on table public.company_settings to stockroom_app;

-- Self-check: any failed expectation rolls the whole migration back.
do $$
declare
  enabled boolean;
  forced boolean;
  using_clause text;
  check_clause text;
begin
  select relrowsecurity, relforcerowsecurity into enabled, forced
  from pg_class where oid = 'public.company_settings'::regclass;

  if enabled is not true or forced is not true then
    raise exception 'company_settings self-check failed: RLS is not enabled and forced';
  end if;

  select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
  into using_clause, check_clause
  from pg_policy
  where polrelid = 'public.company_settings'::regclass
    and polname = 'tenant_isolation';

  if using_clause is null or check_clause is null then
    raise exception 'company_settings self-check failed: the policy needs USING and WITH CHECK';
  end if;

  if using_clause not like '%app.tenant_id%' or check_clause not like '%app.tenant_id%' then
    raise exception 'company_settings self-check failed: the policy does not use app.tenant_id';
  end if;

  if has_table_privilege('stockroom_app', 'public.company_settings', 'TRUNCATE') then
    raise exception 'company_settings self-check failed: the connector can TRUNCATE';
  end if;

  if not has_table_privilege('stockroom_app', 'public.company_settings', 'SELECT')
     or not has_table_privilege('stockroom_app', 'public.company_settings', 'INSERT')
     or not has_table_privilege('stockroom_app', 'public.company_settings', 'UPDATE') then
    raise exception 'company_settings self-check failed: the connector lacks SELECT/INSERT/UPDATE';
  end if;
end
$$;
