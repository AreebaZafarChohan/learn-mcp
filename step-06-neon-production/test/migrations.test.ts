/**
 * Tests for the migration rules and the connection-string reader.
 *
 * These use an in-memory stand-in for the small `MigrationClient` surface.
 * They prove ordering, history and rollback behaviour; they do **not** prove a
 * real Postgres connection. That is verified only by running `npm run
 * db:migrate` against the configured Neon branch, which needs `DATABASE_URL`.
 */

import { describe, expect, it } from "vitest";
import { DatabaseConfigError, readDatabaseUrl } from "../src/db-config";
import {
  MIGRATION_HISTORY_SQL,
  MigrationError,
  orderMigrations,
  runMigrations,
  type MigrationClient,
  type MigrationFile,
} from "../src/migrations";

function file(fileName: string, sql = "-- test migration"): MigrationFile {
  return { fileName, sql };
}

/**
 * A minimal stand-in for `pg`'s Client.
 *
 * It records every call, keeps the applied versions, and undoes an INSERT on
 * ROLLBACK so the history behaves like the real transaction.
 */
class FakeDatabase implements MigrationClient {
  readonly calls: Array<{ sql: string; params?: unknown[] }> = [];
  versions: number[] = [];
  failOn: string | undefined;
  private snapshot: number[] = [];

  async query(sql: string, params?: unknown[]): Promise<unknown> {
    this.calls.push({ sql, params });

    if (this.failOn !== undefined && sql.includes(this.failOn)) {
      throw new Error("synthetic migration failure");
    }

    if (sql === "BEGIN") {
      this.snapshot = [...this.versions];
      return { rows: [] };
    }
    if (sql === "COMMIT") {
      this.snapshot = [];
      return { rows: [] };
    }
    if (sql === "ROLLBACK") {
      this.versions = [...this.snapshot];
      this.snapshot = [];
      return { rows: [] };
    }
    if (sql.startsWith("SELECT version FROM schema_migrations")) {
      return { rows: this.versions.map((version) => ({ version })) };
    }
    if (sql.startsWith("INSERT INTO schema_migrations")) {
      this.versions.push(Number(params?.[0]));
      return { rows: [] };
    }

    return { rows: [] };
  }
}

describe("migration file ordering", () => {
  it("sorts by the number, not by the text", () => {
    const ordered = orderMigrations([
      file("10_tenth.sql"),
      file("2_second.sql"),
      file("1_first.sql"),
    ]);

    expect(ordered.map((migration) => migration.version)).toEqual([1, 2, 10]);
  });

  it("refuses a file name with no version prefix", () => {
    expect(() => orderMigrations([file("create_customers.sql")])).toThrow(
      MigrationError,
    );
  });

  it("refuses two files that share a version", () => {
    expect(() =>
      orderMigrations([file("0001_a.sql"), file("1_b.sql")]),
    ).toThrow(/share version 1/);
  });
});

describe("runMigrations", () => {
  it("creates the history table and applies pending files in order", async () => {
    const database = new FakeDatabase();

    const result = await runMigrations(database, [
      file("0002_second.sql", "SELECT 2"),
      file("0001_first.sql", "SELECT 1"),
    ]);

    expect(result.applied.map((migration) => migration.version)).toEqual([1, 2]);
    expect(result.skipped).toEqual([]);
    expect(database.calls[0]?.sql).toBe(MIGRATION_HISTORY_SQL);
    expect(database.versions).toEqual([1, 2]);

    // Each file runs inside its own transaction, in version order.
    const transactionCalls = database.calls.filter(
      (call) => call.sql === "BEGIN" || call.sql === "COMMIT",
    );
    expect(transactionCalls.map((call) => call.sql)).toEqual([
      "BEGIN",
      "COMMIT",
      "BEGIN",
      "COMMIT",
    ]);

    const firstBegin = database.calls.findIndex((call) => call.sql === "BEGIN");
    expect(database.calls[firstBegin + 1]?.sql).toBe("SELECT 1");
  });

  it("skips a migration already recorded in the history table", async () => {
    const database = new FakeDatabase();
    database.versions = [1];

    const result = await runMigrations(database, [
      file("0001_first.sql", "SELECT 1"),
      file("0002_second.sql", "SELECT 2"),
    ]);

    expect(result.applied.map((migration) => migration.version)).toEqual([2]);
    expect(result.skipped.map((migration) => migration.version)).toEqual([1]);
    expect(database.calls.some((call) => call.sql === "SELECT 1")).toBe(false);
  });

  it("rolls back a failed migration and does not record it", async () => {
    const database = new FakeDatabase();
    database.failOn = "BROKEN";

    await expect(
      runMigrations(database, [
        file("0001_ok.sql", "SELECT 1"),
        file("0002_broken.sql", "BROKEN SQL"),
      ]),
    ).rejects.toThrow(MigrationError);

    expect(database.versions).toEqual([1]);
    expect(database.calls.filter((call) => call.sql === "ROLLBACK")).toHaveLength(
      1,
    );

    const inserts = database.calls.filter((call) =>
      call.sql.startsWith("INSERT INTO schema_migrations"),
    );
    expect(inserts.map((call) => call.params?.[0])).toEqual([1]);
  });

  it("names the file that failed", async () => {
    const database = new FakeDatabase();
    database.failOn = "BROKEN";

    await expect(
      runMigrations(database, [file("0007_bad.sql", "BROKEN")]),
    ).rejects.toThrow(/0007_bad\.sql/);
  });

  it("retries a failed migration on the next run", async () => {
    const database = new FakeDatabase();
    database.failOn = "BROKEN";

    await expect(
      runMigrations(database, [
        file("0001_ok.sql", "SELECT 1"),
        file("0002_broken.sql", "BROKEN SQL"),
      ]),
    ).rejects.toThrow(MigrationError);

    database.failOn = undefined;

    const result = await runMigrations(database, [
      file("0001_ok.sql", "SELECT 1"),
      file("0002_broken.sql", "SELECT 2"),
    ]);

    expect(result.applied.map((migration) => migration.version)).toEqual([2]);
    expect(result.skipped.map((migration) => migration.version)).toEqual([1]);
    expect(database.versions).toEqual([1, 2]);
  });
});

describe("readDatabaseUrl", () => {
  it("refuses a missing value and explains how to set it", () => {
    expect(() => readDatabaseUrl({})).toThrow(DatabaseConfigError);
    expect(() => readDatabaseUrl({})).toThrow(/DATABASE_URL is not set/);
  });

  it("refuses a blank value", () => {
    expect(() => readDatabaseUrl({ DATABASE_URL: "   " })).toThrow(
      DatabaseConfigError,
    );
  });

  it("refuses a non-PostgreSQL URL without echoing it", () => {
    const value = "mysql://user:placeholder@example.com/db";
    let message = "";

    try {
      readDatabaseUrl({ DATABASE_URL: value });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("postgres://");
    expect(message).not.toContain(value);
    expect(message).not.toContain("placeholder");
  });

  it("returns a PostgreSQL URL trimmed, unchanged otherwise", () => {
    expect(
      readDatabaseUrl({
        DATABASE_URL: "  postgresql://user:placeholder@example.com/db  ",
      }),
    ).toBe("postgresql://user:placeholder@example.com/db");
  });
});
