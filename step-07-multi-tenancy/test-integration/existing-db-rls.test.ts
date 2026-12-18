import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  TENANT_SETTING_SQL,
  type Queryable,
  type SqlRow,
  type SqlValue,
} from "../src/sales-db";
import { listOrders } from "../src/orders-tools";

/**
 * Row-level security against the EXISTING Step 07 database, connected
 * DIRECTLY as `stockroom_app`.
 *
 * The other integration suites expect an empty database and apply the
 * migrations themselves. This one is the opposite: it assumes the schema is
 * already migrated and real business rows exist, so it never runs migrations
 * or DDL. It also never uses SET ROLE or changes grants: the connection must
 * already be the least-privilege application role. It inserts fixtures for two
 * test-only companies inside ONE outer transaction, sets the tenant before
 * each company's inserts, and rolls everything back in afterAll. A crash is
 * safe too: closing the connection rolls the open transaction back.
 *
 * It runs only with BOTH:
 *   TEST_DATABASE_URL        - the stockroom_app connection (never DATABASE_URL)
 *   STEP07_EXISTING_DB_TESTS=1 - an explicit acknowledgement
 *
 * Prerequisite: TEST_DATABASE_URL must authenticate as `stockroom_app`, whose
 * password is provisioned outside this repository.
 */

const TEST_URL = process.env.TEST_DATABASE_URL?.trim();
const EXPLICITLY_ENABLED = process.env.STEP07_EXISTING_DB_TESTS === "1";
const canRun =
  TEST_URL !== undefined && TEST_URL !== "" && EXPLICITLY_ENABLED;

const A = "integration-test-a";
const B = "integration-test-b";

// Neon PostgreSQL tables only. `tenants` is deliberately absent: it belongs
// to the Cloudflare D1 sign-in database, which this suite never connects to.
const REQUIRED_TABLES = [
  "public.customers",
  "public.categories",
  "public.products",
  "public.orders",
  "public.order_items",
  "public.company_settings",
] as const;

describe.skipIf(!canRun)("RLS against the existing Step 07 database", () => {
  let client: Client;
  let db: Queryable;

  async function one(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqlRow | undefined> {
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

  /** Runs with the tenant set for this savepoint only. */
  async function inTenant<T>(orgId: string, run: () => Promise<T>): Promise<T> {
    return inSavepoint(async () => {
      await db.query(TENANT_SETTING_SQL, [orgId]);
      return run();
    });
  }

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_URL });
    await client.connect();
    db = { query: (sql, params) => client.query<SqlRow>(sql, params) };

    // Identity only: never the URL or a credential.
    const identity = await one(
      "SELECT current_database() AS database, current_user AS role",
    );
    console.log(
      `existing-db RLS: database "${identity?.database}", connected as "${identity?.role}"`,
    );

    // No SET ROLE, no owner fallback: the connection itself must be the
    // restricted role.
    if (identity?.role !== "stockroom_app") {
      throw new Error(
        "This suite must connect directly as stockroom_app. It never uses " +
          "SET ROLE or the owner role. Point TEST_DATABASE_URL at the " +
          "stockroom_app connection.",
      );
    }

    // The role must be safe before any RLS result is trusted.
    const role = await one(
      "SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user",
    );
    expect(role).toEqual({ rolbypassrls: false, rolsuper: false });

    // The schema must already be migrated: no migrations run here.
    for (const table of REQUIRED_TABLES) {
      expect(
        await scalar("SELECT to_regclass($1)::text AS name", [table]),
        `${table} exists`,
      ).not.toBeNull();
    }

    // Least privilege means the connector may not read the migration table.
    // When it can, check the versions; otherwise the table presence above is
    // the proxy and this is said out loud.
    const canReadHistory = await scalar(
      "SELECT has_table_privilege(current_user, 'public.schema_migrations', 'SELECT') AS allowed",
    );
    if (canReadHistory === true) {
      const versions = (
        await db.query("SELECT version FROM schema_migrations ORDER BY version")
      ).rows.map((row) => Number(row.version));
      for (let version = 1; version <= 8; version += 1) {
        expect(versions, `migration ${version} applied`).toContain(version);
      }
    } else {
      console.log(
        "existing-db RLS: stockroom_app cannot read schema_migrations; " +
          "migration state is inferred from the required tables",
      );
    }

    // One outer transaction for every fixture; afterAll always rolls it back.
    await db.query("BEGIN");
    await db.query("SET LOCAL statement_timeout = '30s'");

    for (const [orgId, suffix, currency] of [
      [A, "A", "USD"],
      [B, "B", "EUR"],
    ] as const) {
      // The connector's WITH CHECK requires the tenant to match the row.
      await db.query(TENANT_SETTING_SQL, [orgId]);

      await db.query(
        "INSERT INTO public.categories (org_id, category_id, name) VALUES ($1, 'IT-CAT', 'Integration Category')",
        [orgId],
      );
      await db.query(
        "INSERT INTO public.customers (org_id, customer_id, name, email, city) VALUES ($1, $2, $3, $4, 'Lahore')",
        [
          orgId,
          `IT-C${suffix}`,
          `Integration Customer ${suffix}`,
          `${suffix.toLowerCase()}@example.test`,
        ],
      );
      await db.query(
        "INSERT INTO public.products (org_id, product_id, name, category_id, price) VALUES ($1, $2, 'Integration Product', 'IT-CAT', 10.00)",
        [orgId, `IT-P${suffix}`],
      );
      await db.query(
        "INSERT INTO public.orders (org_id, order_id, order_date, customer_id) VALUES ($1, $2, '2026-01-15', $3)",
        [orgId, `IT-O${suffix}`, `IT-C${suffix}`],
      );
      await db.query(
        "INSERT INTO public.company_settings (org_id, currency, fiscal_year_start_month, sales_threshold) VALUES ($1, $2, 1, 100.00)",
        [orgId, currency],
      );
    }
  }, 120_000);

  afterAll(async () => {
    await client?.query("ROLLBACK").catch(() => undefined);
    await client?.end().catch(() => undefined);
  });

  it("is connected as the restricted connector", async () => {
    const row = await one(
      "SELECT current_user AS role, " +
        "(SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass",
    );
    expect(row).toEqual({ role: "stockroom_app", bypass: false });
  });

  it("A reads only its own orders, customers, products and settings", async () => {
    await inTenant(A, async () => {
      expect(
        (await db.query("SELECT order_id FROM public.orders")).rows.map(
          (row) => row.order_id,
        ),
      ).toEqual(["IT-OA"]);
      expect(
        (await db.query("SELECT customer_id FROM public.customers")).rows.map(
          (row) => row.customer_id,
        ),
      ).toEqual(["IT-CA"]);
      expect(
        (await db.query("SELECT product_id FROM public.products")).rows.map(
          (row) => row.product_id,
        ),
      ).toEqual(["IT-PA"]);
      expect(
        (await db.query("SELECT currency FROM public.company_settings")).rows.map(
          (row) => row.currency,
        ),
      ).toEqual(["USD"]);
    });
  });

  it("A cannot read B's rows by their IDs", async () => {
    await inTenant(A, async () => {
      for (const [table, column, value] of [
        ["public.orders", "order_id", "IT-OB"],
        ["public.customers", "customer_id", "IT-CB"],
        ["public.products", "product_id", "IT-PB"],
        ["public.company_settings", "org_id", B],
      ] as const) {
        expect(
          await scalar(
            `SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`,
            [value],
          ),
          `${table} hides B's row`,
        ).toBe(0);
      }
    });
  });

  it("A's list_orders cannot find B's customer by email", async () => {
    await inTenant(A, async () => {
      const page = await listOrders(db, A, { customer: "b@example.test" });
      expect(page.count).toBe(0);
      expect(page.orders).toEqual([]);
    });

    // Control: the same email does find B's order in B's context, so A's
    // empty result is isolation, not a wrong fixture.
    await inTenant(B, async () => {
      const page = await listOrders(db, B, { customer: "b@example.test" });
      expect(page.count).toBe(1);
      expect(page.orders[0]?.orderId).toBe("IT-OB");
    });
  });

  it("a missing WHERE clause is still blocked by RLS", async () => {
    await inTenant(A, async () => {
      // Deliberately unfiltered: only A's rows may come back.
      const orgIds = (
        await db.query("SELECT DISTINCT org_id FROM public.orders")
      ).rows.map((row) => row.org_id);

      expect(orgIds).toEqual([A]);
    });
  });

  it("A cannot update B's settings", async () => {
    await inTenant(A, async () => {
      const result = await db.query(
        "UPDATE public.company_settings SET currency = 'GBP' " +
          "WHERE org_id = $1 RETURNING 1 AS hit",
        [B],
      );
      expect(result.rows).toHaveLength(0);
    });
  });

  it("keeps the tenant setting from leaking between sequential contexts", async () => {
    // The fixtures left a transaction-level baseline; a savepoint rollback
    // restores that value, and the setting still ends with the transaction.
    const baseline =
      (await scalar("SELECT current_setting('app.tenant_id', true) AS t")) ?? "";

    await inTenant(A, async () => {
      expect(
        await scalar("SELECT current_setting('app.tenant_id', true) AS t"),
      ).toBe(A);
    });

    expect(
      (await scalar("SELECT current_setting('app.tenant_id', true) AS t")) ?? "",
    ).toBe(baseline);
    expect(baseline).not.toBe(A);

    await inTenant(B, async () => {
      expect(
        await scalar("SELECT current_setting('app.tenant_id', true) AS t"),
      ).toBe(B);
      expect(
        (await db.query("SELECT order_id FROM public.orders")).rows.map(
          (row) => row.order_id,
        ),
      ).toEqual(["IT-OB"]);
    });

    expect(
      (await scalar("SELECT current_setting('app.tenant_id', true) AS t")) ?? "",
    ).toBe(baseline);
  });

  // Overlapping operations are not testable on this single connection: the
  // driver serializes them. The transaction-local setting is what prevents
  // leakage across pooled connections; that is covered by the sequential
  // context test above and the unit tests of runForTenant.
});
