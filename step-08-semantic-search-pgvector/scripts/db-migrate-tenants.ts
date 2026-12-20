/**
 * Applies the numbered Neon migrations to every tenant database.
 *
 * The tenant list lives in the D1 routing table, but this is a Node script:
 * it has no Worker bindings and no D1 access, and the routing table holds no
 * credentials by design. So the operator supplies one owner connection string
 * per SYMBOLIC binding, named after it:
 *
 *   TENANT_DATABASE_URL_SHARED_DB=...
 *   TENANT_DATABASE_URL_ENTERPRISE_DB=...
 *
 * The script discovers every such variable, sorts the bindings so the order is
 * deterministic, and applies the same files from `db/migrations/` to each
 * database with the existing runner (per-migration transactions and a shared
 * history table). It prints binding names and counts only, never a connection
 * string, and exits non-zero if any tenant fails.
 *
 * LIMITATION: from Node it cannot read the D1 routing table, so it cannot
 * prove that every tenant has a variable. Export the complete list; the D1
 * table remains the source of truth for which tenants exist.
 *
 * Each database is locked with a PostgreSQL advisory lock for the duration of
 * its run, so two concurrent runs against the same database serialize instead
 * of migrating twice.
 */

import { createDatabaseClient } from "../src/db.ts";
import {
  runMigrations,
  type MigrationClient,
  type MigrationFile,
} from "../src/migrations.ts";

/** The environment-variable prefix: `TENANT_DATABASE_URL_<BINDING>`. */
export const TENANT_DATABASE_URL_PREFIX = "TENANT_DATABASE_URL_";

/** One fixed key for the per-database advisory lock. */
export const MIGRATION_LOCK_KEY = 7_202_612_001;

export const MIGRATION_LOCK_SQL = "SELECT pg_advisory_lock($1)";
export const MIGRATION_UNLOCK_SQL = "SELECT pg_advisory_unlock($1)";

/**
 * Narrows `pg.Client` to the runner's surface.
 *
 * The driver's `connect()` resolves to the client itself; this adapter
 * resolves to nothing, so the runner's contract stays `Promise<void>`.
 */
export function createTenantMigrationClient(
  connectionString: string,
): TenantMigrationClient {
  const client = createDatabaseClient(connectionString);

  return {
    async connect() {
      await client.connect();
    },
    query: (sql, params) => client.query(sql, params),
    end: () => client.end(),
  };
}

/** One database to migrate, named by its symbolic binding. */
export type TenantDatabaseTarget = {
  readonly binding: string;
  readonly connectionString: string;
};

/**
 * The client surface the script needs: open, the runner's query, and close.
 *
 * `connect` is required rather than optional: a `pg.Client` that is only
 * created has no socket, so its `query()` would queue forever and the process
 * would exit with an unsettled top-level await.
 */
export type TenantMigrationClient = MigrationClient & {
  connect(): Promise<void>;
  end(): Promise<void>;
};

/** What happened to one tenant. `error` is an error NAME, never its message. */
export type TenantMigrationResult = {
  readonly binding: string;
  readonly ok: boolean;
  readonly applied: number;
  readonly skipped: number;
  readonly error?: string;
};

/**
 * Discovers tenant databases from `TENANT_DATABASE_URL_<BINDING>` variables.
 *
 * A variable that is set but empty is kept, so its tenant is reported as a
 * failure rather than silently skipped. The result is sorted by binding.
 */
export function discoverTenantTargets(
  source: Record<string, string | undefined>,
): TenantDatabaseTarget[] {
  return Object.entries(source)
    .filter(([name]) => name.startsWith(TENANT_DATABASE_URL_PREFIX))
    .map(([name, value]) => ({
      binding: name.slice(TENANT_DATABASE_URL_PREFIX.length),
      connectionString: (value ?? "").trim(),
    }))
    .filter((target) => target.binding !== "")
    .sort((left, right) => left.binding.localeCompare(right.binding));
}

export type TenantMigrationOptions = {
  readonly targets: readonly TenantDatabaseTarget[];
  readonly migrations: readonly MigrationFile[];
  readonly createClient: (connectionString: string) => TenantMigrationClient;
  readonly log?: (message: string) => void;
};

/**
 * Migrates every target, one database at a time, in sorted binding order.
 *
 * A failure in one tenant is recorded and the next tenant still runs. Within a
 * tenant the runner stops at the first failure, so later migrations are never
 * reported as applied. Every client is closed in a `finally`.
 */
export async function migrateTenantDatabases(
  options: TenantMigrationOptions,
): Promise<TenantMigrationResult[]> {
  const log = options.log ?? (() => {});
  const ordered = [...options.targets].sort((left, right) =>
    left.binding.localeCompare(right.binding),
  );
  const results: TenantMigrationResult[] = [];

  for (const target of ordered) {
    let client: TenantMigrationClient | undefined;

    try {
      if (target.connectionString.trim() === "") {
        // The message is fixed: the variable's value is never echoed.
        throw new Error("The tenant connection string is not configured.");
      }

      client = options.createClient(target.connectionString);
      await client.connect();
      await client.query(MIGRATION_LOCK_SQL, [MIGRATION_LOCK_KEY]);

      try {
        const { applied, skipped } = await runMigrations(
          client,
          [...options.migrations],
          { log: (message) => log(`${target.binding}: ${message}`) },
        );

        results.push({
          binding: target.binding,
          ok: true,
          applied: applied.length,
          skipped: skipped.length,
        });
      } finally {
        // The connection close would release it too, but unlock explicitly.
        await client.query(MIGRATION_UNLOCK_SQL, [MIGRATION_LOCK_KEY]).catch(
          () => undefined,
        );
      }
    } catch (error) {
      // Only the error's name: its message can carry SQL, a parameter or a host.
      results.push({
        binding: target.binding,
        ok: false,
        applied: 0,
        skipped: 0,
        error: error instanceof Error ? error.name : "UnknownError",
      });
    } finally {
      if (client !== undefined) {
        await client.end().catch(() => undefined);
      }
    }
  }

  return results;
}

/** Reads every SQL file from `db/migrations/`; ordering is the runner's job. */
async function readMigrationFiles(): Promise<MigrationFile[]> {
  const { readdir, readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");

  const directory = fileURLToPath(
    new URL("../db/migrations/", import.meta.url).href,
  );
  const entries = await readdir(directory, { withFileTypes: true });
  const files: MigrationFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".sql")) continue;
    files.push({
      fileName: entry.name,
      sql: await readFile(join(directory, entry.name), "utf8"),
    });
  }

  return files;
}

async function main(): Promise<void> {
  // The connection strings are secrets, so they come from the same
  // git-ignored file the other scripts use. Nothing here prints them.
  const { loadDevVars } = await import("./dev-vars.ts");
  await loadDevVars();

  const targets = discoverTenantTargets(process.env);
  if (targets.length === 0) {
    console.error(
      `No ${TENANT_DATABASE_URL_PREFIX}<BINDING> variables are set. ` +
        "Nothing was migrated.",
    );
    process.exitCode = 1;
    return;
  }

  const migrations = await readMigrationFiles();
  const results = await migrateTenantDatabases({
    targets,
    migrations,
    createClient: createTenantMigrationClient,
    log: (message) => console.log(message),
  });

  for (const result of results) {
    if (result.ok) {
      console.log(
        `tenant ${result.binding}: ${result.applied} applied, ` +
          `${result.skipped} skipped`,
      );
    } else {
      console.error(
        `tenant ${result.binding}: FAILED (${result.error ?? "UnknownError"})`,
      );
    }
  }

  if (results.some((result) => !result.ok)) process.exitCode = 1;
}

// Run only when executed directly, never when a test imports this module.
const invokedDirectly =
  process.argv?.[1]
    ?.replace(/\\/g, "/")
    .endsWith("scripts/db-migrate-tenants.ts") ?? false;
if (invokedDirectly) await main();
