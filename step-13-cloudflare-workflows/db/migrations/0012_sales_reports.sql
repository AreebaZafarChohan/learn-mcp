-- SALES REPORTS: one durable year-end report per Workflow run.
--
-- A Workflow run creates the row, fills in the report, waits for a manager's
-- approval, then publishes it. The row is the record the status tool reads and
-- the publish step updates.
--
-- Status:
--   in_progress           the report is being built
--   waiting_for_approval  the report is ready and waits for an admin's approval
--   completed             the report was approved and published
--   refused               the run was stopped (no authority, timeout, or bad input)
--   failed                the run could not finish
--
-- `run_id` is the Workflow instance ID and is unique, so a retried step can
-- record or publish the same run without creating a second report.
--
-- RLS: copies 0006's tenant_isolation policy, with USING and WITH CHECK
-- against the transaction-local app.tenant_id. The connector role gets
-- SELECT, INSERT and UPDATE only: no DELETE and no TRUNCATE.

create table if not exists public.sales_reports (
  org_id text not null check (btrim(org_id) <> ''),
  report_id uuid not null default gen_random_uuid(),
  run_id text not null check (btrim(run_id) <> ''),
  created_by text not null check (btrim(created_by) <> ''),
  request_id text not null check (btrim(request_id) <> ''),
  year integer not null check (year between 2000 and 2100),
  status text not null default 'in_progress'
    check (status in (
      'in_progress',
      'waiting_for_approval',
      'completed',
      'refused',
      'failed'
    )),
  current_step text not null default 'starting'
    check (btrim(current_step) <> ''),
  report jsonb,
  stop_reason text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, report_id),
  constraint sales_reports_run_id_unique unique (run_id),
  constraint sales_reports_stop_reason_check
    check ((status in ('refused', 'failed')) = (stop_reason is not null)),
  constraint sales_reports_completed_check
    check ((status = 'completed') = (approved_by is not null and approved_at is not null)),
  constraint sales_reports_report_check
    check (
      status not in ('waiting_for_approval', 'completed')
      or report is not null
    )
);

alter table public.sales_reports enable row level security;
alter table public.sales_reports force row level security;

drop policy if exists tenant_isolation on public.sales_reports;
create policy tenant_isolation on public.sales_reports
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

grant select, insert, update on table public.sales_reports to stockroom_app;

-- Self-check: any failed expectation rolls the whole migration back.
do $$
declare
  enabled boolean;
  forced boolean;
  using_clause text;
  check_clause text;
begin
  select relrowsecurity, relforcerowsecurity into enabled, forced
  from pg_class
  where oid = 'public.sales_reports'::regclass;

  if enabled is not true or forced is not true then
    raise exception 'sales reports self-check failed: RLS is not enabled and forced';
  end if;

  select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
  into using_clause, check_clause
  from pg_policy
  where polrelid = 'public.sales_reports'::regclass
    and polname = 'tenant_isolation';

  if using_clause is null or check_clause is null then
    raise exception 'sales reports self-check failed: policy needs USING and WITH CHECK';
  end if;

  if using_clause not like '%app.tenant_id%' or check_clause not like '%app.tenant_id%' then
    raise exception 'sales reports self-check failed: policy does not use app.tenant_id';
  end if;

  if has_table_privilege('stockroom_app', 'public.sales_reports', 'TRUNCATE') then
    raise exception 'sales reports self-check failed: connector can TRUNCATE';
  end if;

  if not has_table_privilege('stockroom_app', 'public.sales_reports', 'SELECT')
     or not has_table_privilege('stockroom_app', 'public.sales_reports', 'INSERT')
     or not has_table_privilege('stockroom_app', 'public.sales_reports', 'UPDATE') then
    raise exception 'sales reports self-check failed: connector lacks SELECT/INSERT/UPDATE';
  end if;
end
$$;