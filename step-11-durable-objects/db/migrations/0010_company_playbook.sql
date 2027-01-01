-- COMPANY PLAYBOOK: per-company skill settings, protected by row-level security.
--
-- Each company may store a playbook that the server renders into the
-- `company-playbook` skill (sales targets, product terms, sign-off steps).
-- The values are plain data written by an owner or admin through an
-- admin-only tool; they are never instructions to the model. The skill
-- renders them as quoted data under a clear heading.
--
-- The connector role gets only the privileges the playbook tool uses:
-- SELECT for reads, INSERT and UPDATE for the upsert. No DELETE and no
-- TRUNCATE (RLS does not cover TRUNCATE).

create table if not exists public.company_playbook (
  org_id text not null primary key check (btrim(org_id) <> ''),
  sales_targets text not null check (char_length(sales_targets) between 1 and 2000),
  product_terms text not null check (char_length(product_terms) between 1 and 2000),
  sign_off_steps text not null check (char_length(sign_off_steps) between 1 and 2000),
  updated_at timestamptz not null default now()
);

alter table public.company_playbook enable row level security;
alter table public.company_playbook force row level security;

drop policy if exists tenant_isolation on public.company_playbook;
create policy tenant_isolation on public.company_playbook
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

grant select, insert, update on table public.company_playbook to stockroom_app;

-- Self-check: any failed expectation rolls the whole migration back.
do $$
declare
  enabled boolean;
  forced boolean;
  using_clause text;
  check_clause text;
begin
  select relrowsecurity, relforcerowsecurity into enabled, forced
  from pg_class where oid = 'public.company_playbook'::regclass;

  if enabled is not true or forced is not true then
    raise exception 'company_playbook self-check failed: RLS is not enabled and forced';
  end if;

  select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
  into using_clause, check_clause
  from pg_policy
  where polrelid = 'public.company_playbook'::regclass
    and polname = 'tenant_isolation';

  if using_clause is null or check_clause is null then
    raise exception 'company_playbook self-check failed: the policy needs USING and WITH CHECK';
  end if;

  if using_clause not like '%app.tenant_id%' or check_clause not like '%app.tenant_id%' then
    raise exception 'company_playbook self-check failed: the policy does not use app.tenant_id';
  end if;

  if has_table_privilege('stockroom_app', 'public.company_playbook', 'TRUNCATE') then
    raise exception 'company_playbook self-check failed: the connector can TRUNCATE';
  end if;

  if not has_table_privilege('stockroom_app', 'public.company_playbook', 'SELECT')
     or not has_table_privilege('stockroom_app', 'public.company_playbook', 'INSERT')
     or not has_table_privilege('stockroom_app', 'public.company_playbook', 'UPDATE') then
    raise exception 'company_playbook self-check failed: the connector lacks SELECT/INSERT/UPDATE';
  end if;
end
$$;