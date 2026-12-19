import {
  Client as McpClient,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { env } from "cloudflare:workers";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ORG_ID_CLAIM, type Auth } from "../../src/auth";
import { handleMcpRequest } from "../../src/mcp-auth";
import type { Queryable, SqlRow } from "../../src/sales-db";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  createTestAuth,
  createUser,
  workerEnv,
} from "../support/harness";

/**
 * Cross-tier isolation: a shared-tier tenant and a dedicated (enterprise)
 * tenant, each routed to its own scratch PostgreSQL database.
 *
 * WHY COMMITTED FIXTURES: the Worker reaches the databases through separate
 * Hyperdrive connections, and PostgreSQL (READ COMMITTED) never shows another
 * connection uncommitted rows. Fixtures therefore have to be COMMITTED before
 * the Worker assertions run - unlike the other integration suites, which
 * assert inside one transaction and roll it back. Cleanup is therefore exact:
 * every row carries a `xt-fixture-` org ID, cleanup deletes only those exact
 * IDs, and a crash-recovery sweep at the start of the next run removes any
 * leftovers by the strict fixture pattern. No other tenant's rows can match.
 *
 * ENVIRONMENT (names only - the values are connection strings and are never
 * printed, logged or echoed; errors name the variable, never its value):
 *   CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE
 *     - the Worker's shared binding, pointing at a scratch database
 *   CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE
 *     - the Worker's dedicated binding, pointing at a different scratch database
 *   TEST_FIXTURE_OWNER_URL_SHARED / TEST_FIXTURE_OWNER_URL_ENTERPRISE
 *     - owner connections to the SAME two databases, used only to seed and
 *       delete fixtures (the connector role has no DELETE grant: migrations
 *       0005 and 0008 grant SELECT/INSERT/UPDATE only)
 *
 * The test skips unless all four are set. Both databases must be disposable
 * ("test" or "scratch" in the name), distinct from each other, and paired
 * correctly; a production URL is refused before anything connects.
 */

const PLACEHOLDER_URL = "postgres://test:test@127.0.0.1:5432/test";

/**
 * Production database names recorded in non-secret repository files.
 *
 * TENANCY.md records the existing Step 07 database as `neondb`. No production
 * HOST is recorded outside secrets, so only the name can be denied here - and
 * that limitation is deliberate: a hostname is never guessed or invented.
 */
const KNOWN_PRODUCTION_DATABASE_NAMES = ["neondb"] as const;

/** One scratch database, identified only by non-secret parts. */
type ScratchTarget = {
  host: string;
  port: string;
  database: string;
  role: string;
};

/**
 * Test-only values supplied as Miniflare bindings by vitest.config.ts. They
 * are read from the Worker's env, never from process.env (which does not carry
 * the shell environment inside the Workers test runtime). Values are compared,
 * never printed.
 */
const testVars = env as unknown as Record<string, string | undefined>;

/**
 * The one confirmed scratch host. Every URL must match it exactly; it is
 * compared, never printed. A supplied URL with no confirmed host refuses to
 * run instead of guessing.
 */
const EXPECTED_HOST = (testVars.SCRATCH_EXPECTED_HOST ?? "")
  .trim()
  .toLowerCase();

const SHARED_HYPERDRIVE_URL = env.HYPERDRIVE?.connectionString?.trim() ?? "";
const ENTERPRISE_HYPERDRIVE_URL =
  env.ENTERPRISE_HYPERDRIVE?.connectionString?.trim() ?? "";
const SHARED_OWNER_URL = (testVars.TEST_FIXTURE_OWNER_URL_SHARED ?? "").trim();
const ENTERPRISE_OWNER_URL = (
  testVars.TEST_FIXTURE_OWNER_URL_ENTERPRISE ?? ""
).trim();

/** The role each kind of URL must use. The Worker is least privilege; only
 *  the migration/seed connection may write fixtures and delete them. */
const WORKER_ROLE = "stockroom_app";
const OWNER_ROLE = "neondb_owner";

/**
 * Fixed categories for the diagnostic summary. They say what kind of guard
 * failed, never a value: no host, database, username or URL is ever included.
 */
type GuardCategory =
  | "MISSING_BINDING"
  | "MISSING_OR_MALFORMED"
  | "HOST_MISMATCH"
  | "DATABASE_NAME_REJECTED"
  | "ROLE_MISMATCH"
  | "TARGET_MISMATCH";

/** A guard failure: a safe label plus a fixed category, never a value. */
class GuardError extends Error {
  constructor(
    readonly label: string,
    readonly category: GuardCategory,
  ) {
    super(`${label}: ${category}`);
    this.name = "GuardError";
  }
}

/** Every guard failure of this run, as generic labels only. */
const guardFailures: string[] = [];

/** False for an unset value and for vitest.config.ts's documented placeholder. */
function supplied(raw: string): boolean {
  return raw !== "" && raw !== PLACEHOLDER_URL;
}

/**
 * Parses a URL just enough to guard it. Only host, port, database name and
 * role are returned; the password is dropped here and never returned or
 * printed, and no value from the URL appears in any error message.
 */
function parseScratch(
  raw: string,
  label: string,
  expectedRole: string,
): ScratchTarget {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new GuardError(label, "MISSING_OR_MALFORMED");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new GuardError(label, "MISSING_OR_MALFORMED");
  }

  // The exact confirmed host, never a substring or a guess. In the Workers
  // test runtime, Miniflare replaces a Hyperdrive binding's database host
  // with a per-binding `<hex>.hyperdrive.local` address, so a Worker-visible
  // URL can only ever pass if it names the confirmed host or that local
  // Hyperdrive address. The owner URLs still have to name the confirmed host.
  if (EXPECTED_HOST === "") {
    throw new GuardError("SCRATCH_EXPECTED_HOST", "MISSING_OR_MALFORMED");
  }
  if (url.hostname.toLowerCase() !== EXPECTED_HOST) {
    const localHyperdrive =
      expectedRole === WORKER_ROLE &&
      /^[0-9a-f]{32}\.hyperdrive\.local$/.test(url.hostname.toLowerCase());
    if (!localHyperdrive) {
      throw new GuardError(label, "HOST_MISMATCH");
    }
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (database === "") {
    throw new GuardError(label, "MISSING_OR_MALFORMED");
  }

  // A known production database name from the repository's own notes
  // (TENANCY.md records the existing Step 07 database as `neondb`). A Neon
  // branch keeps the parent's database name, so this also refuses a branch of
  // production: only a separate, disposable database can pass.
  if (
    KNOWN_PRODUCTION_DATABASE_NAMES.some(
      (known) => known.toLowerCase() === database.toLowerCase(),
    )
  ) {
    throw new GuardError(label, "DATABASE_NAME_REJECTED");
  }

  // The same rule the other integration suites use: never a real database.
  if (!/test|scratch/i.test(database)) {
    throw new GuardError(label, "DATABASE_NAME_REJECTED");
  }

  // The required role: the Worker must be least privilege, the seeding
  // connection must be the owner. The value is compared, never printed.
  const role = decodeURIComponent(url.username);
  if (role !== expectedRole) {
    throw new GuardError(label, "ROLE_MISMATCH");
  }

  return {
    host: url.hostname,
    // PostgreSQL's port is the default when the URL omits it; Hyperdrive's
    // Worker-visible URL spells 5432 out, so both sides normalize it.
    port: url.port === "" ? "5432" : url.port,
    database,
    role,
  };
}

/** Runs one guarded parse and keeps only its generic category on failure. */
function guardedParse(
  label: string,
  raw: string,
  expectedRole: string,
): ScratchTarget | null {
  try {
    return parseScratch(raw, label, expectedRole);
  } catch (error) {
    guardFailures.push(
      error instanceof GuardError
        ? `${error.label}: ${error.category}`
        : `${label}: MISSING_OR_MALFORMED`,
    );
    return null;
  }
}

/** Parses a supplied URL, or records a generic missing-binding label. */
function targetOrNull(
  label: string,
  raw: string,
  expectedRole: string,
): ScratchTarget | null {
  if (!supplied(raw)) {
    guardFailures.push(`${label}: MISSING_BINDING`);
    return null;
  }
  return guardedParse(label, raw, expectedRole);
}

function sameTarget(a: ScratchTarget, b: ScratchTarget): boolean {
  return a.host === b.host && a.port === b.port && a.database === b.database;
}

/**
 * True when both URLs name the same database, ignoring the host. A
 * Worker-visible Hyperdrive URL carries Miniflare's local
 * `<hex>.hyperdrive.local` host instead of the database host, so only the
 * port and database name can be compared with the owner URL.
 */
function sameDatabase(a: ScratchTarget, b: ScratchTarget): boolean {
  return a.port === b.port && a.database === b.database;
}

/**
 * True when the resolved binding host is the documented local placeholder.
 * Boolean only: the host itself is never returned or printed. "127.0.0.1"
 * is the placeholder vitest.config.ts uses, not a secret.
 */
function usesPlaceholderHost(raw: string): boolean {
  try {
    return new URL(raw).hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * True when the resolved binding host is Miniflare's fixed remote sentinel.
 * Boolean only: "hyperdrive.local" is a non-secret literal from Miniflare's
 * source, and the host itself is never returned or printed.
 */
function usesRemoteSentinelHost(raw: string): boolean {
  try {
    return new URL(raw).hostname === "hyperdrive.local";
  } catch {
    return false;
  }
}

// True when at least one URL is present: the diagnostic summary is then shown
// instead of an unexplained skip. With none present, the test skips silently.
const anySupplied =
  supplied(SHARED_HYPERDRIVE_URL) ||
  supplied(ENTERPRISE_HYPERDRIVE_URL) ||
  supplied(SHARED_OWNER_URL) ||
  supplied(ENTERPRISE_OWNER_URL);

// Owners first: a host failure then names the owner URL variables, which
// separates "expected host wrong" from "Hyperdrive runtime target differs".
const sharedOwnerTarget = targetOrNull(
  "TEST_FIXTURE_OWNER_URL_SHARED",
  SHARED_OWNER_URL,
  OWNER_ROLE,
);
const enterpriseOwnerTarget = targetOrNull(
  "TEST_FIXTURE_OWNER_URL_ENTERPRISE",
  ENTERPRISE_OWNER_URL,
  OWNER_ROLE,
);
const sharedWorkerTarget = targetOrNull(
  "HYPERDRIVE",
  SHARED_HYPERDRIVE_URL,
  WORKER_ROLE,
);
const enterpriseWorkerTarget = targetOrNull(
  "ENTERPRISE_HYPERDRIVE",
  ENTERPRISE_HYPERDRIVE_URL,
  WORKER_ROLE,
);

const canRun =
  sharedWorkerTarget !== null &&
  enterpriseWorkerTarget !== null &&
  sharedOwnerTarget !== null &&
  enterpriseOwnerTarget !== null;

if (
  sharedWorkerTarget !== null &&
  sharedOwnerTarget !== null &&
  !sameDatabase(sharedWorkerTarget, sharedOwnerTarget)
) {
  guardFailures.push(
    "HYPERDRIVE vs TEST_FIXTURE_OWNER_URL_SHARED: TARGET_MISMATCH",
  );
}
if (
  enterpriseWorkerTarget !== null &&
  enterpriseOwnerTarget !== null &&
  !sameDatabase(enterpriseWorkerTarget, enterpriseOwnerTarget)
) {
  guardFailures.push(
    "ENTERPRISE_HYPERDRIVE vs TEST_FIXTURE_OWNER_URL_ENTERPRISE: TARGET_MISMATCH",
  );
}
if (
  sharedWorkerTarget !== null &&
  enterpriseWorkerTarget !== null &&
  sameTarget(sharedWorkerTarget, enterpriseWorkerTarget)
) {
  guardFailures.push("HYPERDRIVE vs ENTERPRISE_HYPERDRIVE: TARGET_MISMATCH");
}

if (guardFailures.length > 0) {
  // Boolean-only diagnostic: never a host, URL, username or credential.
  console.warn(
    "Hyperdrive placeholder-host diagnostic: " +
      `HYPERDRIVE=${usesPlaceholderHost(SHARED_HYPERDRIVE_URL)} ` +
      `ENTERPRISE_HYPERDRIVE=${usesPlaceholderHost(ENTERPRISE_HYPERDRIVE_URL)}`,
  );
  console.warn(
    "Hyperdrive remote-sentinel diagnostic: " +
      `HYPERDRIVE=${usesRemoteSentinelHost(SHARED_HYPERDRIVE_URL)} ` +
      `ENTERPRISE_HYPERDRIVE=${usesRemoteSentinelHost(ENTERPRISE_HYPERDRIVE_URL)}`,
  );

  const onlyMissing = guardFailures.every((failure) =>
    failure.endsWith(": MISSING_BINDING"),
  );

  // A supplied-but-invalid value fails closed; a merely incomplete
  // configuration keeps the existing skip behavior, with a generic reason.
  if (!onlyMissing) {
    throw new Error(`Preflight failed: ${guardFailures.join(", ")}.`);
  }
  if (anySupplied) {
    console.warn(`Cross-tier test skipped: ${guardFailures.join(", ")}.`);
  }
}

/**
 * One run's IDs. The pattern `xt-fixture-<s|e>-<digits>-<hex>` is what the
 * crash sweep matches, so a leftover from an earlier run can be removed
 * without ever touching a real company.
 */
const runId = `${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
const FIXTURE_PATTERN = "^xt-fixture-(s|e)-[0-9]+-[0-9a-f]+$";

type FixtureIds = {
  orgId: string;
  categoryId: string;
  customerId: string;
  productId: string;
  orderId: string;
  settingsCurrency: string;
};

function idsFor(side: "s" | "e"): FixtureIds {
  return {
    orgId: `xt-fixture-${side}-${runId}`,
    categoryId: `xt-cat-${side}-${runId}`,
    customerId: `xt-cust-${side}-${runId}`,
    productId: `xt-prod-${side}-${runId}`,
    orderId: `xt-order-${side}-${runId}`,
    // Distinct per tenant, so a read from the wrong database is visible.
    settingsCurrency: side === "s" ? "USD" : "EUR",
  };
}

const SHARED_IDS = idsFor("s");
const ENTERPRISE_IDS = idsFor("e");

const CLIENT_ID = "cross-tier-test-client";
const testEnv = workerEnv();

let auth: Auth;
let sharedUser: { id: string };
let enterpriseUser: { id: string };
let memberUser: { id: string };

/** Signs a real JWT for one membership, exactly as identity.test.ts does. */
async function mintToken(userId: string, orgId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const { token } = await auth.api.signJWT({
    body: {
      payload: {
        iss: TEST_ORIGIN,
        aud: [TEST_RESOURCE, `${TEST_ORIGIN}/oauth2/userinfo`],
        sub: userId,
        azp: CLIENT_ID,
        client_id: CLIENT_ID,
        scope: "openid profile email",
        [ORG_ID_CLAIM]: orgId,
        iat: now,
        exp: now + 3600,
        jti: crypto.randomUUID(),
      },
    },
  });
  return token;
}

/** The real MCP client, with each request carrying one signed token. */
async function connectWith(token: string): Promise<McpClient> {
  const client = new McpClient({ name: "cross-tier-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(TEST_RESOURCE), {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const headers = new Headers(request.headers);
      headers.set("host", new URL(TEST_ORIGIN).host);
      headers.set("authorization", `Bearer ${token}`);

      return handleMcpRequest(new Request(request, { headers }), testEnv);
    },
  });

  await client.connect(transport);
  return client;
}

async function withTenantClient<T>(
  userId: string,
  orgId: string,
  run: (client: McpClient) => Promise<T>,
): Promise<T> {
  const client = await connectWith(await mintToken(userId, orgId));
  try {
    return await run(client);
  } finally {
    await client.close();
  }
}

type ToolResult = Awaited<ReturnType<McpClient["callTool"]>>;

function textOf(result: ToolResult): string {
  return (result.content as Array<{ type?: string; text?: string }>)
    .filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n");
}

function structuredOf(result: ToolResult): Record<string, unknown> {
  return (result.structuredContent ?? {}) as Record<string, unknown>;
}

/**
 * True when the local test KV holds the tenant's settings entry. Only the key
 * list is checked - the cached value is never read. In the test runtime KV is
 * locally simulated and strongly consistent; production KV is not, which is
 * why the TTL also bounds staleness there.
 */
async function hasSettingsKey(orgId: string): Promise<boolean> {
  const listed = await env.TENANT_KV.list({ prefix: `org:${orgId}:settings` });
  return listed.keys.length > 0;
}

function orderIdsOf(result: ToolResult): string[] {
  const structured = (result.structuredContent ?? {}) as {
    orders?: Array<{ orderId?: unknown }>;
  };

  return (structured.orders ?? []).map((order) => String(order.orderId ?? ""));
}

/** Writes one organization and its owner membership into the local test D1. */
async function createFixtureOrganization(
  orgId: string,
  userId: string,
): Promise<void> {
  const createdAt = new Date().toISOString();

  await env.AUTH_DB.prepare(
    "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
  )
    .bind(orgId, `Fixture ${orgId}`, orgId, createdAt)
    .run();

  await env.AUTH_DB.prepare(
    "INSERT INTO member (id, organizationId, userId, role, createdAt) " +
      "VALUES (?, ?, ?, 'owner', ?)",
  )
    .bind(`xt-fixture-member-${orgId}`, orgId, userId, createdAt)
    .run();
}

/**
 * Reduces a driver error to a fixed message and, when present, its SQLSTATE.
 *
 * The driver's own message is never returned: it can name the host, port,
 * user or even the connection URL. The code alone is safe and still useful
 * (for example 42501 for a missing privilege).
 */
function safeDatabaseError(error: unknown, context: string): Error {
  const code = (error as { code?: unknown }).code;
  const safeCode =
    typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? ` (${code})` : "";

  return new Error(`${context}${safeCode}`);
}

/** Opens one direct connection; the URL is passed through and never printed. */
async function withPg<T>(
  connectionString: string,
  run: (db: Queryable) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  // Closing a Workers socket can reject a pending read; without a listener
  // that arrives as an unhandled error even after every query succeeded.
  client.on("error", () => undefined);

  try {
    await client.connect();
  } catch (error) {
    throw safeDatabaseError(
      error,
      "Could not connect to a scratch database. Nothing was changed.",
    );
  }

  try {
    const db: Queryable = {
      query: async (sql, params) => {
        try {
          return await client.query<SqlRow>(sql, params);
        } catch (error) {
          throw safeDatabaseError(error, "The scratch database query failed.");
        }
      },
    };
    return await run(db);
  } finally {
    // pg-cloudflare's read loop rejects when end() closes the socket, and pg
    // forwards that stream error to the Client (connection.js: reportStreamError
    // -> client._handleErrorEvent -> client 'error'). A listener here keeps
    // teardown quiet; query errors are still handled in the adapter above.
    client.on("error", () => undefined);
    await client.end().catch(() => undefined);
  }
}

/** Committed fixture rows for one tenant, visible to the Worker connections. */
async function seedTenant(db: Queryable, ids: FixtureIds): Promise<void> {
  await db.query("BEGIN");
  try {
    // The tenant setting is defence in depth: the owner bypasses RLS, but the
    // fixture must still be correct for an owner without it.
    await db.query("SELECT set_config('app.tenant_id', $1, true)", [ids.orgId]);

    await db.query(
      "INSERT INTO public.categories (org_id, category_id, name) " +
        "VALUES ($1, $2, $3)",
      [ids.orgId, ids.categoryId, `Fixture ${ids.categoryId}`],
    );
    await db.query(
      "INSERT INTO public.customers (org_id, customer_id, name, email, city) " +
        "VALUES ($1, $2, $3, $4, $5)",
      [
        ids.orgId,
        ids.customerId,
        "Fixture Customer",
        `${ids.customerId}@fixture.test`,
        "Test City",
      ],
    );
    await db.query(
      "INSERT INTO public.products " +
        "(org_id, product_id, name, category_id, price) " +
        "VALUES ($1, $2, $3, $4, $5)",
      [ids.orgId, ids.productId, `Fixture ${ids.productId}`, ids.categoryId, 10],
    );
    await db.query(
      "INSERT INTO public.orders (org_id, order_id, order_date, customer_id) " +
        "VALUES ($1, $2, $3, $4)",
      [ids.orgId, ids.orderId, "2026-01-01", ids.customerId],
    );
    await db.query(
      "INSERT INTO public.order_items " +
        "(org_id, order_id, product_id, quantity, unit_price) " +
        "VALUES ($1, $2, $3, $4, $5)",
      [ids.orgId, ids.orderId, ids.productId, 1, 10],
    );
    await db.query(
      "INSERT INTO public.company_settings " +
        "(org_id, currency, fiscal_year_start_month, sales_threshold) " +
        "VALUES ($1, $2, $3, $4)",
      [ids.orgId, ids.settingsCurrency, 1, 100],
    );

    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

const FIXTURE_TABLES = [
  "public.order_items",
  "public.orders",
  "public.products",
  "public.customers",
  "public.categories",
  "public.company_settings",
] as const;

/**
 * Deletes only this run's rows, in FK order (order_items has no cascade), then
 * checks that none remain. A failure rolls back and leaves them for the sweep.
 */
async function removeTenantFixtures(
  db: Queryable,
  orgId: string,
): Promise<void> {
  await db.query("BEGIN");
  try {
    for (const table of FIXTURE_TABLES) {
      await db.query(`DELETE FROM ${table} WHERE org_id = $1`, [orgId]);
    }

    const remaining = await db.query(
      "SELECT " +
        FIXTURE_TABLES.map(
          (table) => `(SELECT count(*) FROM ${table} WHERE org_id = $1)`,
        ).join(" + ") + " AS remaining",
      [orgId],
    );

    if (Number(remaining.rows[0]?.remaining ?? 0) !== 0) {
      throw new Error(
        `Fixtures for one organization remain after cleanup. Nothing else ` +
          `was deleted; the next run's sweep will retry.`,
      );
    }

    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

/**
 * Crash recovery: deletes rows from earlier runs whose org_id matches the
 * strict fixture pattern. A real company ID never matches it, so no existing
 * tenant data can be touched.
 */
async function sweepLeftovers(db: Queryable): Promise<void> {
  await db.query("BEGIN");
  try {
    for (const table of FIXTURE_TABLES) {
      await db.query(`DELETE FROM ${table} WHERE org_id ~ $1`, [FIXTURE_PATTERN]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

describe.skipIf(!canRun)("cross-tier isolation", () => {
  beforeAll(async () => {
    auth = await createTestAuth();
    sharedUser = await createUser(auth);
    enterpriseUser = await createUser(auth);
    memberUser = await createUser(auth);

    await createFixtureOrganization(SHARED_IDS.orgId, sharedUser.id);
    await createFixtureOrganization(ENTERPRISE_IDS.orgId, enterpriseUser.id);

    // A plain member in the shared fixture company: used only to prove that a
    // refused update never clears the cache. Local test D1 only.
    await env.AUTH_DB.prepare(
      "INSERT INTO member (id, organizationId, userId, role, createdAt) " +
        "VALUES (?, ?, ?, 'member', ?)",
    )
      .bind(
        `xt-fixture-member-live-${runId}`,
        SHARED_IDS.orgId,
        memberUser.id,
        new Date().toISOString(),
      )
      .run();

    // The trigger provisioned a shared routing row; move this fixture only to
    // the dedicated tier. Operator-only in production, a fixture here.
    await env.AUTH_DB.prepare(
      "UPDATE tenants SET tier = 'enterprise', database_binding = 'ENTERPRISE_DB' " +
        "WHERE org_id = ?",
    )
      .bind(ENTERPRISE_IDS.orgId)
      .run();

    await withPg(SHARED_OWNER_URL, (db) => sweepLeftovers(db));
    await withPg(ENTERPRISE_OWNER_URL, (db) => sweepLeftovers(db));

    await withPg(SHARED_OWNER_URL, (db) => seedTenant(db, SHARED_IDS));
    await withPg(ENTERPRISE_OWNER_URL, (db) => seedTenant(db, ENTERPRISE_IDS));
  }, 60_000);

  afterAll(async () => {
    // Each database is cleaned with its own connection and its own org ID, so
    // the two scratch databases stay strictly separate.
    try {
      await withPg(SHARED_OWNER_URL, (db) =>
        removeTenantFixtures(db, SHARED_IDS.orgId),
      );
    } finally {
      await withPg(ENTERPRISE_OWNER_URL, (db) =>
        removeTenantFixtures(db, ENTERPRISE_IDS.orgId),
      );
    }
  }, 60_000);

  it("serves the shared tenant only from the shared database", async () => {
    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      const result = await client.callTool({
        name: "list_orders",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      // Exact: the dedicated tenant's order can never appear here.
      expect(orderIdsOf(result)).toEqual([SHARED_IDS.orderId]);
    });
  });

  it("serves the dedicated tenant only from the dedicated database", async () => {
    await withTenantClient(
      enterpriseUser.id,
      ENTERPRISE_IDS.orgId,
      async (client) => {
        const result = await client.callTool({
          name: "list_orders",
          arguments: {},
        });

        expect(result.isError).toBeFalsy();
        expect(orderIdsOf(result)).toEqual([ENTERPRISE_IDS.orderId]);
      },
    );
  });

  it("refuses a shared tenant using the dedicated tenant's customer", async () => {
    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      const result = await client.callTool({
        name: "create_order",
        arguments: {
          customerId: ENTERPRISE_IDS.customerId,
          lines: [{ productId: ENTERPRISE_IDS.productId, quantity: 1 }],
        },
      });

      expect(result.isError).toBe(true);
      // The same message a nonexistent ID gets: existence is not revealed.
      expect(textOf(result)).toContain("was not found");
    });
  });

  it("refuses a dedicated tenant using the shared tenant's customer", async () => {
    await withTenantClient(
      enterpriseUser.id,
      ENTERPRISE_IDS.orgId,
      async (client) => {
        const result = await client.callTool({
          name: "create_order",
          arguments: {
            customerId: SHARED_IDS.customerId,
            lines: [{ productId: SHARED_IDS.productId, quantity: 1 }],
          },
        });

        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain("was not found");
      },
    );
  });

  it("invalidates only the updating tenant's settings cache", async () => {
    // Fill both caches from their own databases first.
    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      await client.callTool({ name: "get_company_settings", arguments: {} });
    });
    await withTenantClient(
      enterpriseUser.id,
      ENTERPRISE_IDS.orgId,
      async (client) => {
        await client.callTool({ name: "get_company_settings", arguments: {} });
      },
    );

    expect(await hasSettingsKey(SHARED_IDS.orgId)).toBe(true);
    expect(await hasSettingsKey(ENTERPRISE_IDS.orgId)).toBe(true);

    // One update through the Worker's own write tool.
    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      const result = await client.callTool({
        name: "update_company_settings",
        arguments: {
          currency: "GBP",
          fiscalYearStartMonth: 4,
          salesThreshold: 500,
        },
      });
      expect(result.isError).toBeFalsy();
    });

    // Immediate invalidation of the caller's key, and no other tenant's key.
    expect(await hasSettingsKey(SHARED_IDS.orgId)).toBe(false);
    expect(await hasSettingsKey(ENTERPRISE_IDS.orgId)).toBe(true);

    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      // The next read reloads from the database, not the stale cache.
      const fresh = await client.callTool({
        name: "get_company_settings",
        arguments: {},
      });
      expect(structuredOf(fresh).cached).toBe(false);
      expect(structuredOf(fresh).settings).toMatchObject({
        currency: "GBP",
        fiscalYearStartMonth: 4,
        salesThreshold: "500.00",
      });

      // And the read after that is served from the cache again.
      const again = await client.callTool({
        name: "get_company_settings",
        arguments: {},
      });
      expect(structuredOf(again).cached).toBe(true);
    });

    // The other tenant's settings and cache are unchanged.
    await withTenantClient(
      enterpriseUser.id,
      ENTERPRISE_IDS.orgId,
      async (client) => {
        const other = await client.callTool({
          name: "get_company_settings",
          arguments: {},
        });
        expect(structuredOf(other).cached).toBe(true);
        expect(structuredOf(other).settings).toMatchObject({ currency: "EUR" });
      },
    );
    // Six sequential Worker calls, each opening a Hyperdrive connection on a
    // cache miss: the default 5 s is too short for real scratch latency.
  }, 30_000);

  it("keeps the settings cache when a member's update is refused", async () => {
    await withTenantClient(sharedUser.id, SHARED_IDS.orgId, async (client) => {
      await client.callTool({ name: "get_company_settings", arguments: {} });
    });
    expect(await hasSettingsKey(SHARED_IDS.orgId)).toBe(true);

    await withTenantClient(memberUser.id, SHARED_IDS.orgId, async (client) => {
      const refused = await client.callTool({
        name: "update_company_settings",
        arguments: {
          currency: "JPY",
          fiscalYearStartMonth: 2,
          salesThreshold: 10,
        },
      });
      expect(refused.isError).toBe(true);
    });

    // An unauthorized update must never clear or change the cache.
    expect(await hasSettingsKey(SHARED_IDS.orgId)).toBe(true);
  });
});
