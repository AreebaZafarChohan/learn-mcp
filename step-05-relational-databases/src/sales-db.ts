/**
 * Request-scoped, read-only access to the business database.
 *
 * Every tool call opens its own client with the factory in `db.ts`, starts a
 * transaction, marks that transaction read-only, runs the tool's fixed queries
 * and rolls back. There is no pool and no module-level client: step 06 adds
 * Hyperdrive, and until then one connection per call is the design.
 *
 * The read-only marker is the database's own guard, not a promise in a comment:
 * if a future edit ever put a write behind a tool, Postgres would refuse it with
 * SQLSTATE 25006 and change nothing.
 *
 * Errors are translated to short, safe messages in `databaseFailureMessage`.
 * The original error object is never returned to the caller: `pg` errors can
 * carry the statement, its parameters and the host.
 */

import type { Client } from "pg";
import { DatabaseConfigError, type DatabaseBindings } from "./db-config.ts";
import { createDatabaseClient } from "./db.ts";

/** The value shapes the read-only queries return. Every column is cast in SQL. */
export type SqlValue = string | number | boolean | null;

/** One result row, keyed by the aliases the fixed SQL declares. */
export type SqlRow = Record<string, SqlValue>;

/**
 * The narrow surface the read-only tools need.
 *
 * Production passes a wrapper over `pg.Client`. Tests pass a fake, which is why
 * this seam exists: it lets transaction control, result shaping and error
 * handling be tested without a database. A fake proves the code around the SQL,
 * never the SQL itself.
 */
export type Queryable = {
  query(sql: string, params?: unknown[]): Promise<{ rows: SqlRow[] }>;
};

/** The exact transaction control a read-only tool run uses. */
export const READ_ONLY_TRANSACTION = {
  begin: "BEGIN",
  readOnly: "SET TRANSACTION READ ONLY",
  rollback: "ROLLBACK",
} as const;

/**
 * Runs `run` inside one read-only transaction.
 *
 * The order is fixed: BEGIN, then SET TRANSACTION READ ONLY, then the tool's
 * queries, then ROLLBACK. Nothing is ever committed. If any step fails, the
 * transaction is rolled back and the error is rethrown, so a caller never sees a
 * successful result from a partial run. A failure of the final ROLLBACK also
 * rejects: the caller must not report success for a transaction whose end is
 * unknown.
 */
export async function runReadOnly<T>(
  queryable: Queryable,
  run: (queryable: Queryable) => Promise<T>,
): Promise<T> {
  await queryable.query(READ_ONLY_TRANSACTION.begin);

  try {
    await queryable.query(READ_ONLY_TRANSACTION.readOnly);
    const value = await run(queryable);
    await queryable.query(READ_ONLY_TRANSACTION.rollback);
    return value;
  } catch (error) {
    // The transaction is already unusable when the failure came from Postgres,
    // so a failed rollback must not hide the original error.
    await queryable.query(READ_ONLY_TRANSACTION.rollback).catch(() => undefined);
    throw error;
  }
}

/** Builds the production client. Injectable so the lifecycle can be tested. */
export type DatabaseClientFactory = (bindings: DatabaseBindings) => Client;

/**
 * Opens one client, runs `run` inside a read-only transaction, and closes it.
 *
 * `end()` runs in `finally`, so a failed connect, query or rollback still closes
 * the connection. A failure while closing is logged by shape only and does not
 * turn a completed read into an error: the read has already been rolled back and
 * no data changed.
 */
export async function withBusinessDatabase<T>(
  bindings: DatabaseBindings,
  run: (queryable: Queryable) => Promise<T>,
  createClient: DatabaseClientFactory = createDatabaseClient,
): Promise<T> {
  const client = createClient(bindings);
  const queryable: Queryable = {
    query: (sql, params) => client.query<SqlRow>(sql, params),
  };

  try {
    await client.connect();
    return await runReadOnly(queryable, run);
  } finally {
    await client.end().catch((error: unknown) => {
      console.error(
        "Business database client could not close cleanly",
        failureForLog(error),
      );
    });
  }
}

/** SQLSTATE values this server can explain without leaking the statement. */
const MESSAGES_BY_CODE: Record<string, string> = {
  "25006":
    "The business database refused the query because the transaction is " +
    "read-only. Nothing was changed. This is a server fault, not something to " +
    "retry.",
  "42501":
    "The server's database role is not allowed to read this data. Ask whoever " +
    "owns the database to check the role's permissions.",
  "42P01":
    "A table this tool needs is missing from the business database. Apply the " +
    "migrations with `npm run db:migrate`.",
  "3F000":
    "A schema this tool needs is missing from the business database. Apply the " +
    "migrations with `npm run db:migrate`.",
  "57014":
    "The query took too long and was cancelled. Try again; if it keeps " +
    "happening, ask a narrower question.",
  "53300":
    "The business database has no free connections right now. Try again " +
    "shortly.",
  "08000":
    "The connection to the business database failed. Try again shortly; if it " +
    "continues, the database may be unavailable.",
  "08001":
    "The connection to the business database failed. Try again shortly; if it " +
    "continues, the database may be unavailable.",
  "08003":
    "The connection to the business database was closed. Try again shortly.",
  "08006":
    "The connection to the business database failed. Try again shortly; if it " +
    "continues, the database may be unavailable.",
  ECONNREFUSED:
    "The business database could not be reached. Try again shortly; if it " +
    "continues, the database may be unavailable.",
  ENOTFOUND:
    "The business database could not be found. Check the database host in the " +
    "server's configuration.",
  ETIMEDOUT:
    "The business database did not answer in time. Try again shortly.",
  EAI_AGAIN:
    "The business database could not be resolved right now. Try again shortly.",
};

const GENERIC_MESSAGE =
  "The business database could not answer this request. Try again; if it " +
  "continues, check the server's database connection.";

type ErrorWithCode = { code?: unknown; name?: unknown };

/** Reads a string error code without trusting the rest of the value. */
function readCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as ErrorWithCode).code;
  return typeof code === "string" && code.trim() !== "" ? code : undefined;
}

/**
 * The only description of a failure that may be logged.
 *
 * It carries the error's class name and SQLSTATE (or Node socket code), never
 * the message, the statement, the parameters, the host or a stack trace.
 */
export function failureForLog(error: unknown): { name: string; code?: string } {
  const name = error instanceof Error ? error.name : "UnknownError";
  const code = readCode(error);
  return code === undefined ? { name } : { name, code };
}

/**
 * Turns any failure into a short message that is safe to return to the model.
 *
 * A configuration error is passed through because `db-config.ts` already writes
 * an operator-facing explanation that never contains the value. Every other
 * error is matched by code only: its message is deliberately discarded.
 */
export function databaseFailureMessage(error: unknown): string {
  if (error instanceof DatabaseConfigError) return error.message;

  const code = readCode(error);
  if (code !== undefined) {
    const known = MESSAGES_BY_CODE[code];
    if (known !== undefined) return known;
  }

  return GENERIC_MESSAGE;
}
