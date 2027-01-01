-- SEARCH BY MEANING: passages, embeddings and product descriptions.
--
-- This is business data, so it lives in Neon beside the sales tables and uses
-- the same boundary as 0006: every table has ENABLE and FORCE row-level
-- security and one policy for every role, with both USING and WITH CHECK
-- against the transaction-local company (`app.tenant_id`).
--
-- The company is in every key: a document is (org_id, document_id), a passage
-- is (org_id, document_id, line), and the foreign key carries org_id too, so a
-- passage can never point at another company's document.
--
-- The runtime role gets only what the tools use: reads for search, and the
-- writes an admin's document replacement needs. No TRUNCATE (RLS does not
-- cover it), no DELETE on documents (a replacement updates the document and
-- replaces its passages).
--
-- pgvector is an extension of this same database. The Worker still reaches it
-- through the tenant router and Hyperdrive; nothing here adds a second store.
create extension if not exists vector;

create table if not exists public.policy_documents (
  org_id text not null check (btrim(org_id) <> ''),
  document_id text not null
    check (document_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  title text not null check (btrim(title) <> ''),
  updated_at timestamptz not null default now(),
  primary key (org_id, document_id)
);

create table if not exists public.policy_passages (
  org_id text not null,
  document_id text not null,
  line integer not null check (line > 0),
  content text not null check (btrim(content) <> ''),
  embedding vector(1024) not null,
  primary key (org_id, document_id, line),
  foreign key (org_id, document_id)
    references public.policy_documents (org_id, document_id)
    on delete cascade
);

-- Product descriptions are short text; their vectors come from the same model
-- as the passages, so the column has the same fixed size.
alter table public.products add column if not exists description text;
alter table public.products
  add column if not exists description_embedding vector(1024);

-- One plain sentence per sample product. Unknown products keep NULL, and the
-- product search simply skips them until someone writes a description.
--
-- products is under FORCE RLS. The migration owner on Neon (neondb_owner) has
-- BYPASSRLS through neon_superuser, which lets this backfill reach every
-- company's rows. That capability is not assumed: the self-check below reads
-- as the sample company and across the fleet, and fails (rolling everything
-- back) if the backfill did not actually cover the rows. If the owner cannot
-- bypass RLS, the migration refuses to record success rather than silently
-- leaving descriptions NULL.
update public.products
set description = case name
  when 'Basmati Rice 5kg' then 'A five kilogram bag of long grain basmati rice.'
  when 'Sugar 1kg' then 'One kilogram of white granulated sugar.'
  when 'Cooking Oil 1L' then 'One litre of cooking oil for frying and everyday meals.'
  when 'Green Tea 250g' then 'Two hundred fifty grams of loose green tea leaves.'
  when 'Laundry Detergent 1kg' then 'One kilogram of powder laundry detergent.'
  when 'Chili Powder 100g' then 'Ground red chili powder, one hundred grams.'
  when 'Turmeric Powder 100g' then 'Ground turmeric powder, one hundred grams.'
  when 'Dish Soap 500ml' then 'Half a litre of liquid dish soap.'
  when 'Mineral Water 6-pack' then 'Six bottles of mineral water.'
  when 'Biscuits Family Pack' then 'A family pack of sweet biscuits.'
  when 'Milk Powder 400g' then 'Four hundred grams of powdered milk.'
  when 'Hand Wash 250ml' then 'Two hundred fifty millilitres of hand wash.'
  else description
end
where description is null;

alter table public.policy_documents enable row level security;
alter table public.policy_documents force row level security;

alter table public.policy_passages enable row level security;
alter table public.policy_passages force row level security;

drop policy if exists tenant_isolation on public.policy_documents;
create policy tenant_isolation on public.policy_documents
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

drop policy if exists tenant_isolation on public.policy_passages;
create policy tenant_isolation on public.policy_passages
  for all to public
  using (org_id = current_setting('app.tenant_id', true))
  with check (org_id = current_setting('app.tenant_id', true));

grant select, insert, update on table public.policy_documents to stockroom_app;
grant select, insert, delete on table public.policy_passages to stockroom_app;

-- Tenant-first indexes for the explicit predicates and for a document's
-- passages. No vector index yet: at this size a sequential scan is exact and
-- fast, and HNSW is added only after EXPLAIN shows it is needed.
create index if not exists policy_documents_org_idx
  on public.policy_documents (org_id);
create index if not exists policy_passages_org_document_idx
  on public.policy_passages (org_id, document_id);

-- Self-check: any failed expectation rolls the whole migration back.
do $$
declare
  column_type text;
  enabled boolean;
  forced boolean;
  using_clause text;
  check_clause text;
  demo_total bigint;
  demo_described bigint;
  fleet_total bigint;
  fleet_described bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'vector') then
    raise exception 'retrieval self-check failed: the vector extension is missing';
  end if;

  if to_regclass('public.policy_documents') is null
     or to_regclass('public.policy_passages') is null then
    raise exception 'retrieval self-check failed: a policy table is missing';
  end if;

  select format_type(a.atttypid, a.atttypmod) into column_type
  from pg_attribute a
  where a.attrelid = 'public.policy_passages'::regclass
    and a.attname = 'embedding'
    and not a.attisdropped;

  if column_type is distinct from 'vector(1024)' then
    raise exception 'retrieval self-check failed: policy_passages.embedding is %', column_type;
  end if;

  select format_type(a.atttypid, a.atttypmod) into column_type
  from pg_attribute a
  where a.attrelid = 'public.products'::regclass
    and a.attname = 'description_embedding'
    and not a.attisdropped;

  if column_type is distinct from 'vector(1024)' then
    raise exception 'retrieval self-check failed: products.description_embedding is %', column_type;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products'
      and column_name = 'description'
  ) then
    raise exception 'retrieval self-check failed: products.description is missing';
  end if;

  -- Read as the sample company, so this check works even for an owner that
  -- cannot bypass RLS. A zero-row result is a failure, never a pass.
  perform set_config('app.tenant_id', 'demo-company', true);
  select count(*),
         count(*) filter (
           where description is not null and btrim(description) <> ''
         )
  into demo_total, demo_described
  from public.products
  where org_id = 'demo-company';
  perform set_config('app.tenant_id', '', true);

  if demo_total = 0 then
    raise exception 'retrieval self-check failed: no demo-company products exist';
  end if;
  if demo_described <> demo_total then
    raise exception
      'retrieval self-check failed: % of % demo-company products have a description; the backfill did not reach them',
      demo_described, demo_total;
  end if;

  -- The fleet read proves the owner could see every company during the
  -- backfill. Without BYPASSRLS it returns zero rows, and that is a failure.
  select count(*),
         count(*) filter (
           where description is not null and btrim(description) <> ''
         )
  into fleet_total, fleet_described
  from public.products;

  if fleet_total = 0 then
    raise exception
      'retrieval self-check failed: the migration owner cannot see product rows; it needs BYPASSRLS or a tenant-aware runner';
  end if;
  if fleet_described <> fleet_total then
    raise exception
      'retrieval self-check failed: % of % products have a description',
      fleet_described, fleet_total;
  end if;

  select relrowsecurity, relforcerowsecurity into enabled, forced
  from pg_class where oid = 'public.policy_documents'::regclass;
  if enabled is not true or forced is not true then
    raise exception 'retrieval self-check failed: policy_documents RLS is not enabled and forced';
  end if;

  select relrowsecurity, relforcerowsecurity into enabled, forced
  from pg_class where oid = 'public.policy_passages'::regclass;
  if enabled is not true or forced is not true then
    raise exception 'retrieval self-check failed: policy_passages RLS is not enabled and forced';
  end if;

  select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
  into using_clause, check_clause
  from pg_policy
  where polrelid = 'public.policy_documents'::regclass
    and polname = 'tenant_isolation';

  if using_clause is null or check_clause is null
     or using_clause not like '%app.tenant_id%'
     or check_clause not like '%app.tenant_id%' then
    raise exception 'retrieval self-check failed: policy_documents needs USING and WITH CHECK on app.tenant_id';
  end if;

  select pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)
  into using_clause, check_clause
  from pg_policy
  where polrelid = 'public.policy_passages'::regclass
    and polname = 'tenant_isolation';

  if using_clause is null or check_clause is null
     or using_clause not like '%app.tenant_id%'
     or check_clause not like '%app.tenant_id%' then
    raise exception 'retrieval self-check failed: policy_passages needs USING and WITH CHECK on app.tenant_id';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.policy_documents'::regclass and contype = 'p'
  ) then
    raise exception 'retrieval self-check failed: policy_documents has no primary key';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.policy_passages'::regclass and contype = 'p'
  ) then
    raise exception 'retrieval self-check failed: policy_passages has no primary key';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.policy_passages'::regclass
      and contype = 'f'
      and pg_get_constraintdef(oid) like 'FOREIGN KEY (org_id, document_id)%'
  ) then
    raise exception 'retrieval self-check failed: policy_passages has no tenant foreign key';
  end if;

  if has_table_privilege('stockroom_app', 'public.policy_documents', 'TRUNCATE')
     or has_table_privilege('stockroom_app', 'public.policy_passages', 'TRUNCATE') then
    raise exception 'retrieval self-check failed: the connector can TRUNCATE';
  end if;

  if not has_table_privilege('stockroom_app', 'public.policy_documents', 'SELECT')
     or not has_table_privilege('stockroom_app', 'public.policy_documents', 'INSERT')
     or not has_table_privilege('stockroom_app', 'public.policy_documents', 'UPDATE')
     or not has_table_privilege('stockroom_app', 'public.policy_passages', 'SELECT')
     or not has_table_privilege('stockroom_app', 'public.policy_passages', 'INSERT')
     or not has_table_privilege('stockroom_app', 'public.policy_passages', 'DELETE') then
    raise exception 'retrieval self-check failed: the connector lacks a required privilege';
  end if;

  if not exists (
    select 1 from pg_roles
    where rolname = 'stockroom_app' and not rolbypassrls and not rolsuper
  ) then
    raise exception 'retrieval self-check failed: stockroom_app must exist without BYPASSRLS or SUPERUSER';
  end if;
end
$$;
