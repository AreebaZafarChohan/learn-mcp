-- CONNECTOR ROLE: the least-privilege role the Worker connects as.
--
-- The owner role that runs migrations keeps full rights. This role may only
-- read and write business rows, so a bug in a tool cannot change the schema.
-- It is created here, not in the Neon console or API: a role made there joins
-- neon_superuser and inherits BYPASSRLS, which skips every row-level policy.
-- Roles are per branch, so this runs on each branch the server uses
-- (step-06 and step-06-dev).
--
-- On both branches the role already exists with LOGIN, NOBYPASSRLS, no
-- administrative attributes and no memberships. This migration verifies that
-- state instead of recreating the role, and it never sets or changes the
-- role's password: that credential lives in Hyperdrive and in the git-ignored
-- .dev.vars.
--
-- OWNER ASSUMPTIONS: the migration runs as the owner role from DATABASE_URL.
-- It assumes that role owns the seven tables and both schemas (it created them
-- in 0001-0004) and owns the database. It does not assume ownership of
-- stockroom_app: granting to a role needs object ownership, not role
-- ownership, which is why there is no ALTER ROLE here. If any assumption is
-- wrong, the statement fails and the migration rolls back; nothing is
-- silently skipped.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stockroom_app') THEN
    CREATE ROLE stockroom_app LOGIN NOBYPASSRLS;
  END IF;
END
$$;

-- Start from no privileges and grant back only what the tools use. This also
-- removes any TRUNCATE or CREATE right the role may have been given by hand.
-- Only this role's privileges change: other roles, PUBLIC and table ownership
-- are untouched. public.schema_migrations is included here and is deliberately
-- not granted back below.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM stockroom_app;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA staging FROM stockroom_app;
REVOKE ALL PRIVILEGES ON SCHEMA public FROM stockroom_app;
REVOKE ALL PRIVILEGES ON SCHEMA staging FROM stockroom_app;

-- It may connect, but it may not create schemas in this database.
DO $$
BEGIN
  EXECUTE format(
    'REVOKE CREATE ON DATABASE %I FROM stockroom_app',
    current_database()
  );
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO stockroom_app',
    current_database()
  );
END
$$;

-- USAGE lets it resolve the tables; it does not let it create anything.
GRANT USAGE ON SCHEMA public TO stockroom_app;
GRANT USAGE ON SCHEMA staging TO stockroom_app;

-- Business rows: read them, and insert the orders and order lines the write
-- tool creates. No UPDATE or DELETE, because no Step 06 tool uses them; no
-- TRUNCATE, because row-level security does not apply to it.
GRANT SELECT, INSERT ON TABLE
  public.customers,
  public.categories,
  public.products,
  public.orders,
  public.order_items
  TO stockroom_app;

-- The flat spreadsheet copies are read by the answer and comparison tools,
-- and never written by the Worker.
GRANT SELECT ON TABLE
  staging.flat_sales,
  staging.flat_sales_1nf
  TO stockroom_app;

-- Self-check: any failed expectation rolls the whole migration back.
DO $$
DECLARE
  bypass boolean;
  is_super boolean;
  can_login boolean;
  in_superuser boolean;
BEGIN
  SELECT rolbypassrls, rolsuper, rolcanlogin
    INTO bypass, is_super, can_login
  FROM pg_roles WHERE rolname = 'stockroom_app';

  IF bypass IS NULL THEN
    RAISE EXCEPTION
      'connector role self-check failed: stockroom_app does not exist';
  END IF;

  IF bypass OR is_super THEN
    RAISE EXCEPTION
      'connector role self-check failed: BYPASSRLS=%, SUPERUSER=%',
      bypass, is_super;
  END IF;

  IF NOT can_login THEN
    RAISE EXCEPTION
      'connector role self-check failed: stockroom_app cannot log in';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_auth_members m
    JOIN pg_roles granted ON granted.oid = m.roleid
    JOIN pg_roles member  ON member.oid  = m.member
    WHERE granted.rolname = 'neon_superuser'
      AND member.rolname = 'stockroom_app'
  ) INTO in_superuser;

  IF in_superuser THEN
    RAISE EXCEPTION
      'connector role self-check failed: still a member of neon_superuser';
  END IF;

  IF has_schema_privilege('stockroom_app', 'public', 'CREATE')
     OR has_schema_privilege('stockroom_app', 'staging', 'CREATE')
     OR has_database_privilege(
          'stockroom_app', current_database(), 'CREATE') THEN
    RAISE EXCEPTION
      'connector role self-check failed: it can create a schema';
  END IF;

  IF has_table_privilege('stockroom_app', 'public.orders', 'TRUNCATE')
     OR has_table_privilege('stockroom_app', 'public.order_items', 'TRUNCATE')
     OR has_table_privilege('stockroom_app', 'public.customers', 'TRUNCATE')
     OR has_table_privilege('stockroom_app', 'public.products', 'TRUNCATE')
     OR has_table_privilege('stockroom_app', 'public.categories', 'TRUNCATE') THEN
    RAISE EXCEPTION
      'connector role self-check failed: it can TRUNCATE a business table';
  END IF;

  IF NOT has_table_privilege('stockroom_app', 'public.orders', 'SELECT')
     OR NOT has_table_privilege('stockroom_app', 'public.orders', 'INSERT') THEN
    RAISE EXCEPTION
      'connector role self-check failed: it cannot read and write orders';
  END IF;
END
$$;
