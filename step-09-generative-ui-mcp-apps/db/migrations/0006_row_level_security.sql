-- ROW-LEVEL SECURITY: the database itself enforces the company boundary.
--
-- Every business table gets ENABLE and FORCE row-level security and one
-- policy for ALL commands, available to every role (TO PUBLIC). The policy
-- compares org_id with the company set for the current transaction:
--
--   USING       decides which existing rows a SELECT, UPDATE or DELETE sees.
--   WITH CHECK  decides which rows an INSERT or UPDATE may write.
--
-- Both clauses are the same predicate, so a query cannot read another
-- company's rows and cannot create or move a row into another company.
--
-- FAIL CLOSED: current_setting('app.tenant_id', true) returns NULL when no
-- company was set (the `true` means "missing is null, not an error"). No
-- org_id equals NULL, so a statement with no tenant context sees no rows and
-- writes nothing. The context is set by forTenant() in the Worker with
-- set_config('app.tenant_id', $1, true), and `true` makes it local to the
-- transaction so a pooled connection never carries it to the next request.
--
-- WHY FORCE: a table's owner skips its policies unless FORCE is set. FORCE
-- makes the policies apply to the owner too. On Neon the owner role also has
-- BYPASSRLS (through neon_superuser), and BYPASSRLS still skips policies even
-- with FORCE. That is why the Worker must connect as stockroom_app, the
-- least-privilege role created in 0005 with NOBYPASSRLS: the owner role is
-- for migrations only and is never given to the Worker.
--
-- TRUNCATE is not covered by row-level security, so this migration also
-- removes the TRUNCATE privilege from the connector role and from each
-- table's actual owner. The owner can grant it back to itself (it owns the
-- tables), so this is a guardrail against accidents, not a boundary against
-- a malicious owner; the real boundary is that the Worker never connects as
-- the owner.

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

-- The staging tables hold the same customers' data as the normalized tables,
-- so the same boundary applies even though the connector may only read them.
ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales FORCE ROW LEVEL SECURITY;

ALTER TABLE staging.flat_sales_1nf ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales_1nf FORCE ROW LEVEL SECURITY;

-- One policy per table, for every command and every role. A single FOR ALL
-- policy is enough: for INSERT only WITH CHECK applies, for SELECT and DELETE
-- only USING, and for UPDATE both.
CREATE POLICY tenant_isolation ON public.customers
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON public.categories
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON public.products
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON public.orders
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON public.order_items
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON staging.flat_sales
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

CREATE POLICY tenant_isolation ON staging.flat_sales_1nf
  FOR ALL TO PUBLIC
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- TRUNCATE ignores row-level security entirely, so it is removed by privilege
-- instead. PUBLIC has none by default; the connector role never had any.
REVOKE TRUNCATE ON TABLE
  public.customers,
  public.categories,
  public.products,
  public.orders,
  public.order_items,
  staging.flat_sales,
  staging.flat_sales_1nf
  FROM stockroom_app, PUBLIC;

-- The owner keeps ownership, so it could grant TRUNCATE back; removing the
-- privilege is still worth it because an accidental TRUNCATE then needs an
-- explicit grant first. The owner is read from the catalog, never hardcoded.
DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT n.nspname AS schema_name, c.relname AS table_name,
           pg_get_userbyid(c.relowner) AS owner_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE (n.nspname, c.relname) IN (
      ('public', 'customers'),
      ('public', 'categories'),
      ('public', 'products'),
      ('public', 'orders'),
      ('public', 'order_items'),
      ('staging', 'flat_sales'),
      ('staging', 'flat_sales_1nf')
    )
    AND c.relkind = 'r'
  LOOP
    EXECUTE format(
      'REVOKE TRUNCATE ON TABLE %I.%I FROM %I',
      target.schema_name, target.table_name, target.owner_name
    );
  END LOOP;
END
$$;

-- Self-check: any failed expectation rolls the whole migration back, so a
-- half-applied policy set can never be recorded as done.
DO $$
DECLARE
  expected record;
  policy_count integer;
  table_owner name;
BEGIN
  FOR expected IN
    SELECT *
    FROM (VALUES
      ('public', 'customers'),
      ('public', 'categories'),
      ('public', 'products'),
      ('public', 'orders'),
      ('public', 'order_items'),
      ('staging', 'flat_sales'),
      ('staging', 'flat_sales_1nf')
    ) AS t(schema_name, table_name)
  LOOP
    SELECT pg_get_userbyid(c.relowner)
      INTO table_owner
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = expected.schema_name
      AND c.relname = expected.table_name
      AND c.relkind = 'r';

    IF table_owner IS NULL THEN
      RAISE EXCEPTION
        'RLS self-check failed: table %.% does not exist',
        expected.schema_name, expected.table_name;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = expected.schema_name
        AND c.relname = expected.table_name
        AND c.relrowsecurity
        AND c.relforcerowsecurity
    ) THEN
      RAISE EXCEPTION
        'RLS self-check failed: %.% must have row-level security enabled and forced',
        expected.schema_name, expected.table_name;
    END IF;

    SELECT count(*)
      INTO policy_count
    FROM pg_policies
    WHERE schemaname = expected.schema_name
      AND tablename = expected.table_name
      AND policyname = 'tenant_isolation'
      AND cmd = 'ALL'
      AND 'public' = ANY (roles)
      AND position('app.tenant_id' IN coalesce(qual, '')) > 0
      AND position('app.tenant_id' IN coalesce(with_check, '')) > 0;

    IF policy_count <> 1 THEN
      RAISE EXCEPTION
        'RLS self-check failed: %.% needs one tenant_isolation policy for all roles with USING and WITH CHECK on app.tenant_id',
        expected.schema_name, expected.table_name;
    END IF;

    IF has_table_privilege(
         'stockroom_app',
         format('%I.%I', expected.schema_name, expected.table_name),
         'TRUNCATE') THEN
      RAISE EXCEPTION
        'RLS self-check failed: the connector role can TRUNCATE %.%',
        expected.schema_name, expected.table_name;
    END IF;

    IF has_table_privilege(
         table_owner,
         format('%I.%I', expected.schema_name, expected.table_name),
         'TRUNCATE') THEN
      RAISE EXCEPTION
        'RLS self-check failed: the owner of %.% can TRUNCATE',
        expected.schema_name, expected.table_name;
    END IF;
  END LOOP;

  -- The connector must never be able to skip the policies it is subject to.
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles
    WHERE rolname = 'stockroom_app' AND NOT rolbypassrls AND NOT rolsuper
  ) THEN
    RAISE EXCEPTION
      'RLS self-check failed: stockroom_app must exist, without BYPASSRLS or SUPERUSER';
  END IF;

  -- A SECURITY DEFINER function owned by a privileged role would run with
  -- that role's rights, so the connector must not be able to execute one.
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'staging')
      AND p.prosecdef
      AND has_function_privilege('stockroom_app', p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION
      'RLS self-check failed: the connector can execute a SECURITY DEFINER function';
  END IF;

  -- A view runs with its owner's rights unless it is security_invoker, which
  -- would let the connector read around the policies.
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'staging')
      AND c.relkind = 'v'
      AND has_table_privilege('stockroom_app', c.oid, 'SELECT')
      AND NOT ('security_invoker=true' = ANY (coalesce(c.reloptions, '{}')))
  ) THEN
    RAISE EXCEPTION
      'RLS self-check failed: the connector can read a view that is not security_invoker';
  END IF;

  -- Materialized views are not covered by row-level security either.
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'staging')
      AND c.relkind = 'm'
      AND has_table_privilege('stockroom_app', c.oid, 'SELECT')
  ) THEN
    RAISE EXCEPTION
      'RLS self-check failed: the connector can read a materialized view';
  END IF;
END
$$;
