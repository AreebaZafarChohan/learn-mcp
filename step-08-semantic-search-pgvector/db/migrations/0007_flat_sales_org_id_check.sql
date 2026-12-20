-- NON-EMPTY TENANT IDS on every row-level-security protected table.
--
-- 0001 created staging.flat_sales with only `org_id text NOT NULL`, while the
-- other six protected tables check `btrim(org_id) <> ''`. That matters for
-- row-level security: a transaction-local setting leaves app.tenant_id as an
-- empty string when the transaction ends, so an `org_id = ''` row would match a
-- request that has no company. The six tables' checks already make that
-- impossible there; this migration adds the same check to staging.flat_sales.
--
-- It is a new migration, not an edit of 0001, because 0001 may already be
-- applied on a branch. Adding the constraint scans the table. If an existing
-- row has an empty or whitespace-only org_id, the migration fails and the
-- runner rolls the whole transaction back: the schema and the history stay as
-- they were, and no row is deleted, rewritten or guessed at.

-- Give the operator a clear reason instead of a bare constraint violation.
-- Only the count is printed: org_id values are company identifiers and are not
-- copied into logs.
DO $$
DECLARE
  bad_rows integer;
BEGIN
  SELECT count(*)::int INTO bad_rows
  FROM staging.flat_sales
  WHERE org_id IS NULL OR btrim(org_id) = '';

  IF bad_rows > 0 THEN
    RAISE EXCEPTION
      'Cannot add the non-empty org_id check to staging.flat_sales: % row(s) have an empty or whitespace-only org_id. Fix or remove those rows first; nothing was changed.',
      bad_rows;
  END IF;
END
$$;

ALTER TABLE staging.flat_sales
  ADD CONSTRAINT flat_sales_org_id_not_blank CHECK (btrim(org_id) <> '');

-- Self-check: each of the seven protected tables must carry a check that
-- rejects an empty or whitespace-only org_id. A missing one raises an
-- exception, which rolls this whole migration back.
DO $$
DECLARE
  expected record;
  has_check boolean;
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
    SELECT EXISTS (
      SELECT 1
      FROM pg_constraint con
      WHERE con.conrelid =
              format('%I.%I', expected.schema_name, expected.table_name)::regclass
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) LIKE '%btrim(org_id)%'
    ) INTO has_check;

    IF NOT has_check THEN
      RAISE EXCEPTION
        'org_id self-check failed: %.% has no non-empty org_id check',
        expected.schema_name, expected.table_name;
    END IF;
  END LOOP;
END
$$;
