/**
 * Copies the demo company's sample data into a learner's own company.
 *
 * Run it with `npm run db:seed -- <organization-id>` from this step's folder.
 * Find your organization id in the sign-in database first, for example:
 *
 *   npx wrangler d1 execute learn-mcp-step-05-auth --remote \
 *     --command "SELECT id, name FROM organization"
 *
 * The migrations load the sample data under the `demo-company` org id, which
 * no signed-in account can belong to. This script copies that company's rows
 * into the learner's real Better Auth organization id, so the signed-in account
 * sees data. It copies staging.flat_sales and staging.flat_sales_1nf too,
 * because step 6's compare_designs compares the flat table with the normalized
 * one inside one company, and the 1NF table is this step's working artifact.
 *
 * The connection string is read exactly as `db:migrate` reads it: from
 * DATABASE_URL, falling back to the git-ignored `.dev.vars`. It is never
 * printed.
 *
 * The whole copy is one transaction and refuses to touch a company that is not
 * empty: an existing complete copy is reported and left alone, and anything
 * partial or different aborts before a single write. A failure rolls back.
 *
 * This is a local script, not a Worker route: there is no way to trigger it
 * over HTTP.
 */

import type { Client } from "pg";
import { createDatabaseClient } from "../src/db.ts";
import { loadDevVars } from "./dev-vars.ts";

const DEMO_ORG_ID = "demo-company";

/** Tables in the order they must be copied, parents before children. */
const TABLE_NAMES = [
  "staging.flat_sales",
  "staging.flat_sales_1nf",
  "categories",
  "customers",
  "products",
  "orders",
  "order_items",
] as const;

type TableName = (typeof TABLE_NAMES)[number];

/** What a complete demo-company copy holds. */
const EXPECTED: Record<TableName, number> = {
  "staging.flat_sales": 73,
  "staging.flat_sales_1nf": 77,
  categories: 8,
  customers: 14,
  products: 12,
  orders: 50,
  order_items: 77,
};

/**
 * One INSERT per table. The table names come from the fixed list above, never
 * from input; the two company ids are parameters.
 */
const INSERT_SQL: Record<TableName, string> = {
  "staging.flat_sales": `
    INSERT INTO staging.flat_sales (
      org_id, order_id, order_date, customer_name, customer_email,
      customer_city, product_name, category, quantity, unit_price
    )
    SELECT
      $1, order_id, order_date, customer_name, customer_email,
      customer_city, product_name, category, quantity, unit_price
    FROM staging.flat_sales
    WHERE org_id = $2`,
  "staging.flat_sales_1nf": `
    INSERT INTO staging.flat_sales_1nf (
      org_id, order_id, order_date, customer_name, customer_email,
      customer_city, product_name, category, quantity, unit_price
    )
    SELECT
      $1, order_id, order_date, customer_name, customer_email,
      customer_city, product_name, category, quantity, unit_price
    FROM staging.flat_sales_1nf
    WHERE org_id = $2`,
  categories: `
    INSERT INTO categories (org_id, category_id, name)
    SELECT $1, category_id, name
    FROM categories
    WHERE org_id = $2`,
  customers: `
    INSERT INTO customers (org_id, customer_id, name, email, city)
    SELECT $1, customer_id, name, email, city
    FROM customers
    WHERE org_id = $2`,
  products: `
    INSERT INTO products (org_id, product_id, name, category_id, price)
    SELECT $1, product_id, name, category_id, price
    FROM products
    WHERE org_id = $2`,
  orders: `
    INSERT INTO orders (org_id, order_id, order_date, customer_id)
    SELECT $1, order_id, order_date, customer_id
    FROM orders
    WHERE org_id = $2`,
  order_items: `
    INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
    SELECT $1, order_id, product_id, quantity, unit_price
    FROM order_items
    WHERE org_id = $2`,
};

/** A refusal that says what is wrong without writing anything. */
class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

/** Counts one table's rows for one company. */
async function countRows(
  client: Client,
  table: TableName,
  orgId: string,
): Promise<number> {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${table} WHERE org_id = $1`,
    [orgId],
  );
  return result.rows[0]?.count ?? 0;
}

/** Reads every table's row count for one company. */
async function readCounts(
  client: Client,
  orgId: string,
): Promise<Record<TableName, number>> {
  const counts = {} as Record<TableName, number>;
  for (const table of TABLE_NAMES) {
    counts[table] = await countRows(client, table, orgId);
  }
  return counts;
}

/** Describes a count set in one line, for a log or an error message. */
function describeCounts(counts: Record<TableName, number>): string {
  return TABLE_NAMES.map((table) => `${table}=${counts[table]}`).join(", ");
}

/**
 * The columns that identify one row in each table, as fixed text (never
 * input). Dates and money are cast to text so both companies compare in the
 * same representation.
 */
const FINGERPRINT_COLUMNS: Record<TableName, string> = {
  "staging.flat_sales":
    "order_id, order_date::text, customer_name, customer_email, " +
    "customer_city, product_name, category, quantity, unit_price::text",
  "staging.flat_sales_1nf":
    "order_id, order_date::text, customer_name, customer_email, " +
    "customer_city, product_name, category, quantity, unit_price::text",
  categories: "category_id, name",
  customers: "customer_id, name, email, city",
  products: "product_id, name, category_id, price::text",
  orders: "order_id, order_date::text, customer_id",
  order_items: "order_id, product_id, quantity, unit_price::text",
};

/**
 * True when the target's rows in one table are exactly the demo company's
 * rows: nothing missing and nothing extra.
 *
 * Row counts can match by coincidence, and a company with its own data could
 * reach the same totals. Comparing the rows themselves is what makes the word
 * "complete" safe: only a real copy is reported as already seeded, so the
 * script never silently skips a company whose data merely looks similar.
 */
async function isSameAsDemo(
  client: Client,
  table: TableName,
  orgId: string,
): Promise<boolean> {
  const columns = FINGERPRINT_COLUMNS[table];
  const result = await client.query<{ difference: number }>(
    `SELECT count(*)::int AS difference
     FROM (
       (SELECT ${columns} FROM ${table} WHERE org_id = $1
        EXCEPT SELECT ${columns} FROM ${table} WHERE org_id = $2)
       UNION ALL
       (SELECT ${columns} FROM ${table} WHERE org_id = $2
        EXCEPT SELECT ${columns} FROM ${table} WHERE org_id = $1)
     ) AS differences`,
    [orgId, DEMO_ORG_ID],
  );
  return (result.rows[0]?.difference ?? 1) === 0;
}

type SeedState = "empty" | "complete" | "conflict";

/** Decides what the target holds, without writing anything. */
async function classifyTarget(
  client: Client,
  orgId: string,
  counts: Record<TableName, number>,
): Promise<SeedState> {
  if (TABLE_NAMES.every((table) => counts[table] === 0)) return "empty";

  const countsMatch = TABLE_NAMES.every(
    (table) => counts[table] === EXPECTED[table],
  );
  if (!countsMatch) return "conflict";

  for (const table of TABLE_NAMES) {
    if (!(await isSameAsDemo(client, table, orgId))) return "conflict";
  }
  return "complete";
}

async function main(): Promise<void> {
  await loadDevVars();

  const targetOrgId = process.argv[2]?.trim() ?? "";
  if (targetOrgId === "") {
    console.error(
      "Usage: npm run db:seed -- <organization-id>\n" +
        "Find your organization id with:\n" +
        '  npx wrangler d1 execute learn-mcp-step-05-auth --remote --command "SELECT id, name FROM organization"',
    );
    process.exitCode = 1;
    return;
  }

  if (targetOrgId === DEMO_ORG_ID) {
    console.error(
      `Refusing to seed "${DEMO_ORG_ID}": it is the demo company the ` +
        "migrations already load. Pass your own organization id instead. " +
        "Nothing was changed.",
    );
    process.exitCode = 1;
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    console.error(
      "DATABASE_URL is not set. Add your Neon connection string to " +
        "step-05-relational-databases/.dev.vars, or set it in the environment " +
        "for one run. Nothing was changed.",
    );
    process.exitCode = 1;
    return;
  }

  const client = createDatabaseClient({ DATABASE_URL: databaseUrl });

  try {
    await client.connect();

    // One transaction: the check and every copy either commit together or
    // roll back together.
    await client.query("BEGIN");

    const before = await readCounts(client, targetOrgId);
    const state = await classifyTarget(client, targetOrgId, before);

    if (state === "complete") {
      // Nothing to write; end the read-only transaction cleanly.
      await client.query("ROLLBACK");
      console.log(
        `Already seeded: "${targetOrgId}" already holds a complete copy of ` +
          `"${DEMO_ORG_ID}" (${describeCounts(before)}). Nothing was changed.`,
      );
      return;
    }

    if (state === "conflict") {
      throw new SeedError(
        `Refusing to seed "${targetOrgId}": it already has some data, but it ` +
          `is not a complete copy of "${DEMO_ORG_ID}". Nothing was written. ` +
          `Found: ${describeCounts(before)}. Expected either all zeros or ` +
          `exactly: ${describeCounts(EXPECTED)}.`,
      );
    }

    for (const table of TABLE_NAMES) {
      await client.query(INSERT_SQL[table], [targetOrgId, DEMO_ORG_ID]);
    }

    const after = await readCounts(client, targetOrgId);
    for (const table of TABLE_NAMES) {
      if (after[table] !== EXPECTED[table]) {
        throw new SeedError(
          `Seed check failed for ${table}: expected ${EXPECTED[table]} rows ` +
            `for "${targetOrgId}", found ${after[table]}.`,
        );
      }
    }

    // Counts can match while a row differs, so also compare the rows.
    for (const table of TABLE_NAMES) {
      if (!(await isSameAsDemo(client, table, targetOrgId))) {
        throw new SeedError(
          `Seed check failed for ${table}: the rows copied into ` +
            `"${targetOrgId}" do not match "${DEMO_ORG_ID}".`,
        );
      }
    }

    await client.query("COMMIT");
    console.log(
      `Seeded "${targetOrgId}" from "${DEMO_ORG_ID}": ${describeCounts(after)}.`,
    );
  } catch (error) {
    // Rolling back is safe even when no transaction is open; a failure here
    // must not hide the original error.
    await client.query("ROLLBACK").catch(() => {});
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Seed failed and was rolled back: ${reason}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

await main();
