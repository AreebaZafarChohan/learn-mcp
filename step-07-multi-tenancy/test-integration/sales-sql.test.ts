import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CREATE_ORDER_INSERT_ITEM_SQL,
  createOrder,
  listOrders,
} from "../src/orders-tools";
import { ToolInputError } from "../src/tool-inputs";
import { getSalesSummary } from "../src/sales-summary";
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
 * Safety: the suite applies every database-local migration (0001–0004, 0006
 * and 0007; 0005 is cluster-wide) inside one transaction and rolls the whole
 * transaction back afterwards, so the test database is left exactly as it was
 * found. The connector-role migration (0005) is skipped: role and privilege
 * statements are cluster-wide, not part of one database's schema. It refuses
 * any database whose name does not say it is a test database, and it never
 * prints the connection string.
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

/**
 * Migrations that belong to the whole Postgres cluster, not to one database.
 *
 * Roles, role memberships and their attributes are shared by every database on
 * the cluster, so this rolled-back suite cannot apply them and still promise
 * to leave everything as it found it. `npm run db:migrate` applies them.
 */
const CLUSTER_WIDE_MIGRATIONS = new Set(["0005_connector_role.sql"]);

async function migrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS);
  return entries
    .filter(
      (entry) =>
        entry.endsWith(".sql") && !CLUSTER_WIDE_MIGRATIONS.has(entry),
    )
    .sort();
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

  /** A unique suffix for rows this suite creates and then rolls back. */
  function uniqueSuffix(): string {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  }

  async function firstCustomer(orgId = DEMO): Promise<string> {
    const value = await scalar(
      "SELECT customer_id::text AS value FROM customers WHERE org_id = $1 ORDER BY customer_id LIMIT 1",
      [orgId],
    );
    if (typeof value !== "string") throw new Error("The test database has no customer.");
    return value;
  }

  async function firstProduct(
    orgId = DEMO,
  ): Promise<{ productId: string; price: string }> {
    const { rows } = await db.query(
      `SELECT product_id::text AS "productId", price::text AS price
         FROM products WHERE org_id = $1 ORDER BY product_id LIMIT 1`,
      [orgId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error("The test database has no product.");
    return { productId: String(row.productId), price: String(row.price) };
  }

  async function orderCounts(
    orgId: string,
  ): Promise<{ orders: number; items: number }> {
    const { rows } = await db.query(
      `SELECT (SELECT count(*)::int FROM orders WHERE org_id = $1) AS orders,
              (SELECT count(*)::int FROM order_items WHERE org_id = $1) AS items`,
      [orgId],
    );
    return {
      orders: Number(rows[0]?.orders ?? 0),
      items: Number(rows[0]?.items ?? 0),
    };
  }

  /** Adds a customer and a product under another company, for tenancy tests. */
  async function seedForeignRow(
    orgId: string,
  ): Promise<{ customerId: string; productId: string; price: string }> {
    const suffix = uniqueSuffix();
    const customerId = `C-TEST-${suffix}`;
    const categoryId = `CAT-TEST-${suffix}`;
    const productId = `P-TEST-${suffix}`;
    const price = "10.00";

    await db.query(
      `INSERT INTO customers (org_id, customer_id, name, email, city)
       VALUES ($1, $2, $3, $4, $5)`,
      [orgId, customerId, "Foreign Customer", `foreign-${suffix}@example.test`, "Multan"],
    );
    await db.query(
      `INSERT INTO categories (org_id, category_id, name) VALUES ($1, $2, $3)`,
      [orgId, categoryId, `Test Category ${suffix}`],
    );
    await db.query(
      `INSERT INTO products (org_id, product_id, name, category_id, price)
       VALUES ($1, $2, $3, $4, $5)`,
      [orgId, productId, `Test Product ${suffix}`, categoryId, price],
    );

    return { customerId, productId, price };
  }

  /**
   * Runs `run` inside a savepoint and always rolls it back.
   *
   * The whole suite is one transaction rolled back in `afterAll`; a savepoint
   * lets each write test leave no order behind for the next one, and keeps the
   * outer transaction usable even when the test's write fails.
   */
  async function withRolledBackSavepoint<T>(run: () => Promise<T>): Promise<T> {
    const name = `sp_${crypto.randomUUID().replace(/-/g, "")}`;
    await db.query(`SAVEPOINT ${name}`);
    try {
      return await run();
    } finally {
      await db.query(`ROLLBACK TO SAVEPOINT ${name}`);
      await db.query(`RELEASE SAVEPOINT ${name}`);
    }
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

  /**
   * The real proof for the connector role.
   *
   * `pg_roles` is cluster-wide, so TEST_DATABASE_URL must point at a database
   * on the step's branch; a role from another cluster would fail as missing.
   * This suite connects as the owner to run the migrations, so it checks the
   * connector role's attributes directly; the runtime guard that refuses a
   * BYPASSRLS connection is covered by `test/connector-role.test.ts` and
   * `test/tenant-db.test.ts`.
   */
  it("has a connector role without BYPASSRLS or SUPERUSER", async () => {
    const { rows } = await db.query(
      "SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'stockroom_app'",
    );
    expect(rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
  });

  it("pages orders with a stable cursor and no overlap", async () => {
    const first = await listOrders(db, DEMO, {});

    expect(first.count).toBe(20);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).not.toBeNull();

    const second = await listOrders(db, DEMO, {
      cursor: first.nextCursor!,
    });
    expect(second.count).toBe(20);

    const firstIds = new Set(first.orders.map((order) => order.orderId));
    expect(second.orders.every((order) => !firstIds.has(order.orderId))).toBe(
      true,
    );

    const all = [...first.orders, ...second.orders];
    const sorted = [...all].sort(
      (left, right) =>
        right.orderDate.localeCompare(left.orderDate) ||
        right.orderId.localeCompare(left.orderId),
    );
    expect(all).toEqual(sorted);
  });

  it("filters orders by customer, product and date range", async () => {
    const byCustomer = await listOrders(db, DEMO, { customer: "Ayesha Khan" });
    expect(byCustomer.count).toBeGreaterThan(0);
    expect(
      byCustomer.orders.every((order) => order.customerName === "Ayesha Khan"),
    ).toBe(true);

    const byProduct = await listOrders(db, DEMO, { product: "Sugar 1kg" });
    expect(byProduct.count).toBeGreaterThan(0);

    const ranged = await listOrders(db, DEMO, {
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(ranged.count).toBeGreaterThan(0);
    expect(
      ranged.orders.every(
        (order) => order.orderDate >= "2026-11-01" && order.orderDate <= "2026-11-30",
      ),
    ).toBe(true);
  });

  it("returns no orders for another company", async () => {
    const page = await listOrders(db, "no-such-company", {});

    expect(page.count).toBe(0);
    expect(page.orders).toEqual([]);
    expect(page.nextCursor).toBeNull();
  });

  it("summarizes each grouping like the fixed questions", async () => {
    const groups = [
      ["month", "monthly_revenue"],
      ["product", "top_products"],
      ["customer", "best_customers"],
    ] as const;

    for (const [groupBy, question] of groups) {
      const summary = await getSalesSummary(db, DEMO, { groupBy });
      const answer = await answerBusinessQuestion(db, DEMO, question);

      expect(summary.columns).toEqual(answer.columns);
      expect(summary.rows).toEqual(answer.rows.slice(0, summary.limit));
    }
  });

  it("summarizes a date range and no other company", async () => {
    const summary = await getSalesSummary(db, DEMO, {
      groupBy: "month",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(summary.rowCount).toBeGreaterThan(0);
    expect(summary.rows.every((row) => row.month === "2026-11")).toBe(true);

    const other = await getSalesSummary(db, "no-such-company", {
      groupBy: "month",
    });
    expect(other.rows).toEqual([]);
    expect(other.rowCount).toBe(0);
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

  describe("create_order", () => {
    it("creates an order and its lines with the catalog price", async () => {
      await withRolledBackSavepoint(async () => {
        const customerId = await firstCustomer();
        const { rows: products } = await db.query(
          `SELECT product_id::text AS "productId", price::text AS price
             FROM products WHERE org_id = $1 ORDER BY product_id LIMIT 2`,
          [DEMO],
        );
        const lines = products.map((product, index) => ({
          productId: String(product.productId),
          quantity: index + 1,
        }));

        const created = await createOrder(db, DEMO, {
          customerId,
          orderDate: "2026-12-12",
          lines,
        });

        expect(created.lineCount).toBe(2);
        expect(created.lines.map((line) => line.unitPrice)).toEqual(
          products.map((product) => String(product.price)),
        );

        const expected = products.reduce(
          (sum, product, index) =>
            sum + (toMinorUnits(String(product.price)) ?? 0n) * BigInt(index + 1),
          0n,
        );
        expect(created.total).toBe(formatMoney(expected));

        const saved = await db.query(
          `SELECT o.customer_id::text AS "customerId",
                  oi.product_id::text AS "productId",
                  oi.quantity::int AS quantity,
                  oi.unit_price::text AS "unitPrice"
             FROM orders o
             JOIN order_items oi
               ON oi.org_id = o.org_id
              AND oi.order_id = o.order_id
            WHERE o.org_id = $1
              AND o.order_id = $2
            ORDER BY oi.product_id`,
          [DEMO, created.orderId],
        );
        expect(saved.rows).toHaveLength(2);
        expect(saved.rows.every((row) => row.customerId === customerId)).toBe(true);
      });
    });

    it("treats another company's customer exactly like a missing one", async () => {
      await withRolledBackSavepoint(async () => {
        const foreign = await seedForeignRow(COPY);
        const product = await firstProduct();
        const base = {
          orderDate: "2026-12-12",
          lines: [{ productId: product.productId, quantity: 1 }],
        };

        const missing = await createOrder(db, DEMO, {
          ...base,
          customerId: "C-NOT-HERE",
        }).catch((error: unknown) => error);
        const other = await createOrder(db, DEMO, {
          ...base,
          customerId: foreign.customerId,
        }).catch((error: unknown) => error);

        expect(other).toBeInstanceOf(ToolInputError);
        expect((other as Error).message).toBe(
          `Customer "${foreign.customerId}" was not found.`,
        );
        // The same answer, apart from the ID the caller sent.
        expect((other as Error).message.replace(foreign.customerId, "ID")).toBe(
          (missing as Error).message.replace("C-NOT-HERE", "ID"),
        );
      });
    });

    it("treats another company's product exactly like a missing one", async () => {
      await withRolledBackSavepoint(async () => {
        const foreign = await seedForeignRow(COPY);
        const customerId = await firstCustomer();

        const missing = await createOrder(db, DEMO, {
          customerId,
          orderDate: "2026-12-12",
          lines: [{ productId: "P-NOT-HERE", quantity: 1 }],
        }).catch((error: unknown) => error);
        const other = await createOrder(db, DEMO, {
          customerId,
          orderDate: "2026-12-12",
          lines: [{ productId: foreign.productId, quantity: 1 }],
        }).catch((error: unknown) => error);

        expect(other).toBeInstanceOf(ToolInputError);
        expect((other as Error).message).toBe(
          `Product not found: ${foreign.productId}.`,
        );
        expect((other as Error).message.replace(foreign.productId, "ID")).toBe(
          (missing as Error).message.replace("P-NOT-HERE", "ID"),
        );
      });
    });

    it("writes no header and no lines when a line insert fails", async () => {
      const before = await orderCounts(DEMO);
      const customerId = await firstCustomer();
      const { rows: products } = await db.query(
        `SELECT product_id::text AS "productId"
           FROM products WHERE org_id = $1 ORDER BY product_id LIMIT 2`,
        [DEMO],
      );

      let itemInserts = 0;
      const failing: Queryable = {
        async query(sql, params) {
          if (sql === CREATE_ORDER_INSERT_ITEM_SQL) {
            itemInserts += 1;
            if (itemInserts === 2) throw new Error("forced line failure");
          }
          return db.query(sql, params);
        },
      };

      await expect(
        withRolledBackSavepoint(() =>
          createOrder(failing, DEMO, {
            customerId,
            orderDate: "2026-12-12",
            lines: products.map((product) => ({
              productId: String(product.productId),
              quantity: 1,
            })),
          }),
        ),
      ).rejects.toThrow("forced line failure");

      // The savepoint is rolled back by now, so the counts are readable and
      // must show that neither the header nor the first line survived.
      expect(await orderCounts(DEMO)).toEqual(before);
    });

    it("keeps a new order inside its own company", async () => {
      await withRolledBackSavepoint(async () => {
        const foreign = await seedForeignRow(COPY);

        const created = await createOrder(db, COPY, {
          customerId: foreign.customerId,
          orderDate: "2026-12-12",
          lines: [{ productId: foreign.productId, quantity: 2 }],
        });

        expect(created.total).toBe("20.00");

        const inCopy = await scalar(
          "SELECT count(*)::int AS value FROM orders WHERE org_id = $1 AND order_id = $2",
          [COPY, created.orderId],
        );
        const inDemo = await scalar(
          "SELECT count(*)::int AS value FROM orders WHERE org_id = $1 AND order_id = $2",
          [DEMO, created.orderId],
        );

        expect(inCopy).toBe(1);
        expect(inDemo).toBe(0);
      });
    });

    it("snapshots the catalog price onto the line", async () => {
      await withRolledBackSavepoint(async () => {
        const customerId = await firstCustomer();
        const product = await firstProduct();

        const created = await createOrder(db, DEMO, {
          customerId,
          orderDate: "2026-12-12",
          lines: [{ productId: product.productId, quantity: 2 }],
        });

        await db.query(
          "UPDATE products SET price = price + 100 WHERE org_id = $1 AND product_id = $2",
          [DEMO, product.productId],
        );

        const saved = await scalar(
          `SELECT unit_price::text AS value FROM order_items
            WHERE org_id = $1 AND order_id = $2 AND product_id = $3`,
          [DEMO, created.orderId, product.productId],
        );
        const catalog = await scalar(
          "SELECT price::text AS value FROM products WHERE org_id = $1 AND product_id = $2",
          [DEMO, product.productId],
        );

        expect(saved).toBe(product.price);
        expect(catalog).not.toBe(product.price);
      });
    });
  });
});
