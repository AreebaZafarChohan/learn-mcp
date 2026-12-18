/**
 * Numbered SQL migrations, without a database.
 *
 * The rules live here, away from the Worker and the command-line runner, so
 * they can be tested without a connection: files apply once, in ascending
 * version order, and a version is recorded only in the same transaction that
 * applied it. A failed migration therefore leaves both the schema and the
 * history unchanged, and the next run retries it.
 *
 * The runner in `scripts/db-migrate.ts` supplies the real connection. This
 * module only needs the small `MigrationClient` surface, which also keeps
 * `pg` out of the Worker bundle until a tool actually needs it.
 */

/** A problem with the migration files or the way one was applied. */
export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationError";
  }
}

/** One SQL file as read from disk, before its name is checked. */
export type MigrationFile = {
  fileName: string;
  sql: string;
};

/** One migration, identified by the number at the start of its file name. */
export type Migration = {
  version: number;
  name: string;
  fileName: string;
  sql: string;
};

/** The part of `pg`'s Client this module uses, so tests can pass a fake. */
export type MigrationClient = {
  query(sql: string, params?: unknown[]): Promise<unknown>;
};

/**
 * File names are the version: `0001_create_customers.sql`.
 *
 * The numeric prefix sets the order, so `10_...` sorts after `9_...` even
 * though a plain string sort would put it first. Underscores and hyphens are
 * allowed after the number; anything else is refused rather than guessed at.
 */
const FILE_NAME_PATTERN = /^(\d+)_([a-z0-9][a-z0-9_-]*)\.sql$/i;

/** The table that records what has run. Created by the runner on first use. */
export const MIGRATION_HISTORY_TABLE = "schema_migrations";

export const MIGRATION_HISTORY_SQL =
  `CREATE TABLE IF NOT EXISTS ${MIGRATION_HISTORY_TABLE} (\n` +
  "  version integer PRIMARY KEY,\n" +
  "  name text NOT NULL,\n" +
  "  applied_at timestamptz NOT NULL DEFAULT now()\n" +
  ")";

/** Turns one file into a migration, or explains why its name is unusable. */
export function parseMigrationFile(file: MigrationFile): Migration {
  const match = FILE_NAME_PATTERN.exec(file.fileName);
  if (match === null) {
    throw new MigrationError(
      `Migration file "${file.fileName}" must be named ` +
        "<version>_<name>.sql, for example 0001_create_customers.sql.",
    );
  }

  const version = Number(match[1]);
  if (!Number.isSafeInteger(version) || version <= 0) {
    throw new MigrationError(
      `Migration file "${file.fileName}" must start with a positive whole number.`,
    );
  }

  return {
    version,
    name: match[2]!,
    fileName: file.fileName,
    sql: file.sql,
  };
}

/**
 * Checks every file and returns them in the order they must run.
 *
 * Duplicate versions are refused because the history table is keyed by
 * version: two files sharing one would silently mark the other as applied.
 */
export function orderMigrations(files: MigrationFile[]): Migration[] {
  const migrations = files.map(parseMigrationFile);

  migrations.sort(
    (left, right) =>
      left.version - right.version || left.fileName.localeCompare(right.fileName),
  );

  for (let index = 1; index < migrations.length; index += 1) {
    const previous = migrations[index - 1]!;
    const current = migrations[index]!;
    if (current.version === previous.version) {
      throw new MigrationError(
        `Two migration files share version ${current.version}: ` +
          `"${previous.fileName}" and "${current.fileName}". ` +
          "Versions must be unique.",
      );
    }
  }

  return migrations;
}

/** Reads the versions already present in the history table. */
async function readAppliedVersions(
  client: MigrationClient,
): Promise<Set<number>> {
  const result = await client.query(
    `SELECT version FROM ${MIGRATION_HISTORY_TABLE} ORDER BY version ASC`,
  );

  const rows =
    typeof result === "object" && result !== null && "rows" in result
      ? (result as { rows?: unknown }).rows
      : undefined;

  if (!Array.isArray(rows)) return new Set();

  const versions = new Set<number>();
  for (const row of rows) {
    const version =
      typeof row === "object" && row !== null && "version" in row
        ? Number((row as { version: unknown }).version)
        : Number.NaN;
    if (Number.isSafeInteger(version)) versions.add(version);
  }
  return versions;
}

/** A log line per applied migration, so a run says what it did. */
export type MigrationLogger = (message: string) => void;

export type MigrationResult = {
  /** Migrations this run applied, in order. */
  applied: Migration[];
  /** Migrations that were already recorded and were therefore skipped. */
  skipped: Migration[];
};

/**
 * Applies every pending migration, one transaction each.
 *
 * The history row is inserted before `COMMIT`, so the version and the schema
 * change succeed or fail together. If anything fails, the transaction is
 * rolled back, the error names the file, and nothing is recorded.
 */
export async function runMigrations(
  client: MigrationClient,
  files: MigrationFile[],
  options: { log?: MigrationLogger } = {},
): Promise<MigrationResult> {
  const log = options.log ?? (() => {});
  const migrations = orderMigrations(files);

  await client.query(MIGRATION_HISTORY_SQL);
  const alreadyApplied = await readAppliedVersions(client);

  const applied: Migration[] = [];
  const skipped: Migration[] = [];

  for (const migration of migrations) {
    if (alreadyApplied.has(migration.version)) {
      skipped.push(migration);
      continue;
    }

    log(`Applying ${migration.fileName}`);

    try {
      await client.query("BEGIN");
      await client.query(migration.sql);
      await client.query(
        `INSERT INTO ${MIGRATION_HISTORY_TABLE} (version, name) VALUES ($1, $2)`,
        [migration.version, migration.name],
      );
      await client.query("COMMIT");
    } catch (error) {
      // A failed rollback must not hide the original failure; the transaction
      // is already unusable, and the connection is closed by the caller.
      await client.query("ROLLBACK").catch(() => {});
      const reason = error instanceof Error ? error.message : String(error);
      throw new MigrationError(
        `Migration ${migration.fileName} failed and was rolled back, so it is ` +
          `not recorded as applied. ${reason}`,
      );
    }

    applied.push(migration);
  }

  return { applied, skipped };
}
