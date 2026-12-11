/**
 * Applies the numbered SQL files in `db/migrations/` to the business database.
 *
 * Run it with `npm run db:migrate` from this step's folder. It reads the
 * connection string from `DATABASE_URL` (the process environment), and for
 * local runs falls back to the git-ignored `.dev.vars` file that Wrangler also
 * uses. The value is never printed.
 *
 * This is deliberately a small, local script rather than a migration
 * framework: `src/migrations.ts` holds the rules, and this file only does the
 * I/O (reading files and connecting). The Worker never runs it, so a
 * migration cannot be triggered by a request.
 *
 * Node runs this TypeScript directly (Node 23.6 and later strip types), which
 * is why the imports below end in `.ts`; no build step is needed.
 */

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabaseClient } from "../src/db.ts";
import {
  runMigrations,
  type MigrationFile,
} from "../src/migrations.ts";
import { loadDevVars } from "./dev-vars.ts";

const MIGRATIONS_DIRECTORY = fileURLToPath(
  new URL("../db/migrations/", import.meta.url).href,
);

/** Reads every `.sql` file, leaving ordering and validation to the runner. */
async function readMigrationFiles(): Promise<MigrationFile[]> {
  const entries = await readdir(MIGRATIONS_DIRECTORY, { withFileTypes: true });
  const files: MigrationFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".sql")) continue;
    files.push({
      fileName: entry.name,
      sql: await readFile(join(MIGRATIONS_DIRECTORY, entry.name), "utf8"),
    });
  }

  return files;
}

async function main(): Promise<void> {
  await loadDevVars();

  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    console.error(
      "DATABASE_URL is not set. For local runs add your Neon connection " +
        "string to step-05-relational-databases/.dev.vars; for deployment " +
        "use `wrangler secret put DATABASE_URL`. Nothing was changed.",
    );
    process.exitCode = 1;
    return;
  }

  const files = await readMigrationFiles();
  const client = createDatabaseClient({ DATABASE_URL: databaseUrl });

  try {
    await client.connect();

    // Identify the target without printing anything secret: the database name
    // and role are enough to confirm the intended Neon branch.
    const identity = await client.query<{ database: string; role: string }>(
      "SELECT current_database() AS database, current_user AS role",
    );
    const target = identity.rows[0];
    if (target !== undefined) {
      console.log(
        `Connected to database "${target.database}" as "${target.role}".`,
      );
    }

    const { applied, skipped } = await runMigrations(
      {
        query: (sql, params) => client.query(sql, params),
      },
      files,
      { log: (message) => console.log(message) },
    );

    console.log(
      `Applied ${applied.length} migration(s); skipped ${skipped.length} ` +
        "already applied.",
    );
  } catch (error) {
    // Only the message is printed. It never contains the connection string,
    // and `runMigrations` has already rolled back the failed migration.
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Migration run failed: ${reason}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

await main();
