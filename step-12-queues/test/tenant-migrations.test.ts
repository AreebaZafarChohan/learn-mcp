import { describe, expect, it } from "vitest";
import type { MigrationFile } from "../src/migrations";
import {
  MIGRATION_LOCK_KEY,
  MIGRATION_LOCK_SQL,
  MIGRATION_UNLOCK_SQL,
  discoverTenantTargets,
  migrateTenantDatabases,
  type TenantMigrationClient,
} from "../scripts/db-migrate-tenants";

/**
 * The all-tenant migration script with fake clients.
 *
 * These tests never create a real connection: the fake client records the SQL
 * it is given and can fail on one chosen statement. They prove discovery,
 * ordering, per-tenant isolation and client cleanup, not PostgreSQL behavior.
 */

const MIGRATIONS: MigrationFile[] = [
  { fileName: "0001_first.sql", sql: "CREATE TABLE first (id int);" },
  { fileName: "0002_second.sql", sql: "CREATE TABLE second (id int);" },
  { fileName: "0003_third.sql", sql: "CREATE TABLE third (id int);" },
];

type FakeClient = {
  client: TenantMigrationClient;
  calls: Array<{ sql: string; params: unknown[] }>;
  events: string[];
  isConnected: () => boolean;
  isEnded: () => boolean;
};

function fakeClient(
  options: { failOn?: string; failOnConnect?: boolean } = {},
): FakeClient {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const events: string[] = [];
  let connected = false;
  let ended = false;

  const client: TenantMigrationClient = {
    async connect() {
      if (options.failOnConnect === true) {
        // A message shaped like a real driver error: it must never be reported.
        throw new Error("connection to ep-secret.neon.tech failed for org-a");
      }
      connected = true;
      events.push("connect");
    },
    async query(sql, params = []) {
      // The regression guard: the runner must connect before it queries.
      if (!connected) throw new Error("query before connect");
      calls.push({ sql, params });
      events.push(`query:${sql}`);
      if (options.failOn !== undefined && sql === options.failOn) {
        // A message shaped like a real driver error: it must never be reported.
        throw new Error("connection to ep-secret.neon.tech failed for org-a");
      }
      return { rows: [] };
    },
    async end() {
      ended = true;
      events.push("end");
    },
  };

  return {
    client,
    calls,
    events,
    isConnected: () => connected,
    isEnded: () => ended,
  };
}

const migrationSql = (calls: Array<{ sql: string }>): string[] => {
  const known = new Set(MIGRATIONS.map((migration) => migration.sql));
  return calls.map((call) => call.sql).filter((sql) => known.has(sql));
};

describe("discoverTenantTargets", () => {
  it("discovers the shared and dedicated databases, sorted", () => {
    expect(
      discoverTenantTargets({
        TENANT_DATABASE_URL_ENTERPRISE_DB: "postgres://enterprise",
        TENANT_DATABASE_URL_SHARED_DB: "postgres://shared",
        DATABASE_URL: "postgres://owner",
      }),
    ).toEqual([
      { binding: "ENTERPRISE_DB", connectionString: "postgres://enterprise" },
      { binding: "SHARED_DB", connectionString: "postgres://shared" },
    ]);
  });

  it("keeps a configured but empty variable so it fails visibly", () => {
    expect(
      discoverTenantTargets({ TENANT_DATABASE_URL_SHARED_DB: "   " }),
    ).toEqual([{ binding: "SHARED_DB", connectionString: "" }]);
  });

  it("finds nothing when no tenant variable is set", () => {
    expect(discoverTenantTargets({ DATABASE_URL: "postgres://owner" })).toEqual(
      [],
    );
  });
});

describe("migrateTenantDatabases", () => {
  it("migrates every tenant with the same ordered sequence, then closes them", async () => {
    const byUrl = new Map<string, FakeClient>();

    const results = await migrateTenantDatabases({
      targets: [
        { binding: "SHARED_DB", connectionString: "postgres://shared" },
        { binding: "ENTERPRISE_DB", connectionString: "postgres://enterprise" },
      ],
      migrations: MIGRATIONS,
      createClient: (connectionString) => {
        const fake = fakeClient();
        byUrl.set(connectionString, fake);
        return fake.client;
      },
    });

    // Deterministic order, one result per discovered tenant.
    expect(results).toEqual([
      { binding: "ENTERPRISE_DB", ok: true, applied: 3, skipped: 0 },
      { binding: "SHARED_DB", ok: true, applied: 3, skipped: 0 },
    ]);

    for (const fake of byUrl.values()) {
      expect(migrationSql(fake.calls)).toEqual(
        MIGRATIONS.map((migration) => migration.sql),
      );

      // Connect first, then lock, migrate, unlock and close.
      expect(fake.events[0]).toBe("connect");
      expect(fake.isConnected()).toBe(true);

      const lockIndex = fake.events.indexOf(`query:${MIGRATION_LOCK_SQL}`);
      const unlockIndex = fake.events.indexOf(`query:${MIGRATION_UNLOCK_SQL}`);
      const endIndex = fake.events.indexOf("end");

      expect(lockIndex).toBe(1);
      expect(unlockIndex).toBeGreaterThan(lockIndex);
      expect(endIndex).toBeGreaterThan(unlockIndex);

      for (const migration of MIGRATIONS) {
        const index = fake.events.indexOf(`query:${migration.sql}`);
        expect(index).toBeGreaterThan(lockIndex);
        expect(index).toBeLessThan(unlockIndex);
      }

      expect(fake.calls[0]).toEqual({
        sql: MIGRATION_LOCK_SQL,
        params: [MIGRATION_LOCK_KEY],
      });
      expect(
        fake.calls.some((call) => call.sql === MIGRATION_UNLOCK_SQL),
      ).toBe(true);
      expect(fake.isEnded()).toBe(true);
    }
  });

  it("reports a connection failure, closes the client, and still migrates the next tenant", async () => {
    const failing = fakeClient({ failOnConnect: true });
    const ok = fakeClient();

    const results = await migrateTenantDatabases({
      targets: [
        { binding: "ENTERPRISE_DB", connectionString: "postgres://enterprise" },
        { binding: "SHARED_DB", connectionString: "postgres://shared" },
      ],
      migrations: MIGRATIONS,
      createClient: (connectionString) =>
        connectionString.includes("enterprise") ? failing.client : ok.client,
    });

    expect(results).toEqual([
      {
        binding: "ENTERPRISE_DB",
        ok: false,
        applied: 0,
        skipped: 0,
        error: "Error",
      },
      { binding: "SHARED_DB", ok: true, applied: 3, skipped: 0 },
    ]);

    // The failed connection took no lock and ran no migration, but it was
    // still closed.
    expect(failing.calls).toEqual([]);
    expect(failing.isEnded()).toBe(true);
    expect(failing.events.at(-1)).toBe("end");

    // The next tenant connected normally.
    expect(ok.events[0]).toBe("connect");

    // Only the error name is reported, never the driver's message.
    expect(JSON.stringify(results)).not.toContain("ep-secret");
    expect(JSON.stringify(results)).not.toContain("org-a");
  });

  it("fails clearly for a missing connection string and still migrates the others", async () => {
    const ok = fakeClient();
    const created: string[] = [];

    const results = await migrateTenantDatabases({
      targets: [
        { binding: "ENTERPRISE_DB", connectionString: "" },
        { binding: "SHARED_DB", connectionString: "postgres://shared" },
      ],
      migrations: MIGRATIONS,
      createClient: (connectionString) => {
        created.push(connectionString);
        return ok.client;
      },
    });

    expect(results).toEqual([
      { binding: "ENTERPRISE_DB", ok: false, applied: 0, skipped: 0, error: "Error" },
      { binding: "SHARED_DB", ok: true, applied: 3, skipped: 0 },
    ]);
    expect(created).toEqual(["postgres://shared"]);
  });

  it("reports one tenant's failure and never marks later migrations applied", async () => {
    const failing = fakeClient({ failOn: MIGRATIONS[1]!.sql });

    const results = await migrateTenantDatabases({
      targets: [{ binding: "SHARED_DB", connectionString: "postgres://shared" }],
      migrations: MIGRATIONS,
      createClient: () => failing.client,
    });

    // Only the error name; its message names a host and must not leak.
    expect(results).toEqual([
      { binding: "SHARED_DB", ok: false, applied: 0, skipped: 0, error: "MigrationError" },
    ]);
    expect(JSON.stringify(results)).not.toContain("ep-secret");
    expect(JSON.stringify(results)).not.toContain("org-a");

    // The third migration never ran, and the failed one was rolled back
    // (the advisory unlock follows the rollback).
    expect(failing.calls.some((call) => call.sql === MIGRATIONS[2]!.sql)).toBe(
      false,
    );
    expect(failing.calls.some((call) => call.sql === "ROLLBACK")).toBe(true);
    expect(failing.isEnded()).toBe(true);
  });

  it("closes the client when creating it fails", async () => {
    const results = await migrateTenantDatabases({
      targets: [{ binding: "SHARED_DB", connectionString: "postgres://shared" }],
      migrations: MIGRATIONS,
      createClient: () => {
        throw new Error("cannot build a client");
      },
    });

    expect(results).toEqual([
      { binding: "SHARED_DB", ok: false, applied: 0, skipped: 0, error: "Error" },
    ]);
  });
});
