import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runReadOnly, type Queryable, type SqlRow } from "../src/sales-db";
import type { BusinessQuestion } from "../src/sales-questions";
import {
  answerBusinessQuestion,
  compareDesigns,
  formatMoney,
  toMinorUnits,
} from "../src/sales-tools";

/**
 * The fixed SQL, against a real PostgreSQL database.
 *
 * This file is the proof unit tests cannot give: that PostgreSQL accepts the
 * statements, that they return the planted figures, and that a second company's
 * rows are invisible to the first. It is deliberately separate from `npm test`:
 * `npm test` must pass with no database at all.
 *
 * How to run it:
 *
 *   1. Create a test-owned database — a local PostgreSQL database or a
 *      disposable Neon branch, never a database with real data.
 *   2. Set TEST_DATABASE_URL to its connection string, in the shell only, and
 *      run `npm run test:integration`.
 *
 * Safety: the suite applies migrations 0001–0004 inside one transaction and
 * rolls the whole transaction back afterwards, so the test database is left
 * exactly as it was found. It refuses any database whose name does not say it
 * is a test database, and it never prints the connection string.
 *
 * It is not run as part of the Prompt 6 implementation: no test-owned database
 * exists yet, and the learner's Neon branch was off limits.
 */

const TEST_URL = process.env.TEST_DATABASE_URL?.trim();
const hasDatabase = TEST_URL !== undefined && TEST_URL !== "";

const DEMO = "demo-company";
const COPY = "org-integration-copy";
const MIGRATIONS = join(process.cwd(), "db", "migrations");

/**
 * Refuses a target that is not obviously disposable.
 *
 * The rule is deliberately blunt: the database name must contain "test" or
 * "scratch". A mistake here could run migrations in a database someone cares
 * about, so a false refusal is much cheaper than a false acceptance.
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
      "Refusing to run: the database name must contain \"test\" or " +
        "\"scratch\". Point TEST_DATABASE_URL at a disposable, test-owned " +
        "database.",
    );
  }
}

async function migrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS);
  return entries.filter((entry) => entry.endsWith(".sql")).sort();
}

describe.skipIf(!hasDatabase)("the read-only tools against real PostgreSQL", () => {
  let client: Client;
  let db: Queryable;

  async function scalar(sql: string, params: string[]): Promise<unknown> {
    const { rows } = await db.query(sql, params);
    return rows[0] ? Object.values(rows[0])[0] : undefined;
  }

  async function answer(question: BusinessQuestion, orgId = DEMO) {
    return answerBusinessQuestion(db, orgId, question);
  }

  beforeAll(async () => {
    assertSafeTarget(TEST_URL!);

    client = new Client({ connectionString: TEST_URL });
    await client.connect();
    db = {
      query: (sql, params) => client.query<SqlRow>(sql, params),
    };

    const { rows } = await db.query(
      "SELECT to_regclass('public.order_items') IS NOT NULL AS present",
    );
    if (rows[0]?.present === true) {
      throw new Error(
        "The test database already has the step 05 tables. Point " +
          "TEST_DATABASE_URL at an empty, test-owned database: this suite " +
          "applies migrations 0001–0004 itself.",
      );
    }

    // One transaction for the migrations, the reads and the copy below, all
    // rolled back in afterAll. PostgreSQL DDL is transactional, so the target
    // database is never left with these tables.
    await db.query("BEGIN");
    for (const file of await migrationFiles()) {
      await db.query(await readFile(join(MIGRATIONS, file), "utf8"));
    }
  }, 120_000);

  afterAll(async () => {
    await client?.query("ROLLBACK").catch(() => undefined);
    await client?.end().catch(() => undefined);
  });

  it("applies the migrations to the planted row counts", async () => {
    const counts = await db.query(`
SELECT
  (SELECT count(*)::int FROM staging.flat_sales   WHERE org_id = $1) AS staged_rows,
  (SELECT count(*)::int FROM staging.flat_sales_1nf WHERE org_id = $1) AS one_nf_rows,
  (SELECT count(*)::int FROM customers   WHERE org_id = $1) AS customers,
  (SELECT count(*)::int FROM categories  WHERE org_id = $1) AS categories,
  (SELECT count(*)::int FROM products    WHERE org_id = $1) AS products,
  (SELECT count(*)::int FROM orders      WHERE org_id = $1) AS orders,
  (SELECT count(*)::int FROM order_items WHERE org_id = $1) AS order_items
`.trim(), [DEMO]);

    expect(counts.rows[0]).toEqual({
      staged_rows: 73,
      one_nf_rows: 77,
      customers: 14,
      categories: 8,
      products: 12,
      orders: 50,
      order_items: 77,
    });
  });

  it("sums monthly revenue to the normalized total", async () => {
    const result = await answer("monthly_revenue");

    expect(result.rowCount).toBeGreaterThan(0);
    const total = result.rows.reduce(
      (sum, row) => sum + (toMinorUnits(String(row.revenue)) ?? 0n),
      0n,
    );
    expect(formatMoney(total)).toBe("88118.00");

    const months = result.rows.map((row) => String(row.month));
    expect([...months].sort().reverse()).toEqual(months);
  });

  it("uses the sale-time price, not today's catalog price", async () => {
    const soldAt = await scalar(
      `SELECT oi.unit_price::text AS value
         FROM order_items oi
         JOIN products p
           ON p.org_id = oi.org_id
          AND p.product_id = oi.product_id
        WHERE oi.org_id = $1
          AND oi.order_id = 'SO-2026-0037'
          AND p.name = 'Sugar 1kg'`,
      [DEMO],
    );
    const catalog = await scalar(
      "SELECT price::text AS value FROM products WHERE org_id = $1 AND name = 'Sugar 1kg'",
      [DEMO],
    );

    expect(soldAt).toBe("145.00");
    expect(catalog).toBe("152.00");
  });

  it("shows the flat design's revenue overstatement as a real difference", async () => {
    const comparison = await compareDesigns(db, DEMO, "monthly_revenue");

    expect(comparison.compared).toBe(true);
    expect(comparison.flatAvailable).toBe(true);
    expect(comparison.differences.length).toBeGreaterThan(0);

    // The three combined cells overstate revenue by 8,430.00 - 2,810.00.
    const total = comparison.differences.reduce(
      (sum, difference) =>
        sum + (toMinorUnits(difference.difference ?? "0") ?? 0n),
      0n,
    );
    expect(formatMoney(total)).toBe("5620.00");

    for (const difference of comparison.differences) {
      expect(toMinorUnits(difference.difference ?? "0") ?? 0n).toBeGreaterThan(0n);
    }
    expect(comparison.anomalies.join(" ")).toContain("combined line total");
  });

  it("keeps a combined product cell visible on the flat side", async () => {
    const comparison = await compareDesigns(db, DEMO, "top_products");

    expect(comparison.flat?.rows.some((row) => String(row.product).includes(";"))).toBe(
      true,
    );
    expect(
      comparison.normalized?.rows.some((row) => String(row.product).includes(";")),
    ).toBe(false);
  });

  it("resolves the customer's city once while the flat copy keeps both", async () => {
    const result = await answer("customers_with_multiple_cities");

    expect(result.rowCount).toBe(1);
    expect(result.rows[0]).toMatchObject({
      email: "ayesha.khan@example.com",
      normalizedCity: "Lahore",
      flatCities: "Karachi, Lahore",
      flatCityCount: 2,
    });
  });

  it("agrees with the flat design on the control questions", async () => {
    for (const question of [
      "monthly_order_count",
      "repeat_customers",
    ] as const) {
      const comparison = await compareDesigns(db, DEMO, question);
      expect(comparison.compared).toBe(true);
      expect(comparison.differences).toEqual([]);
    }
  });

  it("answers an empty company honestly, with no fallback to the demo company", async () => {
    const result = await answer("monthly_revenue", "no-such-company");
    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);

    const comparison = await compareDesigns(db, "no-such-company", "monthly_revenue");
    expect(comparison.compared).toBe(false);
    expect(comparison.flat).toBeNull();
    expect(comparison.normalized).toBeNull();
  });

  it("marks the transaction read-only and refuses a write", async () => {
    const other = new Client({ connectionString: TEST_URL });
    await other.connect();

    try {
      const queryable: Queryable = {
        query: (sql, params) => other.query<SqlRow>(sql, params),
      };

      const marker = await runReadOnly(queryable, async (query) => {
        const { rows } = await query.query("SHOW transaction_read_only");
        return rows[0]?.transaction_read_only;
      });
      expect(marker).toBe("on");

      await expect(
        runReadOnly(queryable, async (query) => {
          await query.query("CREATE TEMP TABLE should_not_exist (id int)");
        }),
      ).rejects.toMatchObject({ code: "25006" });
    } finally {
      await other.end().catch(() => undefined);
    }
  });

  it("keeps a second company's rows invisible to the first", async () => {
    // Copy the demo company's rows into a second company inside the same
    // rolled-back transaction. Both companies then hold identical data.
    await db.query(
      `INSERT INTO customers (org_id, customer_id, name, email, city)
       SELECT $1, customer_id, name, email, city FROM customers WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO categories (org_id, category_id, name)
       SELECT $1, category_id, name FROM categories WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO products (org_id, product_id, name, category_id, price)
       SELECT $1, product_id, name, category_id, price FROM products WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO orders (org_id, order_id, order_date, customer_id)
       SELECT $1, order_id, order_date, customer_id FROM orders WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
       SELECT $1, order_id, product_id, quantity, unit_price FROM order_items WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO staging.flat_sales
         (org_id, order_id, order_date, customer_name, customer_email,
          customer_city, product_name, category, quantity, unit_price)
       SELECT $1, order_id, order_date, customer_name, customer_email,
              customer_city, product_name, category, quantity, unit_price
         FROM staging.flat_sales WHERE org_id = $2`,
      [COPY, DEMO],
    );
    await db.query(
      `INSERT INTO staging.flat_sales_1nf
         (org_id, order_id, order_date, customer_name, customer_email,
          customer_city, product_name, category, quantity, unit_price)
       SELECT $1, order_id, order_date, customer_name, customer_email,
              customer_city, product_name, category, quantity, unit_price
         FROM staging.flat_sales_1nf WHERE org_id = $2`,
      [COPY, DEMO],
    );

    const before = await answer("monthly_revenue");
    const copy = await answer("monthly_revenue", COPY);

    // The copy is a full copy, so the answers match exactly.
    expect(copy.rows).toEqual(before.rows);

    // Add an order that only the copy owns, with a distinctive month and
    // amount, then check the demo company's answer did not move.
    await db.query(
      `INSERT INTO orders (org_id, order_id, order_date, customer_id)
       SELECT $1, 'SO-2099-0001', DATE '2099-01-15',
              (SELECT customer_id FROM customers WHERE org_id = $1
                ORDER BY customer_id LIMIT 1)`,
      [COPY],
    );
    await db.query(
      `INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
       SELECT $1, 'SO-2099-0001', product_id, 1, 999999.99
         FROM products WHERE org_id = $1 ORDER BY product_id LIMIT 1`,
      [COPY],
    );

    const after = await answer("monthly_revenue");
    expect(after.rows).toEqual(before.rows);

    const copyAfter = await answer("monthly_revenue", COPY);
    expect(copyAfter.rows.some((row) => row.month === "2099-01")).toBe(true);
    expect(copyAfter.rows.some((row) => row.revenue === "999999.99")).toBe(true);
  });
});
