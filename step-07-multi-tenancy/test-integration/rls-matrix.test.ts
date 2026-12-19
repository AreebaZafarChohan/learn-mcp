import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createOrder, CREATE_ORDER_CUSTOMER_SQL, CREATE_ORDER_NEXT_ID_SQL, CREATE_ORDER_PRODUCTS_SQL, CREATE_ORDER_READBACK_SQL, LIST_ORDERS_SQL, listOrders } from "../src/orders-tools";
import {
  TENANT_SETTING_SQL,
  type Queryable,
  type SqlRow,
  type SqlValue,
} from "../src/sales-db";
import {
  BUSINESS_QUESTION_IDS,
} from "../src/sales-questions";
import { answerBusinessQuestion, compareDesigns } from "../src/sales-tools";
import { getSalesSummary } from "../src/sales-summary";

/**
 * THE DATA MATRIX (book lesson 19.12): every business table, every operation,
 * from one company against another's rows, on real PostgreSQL.
 *
 * Setup runs as the database owner inside one outer transaction: migrations
 * 0001–0007 are applied, then two companies (A and B) get rows with the SAME
 * local IDs in every table. Each test then runs as `stockroom_app`, the real
 * connector role, through a membership change that exists only inside a
 * savepoint and is rolled back with it. Everything is rolled back in afterAll,
 * so the test database is left exactly as it was found.
 *
 * Why the role switch: on Neon the owner role has BYPASSRLS, and BYPASSRLS
 * skips row-level security even with FORCE. The owner can prove nothing about
 * policies; the NOBYPASSRLS connector is the role the Worker uses, so the
 * matrix must run as it.
 *
 * The suite also contains the three planted-bug experiments. Each plants a
 * bug inside a savepoint, shows the named check detects it, and rolls the
 * savepoint back so no bug survives.
 */

const TEST_URL = process.env.TEST_DATABASE_URL?.trim();
const hasDatabase = TEST_URL !== undefined && TEST_URL !== "";

const A = "org-matrix-a";
const B = "org-matrix-b";
const MIGRATIONS = join(process.cwd(), "db", "migrations");

/**
 * Refuses a target that is not obviously disposable. The database name must
 * contain "test" or "scratch": a false refusal is much cheaper than a false
 * acceptance. The same guard as the other integration suite.
 */
function assertSafeTarget(raw: string): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("TEST_DATABASE_URL must be a postgres:// or postgresql:// URL.");
  }

  const name = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (name === "") {
    throw new Error("TEST_DATABASE_URL must name a database.");
  }

  if (!/test|scratch/i.test(name)) {
    throw new Error(
      'Refusing to run: the database name must contain "test" or "scratch". ' +
        "Point TEST_DATABASE_URL at a disposable, test-owned database.",
    );
  }
}

/** Every migration, including the cluster-wide 0005, inside the test transaction. */
async function migrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS);
  return entries.filter((entry) => entry.endsWith(".sql")).sort();
}

type MatrixTable = {
  /** Schema-qualified name, a fixed constant, never input. */
  name: string;
  columns: string[];
  /** Values for one row, in `columns` order, with a suffix for a fresh key. */
  row: (suffix: string) => unknown[];
  /** Key of the seeded row, appended after org_id in parameters. */
  keySql: string;
  keyParams: unknown[];
  /** SET expression and its parameters (positions continue after the key). */
  updateSql: string;
  updateParams: unknown[];
  /** staging tables are read-only for the connector. */
  writable: boolean;
  /**
   * A second, valid row of the same company, for the positive INSERT and
   * DELETE tests. `prepareSql` runs first when the row needs a parent.
   */
  fresh?: {
    prepareSql?: string;
    values: unknown[];
    keyParams: unknown[];
  };
};

const FLAT_COLUMNS = [
  "order_id",
  "order_date",
  "customer_name",
  "customer_email",
  "customer_city",
  "product_name",
  "category",
  "quantity",
  "unit_price",
];

function flatRow(suffix: string): unknown[] {
  return [
    `SO-1${suffix}`,
    "2026-01-15",
    "Customer One",
    "customer.one@example.test",
    "Lahore",
    "Product One",
    "Category One",
    2,
    "10.00",
  ];
}

const MATRIX_TABLES: MatrixTable[] = [
  {
    name: "public.customers",
    columns: ["customer_id", "name", "email", "city"],
    row: (suffix) => [
      `C-1${suffix}`,
      "Customer One",
      "customer.one@example.test",
      "Lahore",
    ],
    keySql: "customer_id = $2",
    keyParams: ["C-1"],
    updateSql: "city = $3",
    updateParams: ["Multan"],
    writable: true,
    fresh: {
      values: ["C-1-new", "Customer New", "customer.new@example.test", "Lahore"],
      keyParams: ["C-1-new"],
    },
  },
  {
    name: "public.categories",
    columns: ["category_id", "name"],
    row: (suffix) => [`CAT-1${suffix}`, "Category One"],
    keySql: "category_id = $2",
    keyParams: ["CAT-1"],
    updateSql: "name = $3",
    updateParams: ["Category Renamed"],
    writable: true,
    fresh: {
      values: ["CAT-1-new", "Category New"],
      keyParams: ["CAT-1-new"],
    },
  },
  {
    name: "public.products",
    columns: ["product_id", "name", "category_id", "price"],
    row: (suffix) => [`P-1${suffix}`, "Product One", "CAT-1", "10.00"],
    keySql: "product_id = $2",
    keyParams: ["P-1"],
    updateSql: "price = $3",
    updateParams: ["11.00"],
    writable: true,
    fresh: {
      values: ["P-1-new", "Product New", "CAT-1", "10.00"],
      keyParams: ["P-1-new"],
    },
  },
  {
    name: "public.orders",
    columns: ["order_id", "order_date", "customer_id"],
    row: (suffix) => [`SO-1${suffix}`, "2026-01-15", "C-1"],
    keySql: "order_id = $2",
    keyParams: ["SO-1"],
    updateSql: "order_date = $3",
    updateParams: ["2026-02-01"],
    writable: true,
    fresh: {
      values: ["SO-1-new", "2026-01-15", "C-1"],
      keyParams: ["SO-1-new"],
    },
  },
  {
    name: "public.order_items",
    columns: ["order_id", "product_id", "quantity", "unit_price"],
    row: (suffix) => [`SO-1${suffix}`, "P-1", 2, "10.00"],
    keySql: "order_id = $2 AND product_id = $3",
    keyParams: ["SO-1", "P-1"],
    updateSql: "quantity = $4",
    updateParams: [3],
    writable: true,
    fresh: {
      // A line needs an order and a product; reuse A's order and add a product.
      prepareSql:
        "INSERT INTO public.products (org_id, product_id, name, category_id, price) " +
        "VALUES ($1, 'P-1-new', 'Product New', 'CAT-1', 10.00)",
      values: ["SO-1", "P-1-new", 2, "10.00"],
      keyParams: ["SO-1", "P-1-new"],
    },
  },
  {
    name: "staging.flat_sales",
    columns: FLAT_COLUMNS,
    row: flatRow,
    keySql: "order_id = $2",
    keyParams: ["SO-1"],
    updateSql: "quantity = $3",
    updateParams: [3],
    writable: false,
  },
  {
    name: "staging.flat_sales_1nf",
    columns: FLAT_COLUMNS,
    row: flatRow,
    keySql: "order_id = $2",
    keyParams: ["SO-1"],
    updateSql: "quantity = $3",
    updateParams: [3],
    writable: false,
  },
];

/** A fixed INSERT for one matrix table; names and columns are constants. */
function insertSql(table: MatrixTable): string {
  const columns = ["org_id", ...table.columns];
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  return `INSERT INTO ${table.name} (${columns.join(", ")}) VALUES (${placeholders})`;
}

function updateSql(table: MatrixTable): string {
  return (
    `UPDATE ${table.name} SET ${table.updateSql} ` +
    `WHERE org_id = $1 AND ${table.keySql} RETURNING 1 AS hit`
  );
}

function deleteSql(table: MatrixTable): string {
  return `DELETE FROM ${table.name} WHERE org_id = $1 AND ${table.keySql} RETURNING 1 AS hit`;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

describe.skipIf(!hasDatabase)("the RLS data matrix against real PostgreSQL", () => {
  let client: Client;
  let db: Queryable;

  async function one(sql: string, params: unknown[] = []): Promise<SqlRow | undefined> {
    const { rows } = await db.query(sql, params);
    return rows[0];
  }

  async function scalar(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqlValue | undefined> {
    const row = await one(sql, params);
    return row === undefined ? undefined : (Object.values(row)[0] ?? null);
  }

  /** Runs `run` in a savepoint and always rolls the savepoint back. */
  async function inSavepoint<T>(run: () => Promise<T>): Promise<T> {
    const name = `sp_${crypto.randomUUID().replace(/-/g, "")}`;
    await db.query(`SAVEPOINT ${name}`);
    try {
      return await run();
    } finally {
      await db.query(`ROLLBACK TO SAVEPOINT ${name}`);
      await db.query(`RELEASE SAVEPOINT ${name}`);
    }
  }

  type Attempt<T> =
    | { ok: true; value: T }
    | { ok: false; error: unknown };

  /**
   * Runs one statement that may legitimately fail. Its own savepoint keeps a
   * failure (which aborts the transaction) from poisoning the next check.
   */
  async function attempt<T>(run: () => Promise<T>): Promise<Attempt<T>> {
    return inSavepoint(async () => {
      try {
        return { ok: true, value: await run() };
      } catch (error) {
        return { ok: false, error };
      }
    });
  }

  /**
   * Runs as the real connector role.
   *
   * The SET option on the existing membership and the extra UPDATE/DELETE
   * grants exist only until the enclosing savepoint is rolled back; the
   * persistent role is never changed.
   */
  async function inConnector<T>(run: () => Promise<T>): Promise<T> {
    return inSavepoint(async () => {
      await db.query("GRANT stockroom_app TO CURRENT_USER WITH SET TRUE");
      await db.query(
        "GRANT UPDATE, DELETE ON TABLE public.customers, public.categories, " +
          "public.products, public.orders, public.order_items TO stockroom_app",
      );
      await db.query("SET LOCAL ROLE stockroom_app");
      return run();
    });
  }

  /** Runs with the tenant set transaction-locally, inside a rolled-back savepoint. */
  async function inTenant<T>(orgId: string, run: () => Promise<T>): Promise<T> {
    return inSavepoint(async () => {
      await db.query(TENANT_SETTING_SQL, [orgId]);
      return run();
    });
  }

  async function countVisible(table: MatrixTable): Promise<number> {
    return Number((await scalar(`SELECT count(*)::int AS n FROM ${table.name}`)) ?? 0);
  }

  async function countWhere(table: MatrixTable, orgId: string): Promise<number> {
    return Number(
      (await scalar(`SELECT count(*)::int AS n FROM ${table.name} WHERE org_id = $1`, [
        orgId,
      ])) ?? 0,
    );
  }

  beforeAll(async () => {
    assertSafeTarget(TEST_URL!);

    client = new Client({ connectionString: TEST_URL });
    await client.connect();
    db = { query: (sql, params) => client.query<SqlRow>(sql, params) };

    const { rows } = await db.query(
      "SELECT to_regclass('public.order_items') IS NOT NULL AS present",
    );
    if (rows[0]?.present === true) {
      throw new Error(
        "The test database already has the business tables. Point " +
          "TEST_DATABASE_URL at an empty, test-owned database: this suite " +
          "applies the migrations itself.",
      );
    }

    // One transaction for everything: migrations, seeds, the matrix and the
    // planted bugs. afterAll rolls it all back.
    await db.query("BEGIN");
    for (const file of await migrationFiles()) {
      await db.query(await readFile(join(MIGRATIONS, file), "utf8"));
    }

    // Two companies with the same local IDs. Seeding is test setup by the
    // owner; the matrix itself runs as the connector.
    for (const orgId of [A, B]) {
      for (const table of MATRIX_TABLES) {
        await db.query(insertSql(table), [orgId, ...table.row("")]);
      }
    }

    // B looks different while keeping the same IDs: a tool that leaked B's
    // row would be visible by its name or price, not just by its count.
    await db.query(
      "UPDATE public.customers SET name = 'Customer B' WHERE org_id = $1",
      [B],
    );
    await db.query(
      "UPDATE public.products SET name = 'Product B', price = 99.00 WHERE org_id = $1",
      [B],
    );

    // Rows that exist only for B, to test cross-tenant lookups.
    await db.query(
      `INSERT INTO public.customers (org_id, customer_id, name, email, city)
       VALUES ($1, 'C-B-ONLY', 'B Only Customer', 'b.only@example.test', 'Multan')`,
      [B],
    );
    await db.query(
      `INSERT INTO public.products (org_id, product_id, name, category_id, price)
       VALUES ($1, 'P-B-ONLY', 'B Only Product', 'CAT-1', 5.00)`,
      [B],
    );
  }, 180_000);

  afterAll(async () => {
    await client?.query("ROLLBACK").catch(() => undefined);
    await client?.end().catch(() => undefined);
  });

  describe("catalog evidence", () => {
    it("has RLS enabled and forced on all seven business tables", async () => {
      const { rows } = await db.query(`
        SELECT n.nspname AS schema, c.relname AS name,
               c.relrowsecurity AS rls, c.relforcerowsecurity AS forced
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE (n.nspname, c.relname) IN (
          ('public', 'customers'), ('public', 'categories'),
          ('public', 'products'), ('public', 'orders'),
          ('public', 'order_items'), ('staging', 'flat_sales'),
          ('staging', 'flat_sales_1nf'))
        ORDER BY 1, 2`);

      expect(rows).toHaveLength(7);
      for (const row of rows) {
        expect(row.rls, `${row.schema}.${row.name} RLS`).toBe(true);
        expect(row.forced, `${row.schema}.${row.name} FORCE`).toBe(true);
      }
    });

    it("has a tenant_isolation policy for all roles with both clauses", async () => {
      const { rows } = await db.query(`
        SELECT schemaname, tablename, roles::text AS roles, qual, with_check
        FROM pg_policies
        WHERE schemaname IN ('public', 'staging')
        ORDER BY 1, 2`);

      expect(
        rows.map((row) => `${row.schemaname}.${row.tablename}`).sort(),
      ).toEqual([
        "public.categories",
        "public.company_settings",
        "public.customers",
        "public.order_items",
        "public.orders",
        "public.products",
        "staging.flat_sales",
        "staging.flat_sales_1nf",
      ]);
      for (const row of rows) {
        expect(row.roles).toContain("public");
        expect(String(row.qual)).toContain("app.tenant_id");
        expect(String(row.with_check)).toContain("app.tenant_id");
        expect(String(row.qual)).not.toBe("true");
        expect(String(row.with_check)).not.toBe("true");
      }
    });

    it("keeps the connector role free of BYPASSRLS and SUPERUSER", async () => {
      const { rows } = await db.query(
        "SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'stockroom_app'",
      );
      expect(rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
    });

    it("gives neither the connector nor the owner TRUNCATE", async () => {
      const { rows } = await db.query(`
        SELECT c.relname AS name,
               has_table_privilege('stockroom_app', c.oid, 'TRUNCATE') AS connector,
               has_table_privilege(pg_get_userbyid(c.relowner), c.oid, 'TRUNCATE') AS owner
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE (n.nspname, c.relname) IN (
          ('public', 'customers'), ('public', 'categories'),
          ('public', 'products'), ('public', 'orders'),
          ('public', 'order_items'), ('staging', 'flat_sales'),
          ('staging', 'flat_sales_1nf'))
        ORDER BY 1`);

      expect(rows).toHaveLength(7);
      for (const row of rows) {
        expect(row.connector, `${row.name} connector TRUNCATE`).toBe(false);
        expect(row.owner, `${row.name} owner TRUNCATE`).toBe(false);
      }
    });

    it("exposes no unsafe function, view or materialized view to the connector", async () => {
      const { rows } = await db.query(`
        SELECT
          (SELECT count(*)::int
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname IN ('public', 'staging') AND p.prosecdef
              AND has_function_privilege('stockroom_app', p.oid, 'EXECUTE'))
            AS definer_functions,
          (SELECT count(*)::int
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname IN ('public', 'staging') AND c.relkind = 'v'
              AND has_table_privilege('stockroom_app', c.oid, 'SELECT'))
            AS views,
          (SELECT count(*)::int
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname IN ('public', 'staging') AND c.relkind = 'm'
              AND has_table_privilege('stockroom_app', c.oid, 'SELECT'))
            AS materialized_views`);

      expect(rows[0]).toEqual({
        definer_functions: 0,
        views: 0,
        materialized_views: 0,
      });
    });
  });

  describe("the connector role", () => {
    it("is assumed only inside a rolled-back savepoint", async () => {
      const before = await attempt(() => db.query("SET ROLE stockroom_app"));
      expect(before.ok).toBe(false);

      await inConnector(async () => {
        const { rows } = await db.query(`
          SELECT current_user AS role,
                 (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass`);
        expect(rows[0]).toEqual({ role: "stockroom_app", bypass: false });
      });

      const after = await attempt(() => db.query("SET ROLE stockroom_app"));
      expect(after.ok).toBe(false);

      const { rows } = await db.query(`
        SELECT admin_option, inherit_option, set_option
        FROM pg_auth_members
        WHERE member = CURRENT_USER::regrole AND roleid = 'stockroom_app'::regrole`);
      expect(rows[0]).toEqual({
        admin_option: true,
        inherit_option: false,
        set_option: false,
      });

      // The UPDATE/DELETE grant existed only in the savepoint too.
      const privilege = await scalar(
        "SELECT has_table_privilege('stockroom_app', 'public.orders', 'UPDATE') AS value",
      );
      expect(privilege).toBe(false);
    });
  });

  describe("the matrix", () => {
    for (const table of MATRIX_TABLES) {
      describe(table.name, () => {
        it("A reads its own row and never B's", async () => {
          await inConnector(() =>
            inTenant(A, async () => {
              expect(await countVisible(table)).toBe(1);
              expect(await countWhere(table, A)).toBe(1);
              expect(await countWhere(table, B)).toBe(0);
            }),
          );
        });

        it("A cannot insert a row for B", async () => {
          await inConnector(() =>
            inTenant(A, async () => {
              const result = await attempt(() =>
                db.query(insertSql(table), [B, ...table.row("-b")]),
              );
              expect(result.ok).toBe(false);
              expect(errorCode(result.ok ? undefined : result.error)).toBe("42501");
            }),
          );
        });

        it(
          table.writable
            ? "A can insert its own row"
            : "the connector cannot insert into a staging table",
          async () => {
            await inConnector(() =>
              inTenant(A, async () => {
                const fresh = table.fresh;

                if (fresh !== undefined) {
                  if (fresh.prepareSql !== undefined) {
                    await db.query(fresh.prepareSql, [A]);
                  }

                  const result = await attempt(() =>
                    db.query(insertSql(table), [A, ...fresh.values]),
                  );
                  expect(result.ok).toBe(true);
                  return;
                }

                // The staging tables are read-only for the connector.
                const result = await attempt(() =>
                  db.query(insertSql(table), [A, ...table.row("-new")]),
                );
                expect(result.ok).toBe(false);
                expect(errorCode(result.ok ? undefined : result.error)).toBe(
                  "42501",
                );
              }),
            );
          },
        );

        it(
          table.writable
            ? "A cannot update B's row but can update its own"
            : "the connector cannot update a staging table",
          async () => {
            await inConnector(() =>
              inTenant(A, async () => {
                const foreign = await attempt(() =>
                  db.query(updateSql(table), [
                    B,
                    ...table.keyParams,
                    ...table.updateParams,
                  ]),
                );

                if (!table.writable) {
                  expect(foreign.ok).toBe(false);
                  expect(errorCode(foreign.ok ? undefined : foreign.error)).toBe(
                    "42501",
                  );
                  return;
                }

                expect(foreign.ok).toBe(true);
                expect(foreign.ok ? foreign.value.rows : []).toHaveLength(0);

                const own = await db.query(updateSql(table), [
                  A,
                  ...table.keyParams,
                  ...table.updateParams,
                ]);
                expect(own.rows).toHaveLength(1);
              }),
            );
          },
        );

        it(
          table.writable
            ? "A cannot delete B's row but can delete its own"
            : "the connector cannot delete from a staging table",
          async () => {
            await inConnector(() =>
              inTenant(A, async () => {
                const foreign = await attempt(() =>
                  db.query(deleteSql(table), [B, ...table.keyParams]),
                );

                if (!table.writable) {
                  expect(foreign.ok).toBe(false);
                  expect(errorCode(foreign.ok ? undefined : foreign.error)).toBe(
                    "42501",
                  );
                  return;
                }

                expect(foreign.ok).toBe(true);
                expect(foreign.ok ? foreign.value.rows : []).toHaveLength(0);

                // A delete of a seeded row would hit its children first, so the
                // positive case uses a fresh leaf row.
                const fresh = table.fresh;
                if (fresh === undefined) return;

                if (fresh.prepareSql !== undefined) {
                  await db.query(fresh.prepareSql, [A]);
                }
                await db.query(insertSql(table), [A, ...fresh.values]);

                const own = await db.query(deleteSql(table), [
                  A,
                  ...fresh.keyParams,
                ]);
                expect(own.rows).toHaveLength(1);
              }),
            );
          },
        );
      });
    }

    it("without tenant context sees nothing and writes nothing", async () => {
      await inConnector(async () => {
        // Unset is NULL; after a transaction-local setting ends, PostgreSQL
        // leaves an empty string. Neither equals any org_id.
        const setting = await scalar(
          "SELECT current_setting('app.tenant_id', true) AS value",
        );
        expect(setting ?? "").toBe("");

        for (const table of MATRIX_TABLES) {
          expect(await countVisible(table), table.name).toBe(0);
        }

        const insert = await attempt(() =>
          db.query(insertSql(MATRIX_TABLES[3]!), [A, ...MATRIX_TABLES[3]!.row("-none")]),
        );
        expect(insert.ok).toBe(false);
        expect(errorCode(insert.ok ? undefined : insert.error)).toBe("42501");
      });
    });

    it("does not carry tenant context past the end of a transaction", async () => {
      const other = new Client({ connectionString: TEST_URL });
      await other.connect();

      try {
        const initial = await other.query(
          "SELECT current_setting('app.tenant_id', true) AS value",
        );
        expect(initial.rows[0]?.value).toBeNull();

        await other.query("BEGIN");
        await other.query(TENANT_SETTING_SQL, [A]);
        const inside = await other.query(
          "SELECT current_setting('app.tenant_id', true) AS value",
        );
        expect(inside.rows[0]?.value).toBe(A);
        await other.query("COMMIT");

        // Same connection, next transaction: the setting does not survive.
        // PostgreSQL resets it to an empty string, which matches no org_id.
        await other.query("BEGIN");
        const after = await other.query(
          "SELECT current_setting('app.tenant_id', true) AS value",
        );
        expect(after.rows[0]?.value ?? "").toBe("");
        await other.query("ROLLBACK");
      } finally {
        await other.end().catch(() => undefined);
      }
    });
  });

  describe("tenant ids", () => {
    it("every protected table carries a non-empty org_id check", async () => {
      const { rows } = await db.query(`
        SELECT n.nspname AS schema, c.relname AS name,
               EXISTS (
                 SELECT 1
                 FROM pg_constraint con
                 WHERE con.conrelid = c.oid
                   AND con.contype = 'c'
                   AND pg_get_constraintdef(con.oid) LIKE '%btrim(org_id)%'
               ) AS has_check
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE (n.nspname, c.relname) IN (
          ('public', 'customers'), ('public', 'categories'),
          ('public', 'products'), ('public', 'orders'),
          ('public', 'order_items'), ('staging', 'flat_sales'),
          ('staging', 'flat_sales_1nf'))
        ORDER BY 1, 2`);

      expect(rows).toHaveLength(7);
      for (const row of rows) {
        expect(row.has_check, `${row.schema}.${row.name}`).toBe(true);
      }
    });

    it("flat_sales rejects empty and whitespace-only org_id but accepts a real one", async () => {
      const flat = MATRIX_TABLES.find(
        (table) => table.name === "staging.flat_sales",
      )!;

      for (const [index, bad] of ["", "   "].entries()) {
        // The tenant setting is the same bad value, so the RLS predicate
        // would match too: only the table's org_id check can refuse the row.
        await inTenant(bad, async () => {
          const result = await attempt(() =>
            db.query(insertSql(flat), [bad, ...flat.row(`-bad-${index}`)]),
          );
          expect(result.ok).toBe(false);
          expect(errorCode(result.ok ? undefined : result.error)).toBe("23514");
        });
      }

      await inTenant(A, async () => {
        const result = await attempt(() =>
          db.query(insertSql(flat), [A, ...flat.row("-valid")]),
        );
        expect(result.ok).toBe(true);
      });
    });
  });

  describe("the business tools", () => {
    it("list_orders returns only A's orders", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const page = await listOrders(db, A, {});
          expect(page.count).toBe(1);
          expect(page.orders[0]?.orderId).toBe("SO-1");
          expect(page.orders[0]?.total).toBe("20.00");
        }),
      );
    });

    it("get_sales_summary totals only A's sales", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const summary = await getSalesSummary(db, A, { groupBy: "product" });
          expect(summary.rowCount).toBe(1);
          expect(summary.rows[0]?.product).toBe("Product One");
          expect(summary.rows[0]?.revenue).toBe("20.00");
        }),
      );
    });

    it("answer_business_question answers from A's rows", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          for (const question of BUSINESS_QUESTION_IDS) {
            const answer = await answerBusinessQuestion(db, A, question);
            const text = JSON.stringify(answer);
            expect(text, question).not.toContain("Product B");
            expect(text, question).not.toContain("Customer B");
            expect(text, question).not.toContain("99.00");
          }

          const answer = await answerBusinessQuestion(db, A, "monthly_revenue");
          expect(answer.rowCount).toBe(1);
          expect(answer.rows[0]?.revenue).toBe("20.00");
        }),
      );
    });

    it("compare_designs compares only A's flat and normalized rows", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const comparison = await compareDesigns(db, A, "monthly_revenue");
          expect(comparison.compared).toBe(true);
          expect(comparison.differences).toEqual([]);
        }),
      );
    });

    it("create_order uses A's customer and A's catalog price", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const created = await createOrder(db, A, {
            customerId: "C-1",
            orderDate: "2026-03-01",
            lines: [{ productId: "P-1", quantity: 2 }],
          });

          // B has the same IDs but a different name and price (99.00).
          expect(created.customerName).toBe("Customer One");
          expect(created.lines[0]?.productName).toBe("Product One");
          expect(created.lines[0]?.unitPrice).toBe("10.00");
          expect(created.total).toBe("20.00");
        }),
      );
    });

    it("create_order cannot use B's customer or product", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const customer = await attempt(() =>
            createOrder(db, A, {
              customerId: "C-B-ONLY",
              lines: [{ productId: "P-1", quantity: 1 }],
            }),
          );
          expect(customer.ok).toBe(false);

          const product = await attempt(() =>
            createOrder(db, A, {
              customerId: "C-1",
              lines: [{ productId: "P-B-ONLY", quantity: 1 }],
            }),
          );
          expect(product.ok).toBe(false);
        }),
      );
    });
  });

  describe("planted bugs", () => {
    it("bug 1: the matrix detects WITH CHECK (true)", async () => {
      // Plant the unsafe policy as the owner, then let the matrix run as the
      // connector. Everything is inside a savepoint that is rolled back.
      const detected = await inSavepoint(async () => {
        await db.query(`
          ALTER POLICY tenant_isolation ON public.orders
          USING (org_id = current_setting('app.tenant_id', true))
          WITH CHECK (true)`);

        return inConnector(() =>
          inTenant(A, async () => {
            const result = await attempt(() =>
              db.query(insertSql(MATRIX_TABLES[3]!), [
                B,
                ...MATRIX_TABLES[3]!.row("-bug"),
              ]),
            );
            return result.ok;
          }),
        );
      });

      // The matrix's "A cannot insert a row for B" expectation would fail.
      expect(detected).toBe(true);

      // After the rollback the real policy refuses it again.
      const afterFix = await inConnector(() =>
        inTenant(A, async () => {
          const result = await attempt(() =>
            db.query(insertSql(MATRIX_TABLES[3]!), [
              B,
              ...MATRIX_TABLES[3]!.row("-after"),
            ]),
          );
          return result.ok;
        }),
      );
      expect(afterFix).toBe(false);
    });

    it("bug 2: the matrix detects a query outside forTenant", async () => {
      await inConnector(async () => {
        // No tenant context: the tool is "outside forTenant". It fails closed,
        // returning nothing although A has an order, so the matrix's
        // "A reads its own row" expectation would fail.
        const withoutWrapper = await listOrders(db, A, {});
        expect(withoutWrapper.count).toBe(0);

        // The same query with the context forTenant establishes passes.
        const withWrapper = await inTenant(A, () => listOrders(db, A, {}));
        expect(withWrapper.count).toBe(1);
      });
    });

    it("bug 3: the matrix cannot detect a missing org_id filter", async () => {
      await inConnector(() =>
        inTenant(A, async () => {
          const correct = await listOrders(db, A, {});

          const mutantSql = LIST_ORDERS_SQL.replace(
            "WHERE o.org_id = $1",
            "WHERE $1::text IS NOT NULL",
          );
          expect(mutantSql).not.toBe(LIST_ORDERS_SQL);

          const mutant = await db.query(mutantSql, [
            A,
            null,
            null,
            null,
            null,
            null,
            null,
            21,
          ]);

          // Both return exactly A's one order: RLS hides B, so the matrix
          // cannot tell the mutant from the correct query. The static
          // query-level check in test/query-security.test.ts is what catches it.
          expect(correct.count).toBe(1);
          expect(mutant.rows).toHaveLength(1);
        }),
      );
    });
  });

  describe("wiring", () => {
    it("routes every business tool through runBusinessTool and forTenant", async () => {
      const source = await readFile(
        join(process.cwd(), "src", "server.ts"),
        "utf8",
      );

      for (const tool of [
        "answer_business_question",
        "compare_designs",
        "list_orders",
        "get_sales_summary",
        "create_order",
      ]) {
        expect(source).toContain(`runBusinessTool(tenant, "${tool}"`);
      }

      // No alternate business database path is left in the server.
      expect(source).not.toContain("withBusinessDatabase(");
      expect(source).not.toContain("withWritableBusinessDatabase(");
      expect(source).toContain("forTenant");
    });

    it("runs create_order in one transaction, without a nested one", async () => {
      // createOrder itself never issues BEGIN/COMMIT: the wrapper owns the
      // only transaction. This is the same fake-based proof as the unit test,
      // kept here as a wiring check.
      const statements: string[] = [];
      const fake: Queryable = {
        async query(sql) {
          statements.push(sql);
          if (sql === CREATE_ORDER_CUSTOMER_SQL) {
            return { rows: [{ customerId: "C-1", name: "Customer", email: "c@x", city: "Lahore" }] };
          }
          if (sql === CREATE_ORDER_PRODUCTS_SQL) {
            return { rows: [{ productId: "P-1", name: "Product", price: "10.00" }] };
          }
          if (sql === CREATE_ORDER_NEXT_ID_SQL) return { rows: [{ orderId: "SO-X" }] };
          if (sql === CREATE_ORDER_READBACK_SQL) {
            return { rows: [{ productId: "P-1", productName: "Product", quantity: 1, unitPrice: "10.00", lineTotal: "10.00", units: 1, total: "10.00" }] };
          }
          return { rows: [] };
        },
      };

      await createOrder(fake, A, {
        customerId: "C-1",
        orderDate: "2026-03-01",
        lines: [{ productId: "P-1", quantity: 1 }],
      });

      expect(statements).not.toContain("BEGIN");
      expect(statements).not.toContain("COMMIT");
      expect(statements).not.toContain("ROLLBACK");
    });
  });
});
