/**
 * Copies the demo company's sample data into a learner's own company.
 *
 * Run it with `npm run db:seed -- <organization-id>` from this step's folder.
 * Find your organization id in the sign-in database first, for example:
 *
 *   npx cf d1 query <your-d1-database-id> \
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
 * TENANT CONTEXT: migration 0006 turns on row-level security. Every business
 * query below therefore sets the company for the transaction with
 * set_config('app.tenant_id', $1, true) first (the `true` makes it local to
 * the transaction). A statement never spans two companies: reading the demo
 * rows and copying them into the target are separate phases, each under its
 * own company, and the fingerprint comparison reads each company separately
 * and compares the rows in JavaScript. On Neon the owner role also has
 * BYPASSRLS, so this is defence in depth, but the script must still be correct
 * for an owner without it.
 *
 * The whole copy is one transaction and refuses to touch a company that is not
 * empty: an existing complete copy is reported and left alone, and anything
 * partial or different aborts before a single write. A failure rolls back.
 *
 * This is a local script, not a Worker route: there is no way to trigger it
 * over HTTP.
 */

import type { Client } from "pg";
import { readOwnerDatabaseUrl } from "../src/db-config.ts";
import { createDatabaseClient } from "../src/db.ts";
import { TENANT_SETTING_SQL } from "../src/sales-db.ts";
import { loadDevVars } from "./dev-vars.ts";

const DEMO_ORG_ID = "demo-company";

/**
 * Sets the company for the rest of this transaction.
 *
 * Every query against a business table must run after this call for the
 * company it reads or writes. It can be called again to switch company
 * inside the same transaction; the setting ends with the transaction.
 */
async function setTenant(client: Client, orgId: string): Promise<void> {
  await client.query(TENANT_SETTING_SQL, [orgId]);
}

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
 * The columns copied from the demo company, per table. They are fixed text,
 * never input; org_id is added by the insert.
 */
const COPY_COLUMNS: Record<TableName, string[]> = {
  "staging.flat_sales": [
    "order_id",
    "order_date",
    "customer_name",
    "customer_email",
    "customer_city",
    "product_name",
    "category",
    "quantity",
    "unit_price",
  ],
  "staging.flat_sales_1nf": [
    "order_id",
    "order_date",
    "customer_name",
    "customer_email",
    "customer_city",
    "product_name",
    "category",
    "quantity",
    "unit_price",
  ],
  categories: ["category_id", "name"],
  customers: ["customer_id", "name", "email", "city"],
  products: ["product_id", "name", "category_id", "price"],
  orders: ["order_id", "order_date", "customer_id"],
  order_items: ["order_id", "product_id", "quantity", "unit_price"],
};

/** A refusal that says what is wrong without writing anything. */
class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

/** Counts one table's rows for one company, under that company's context. */
async function countRows(
  client: Client,
  table: TableName,
  orgId: string,
): Promise<number> {
  await setTenant(client, orgId);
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
 * One company's rows in a table, as sorted strings.
 *
 * It sets the tenant first, so the query only ever runs for one company. The
 * two companies are read in separate calls and compared in JavaScript: one
 * statement can only see one company once row-level security is on.
 */
async function fingerprintRows(
  client: Client,
  table: TableName,
  orgId: string,
): Promise<string[]> {
  await setTenant(client, orgId);
  const result = await client.query<{ row: string }>(
    `SELECT concat_ws('|', ${FINGERPRINT_COLUMNS[table]}) AS row
     FROM ${table}
     WHERE org_id = $1
     ORDER BY 1`,
    [orgId],
  );
  return result.rows.map((row) => row.row);
}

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
  const target = await fingerprintRows(client, table, orgId);
  const demo = await fingerprintRows(client, table, DEMO_ORG_ID);

  return (
    target.length === demo.length &&
    target.every((row, index) => row === demo[index])
  );
}

/**
 * Copies one table from the demo company into the target, in two phases:
 * read the demo rows under the demo company, then insert them under the
 * target company. The table and columns come from fixed lists, never input.
 */
async function copyTable(
  client: Client,
  table: TableName,
  targetOrgId: string,
): Promise<void> {
  const columns = COPY_COLUMNS[table];

  await setTenant(client, DEMO_ORG_ID);
  const source = await client.query(
    `SELECT ${columns.join(", ")} FROM ${table} WHERE org_id = $1`,
    [DEMO_ORG_ID],
  );

  await setTenant(client, targetOrgId);
  const placeholders = columns.map((_, index) => `$${index + 2}`).join(", ");
  const insert =
    `INSERT INTO ${table} (org_id, ${columns.join(", ")}) ` +
    `VALUES ($1, ${placeholders})`;

  for (const row of source.rows as Record<string, unknown>[]) {
    await client.query(
      insert,
      [targetOrgId, ...columns.map((column) => row[column])],
    );
  }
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
        '  npx cf d1 query <your-d1-database-id> --sql "SELECT id, name FROM organization"',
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

  let databaseUrl: string;
  try {
    databaseUrl = readOwnerDatabaseUrl(process.env.DATABASE_URL);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`${reason} Nothing was changed.`);
    process.exitCode = 1;
    return;
  }

  const client = createDatabaseClient(databaseUrl);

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
      await copyTable(client, table, targetOrgId);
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
