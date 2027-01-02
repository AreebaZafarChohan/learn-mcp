/**
 * Request-scoped access to the business database.
 *
 * Read tools open their own client with the factory in `db.ts`, using the
 * connection string Hyperdrive gives the Worker, start a transaction, mark
 * that transaction read-only, run the tool's fixed queries and roll back.
 * Write tools use the same client path but commit, and every business tool
 * sets its company first with `set_config('app.tenant_id', $1, true)` so
 * row-level security can filter its rows. There is no module-level client:
 * Hyperdrive owns the pool of connections, and each request gets its own
 * client from it.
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
import {
  ConnectorRoleError,
  assertConnectorRoleDoesNotBypassRls,
} from "./connector-role.ts";
import {
  DatabaseConfigError,
  readDatabaseUrl,
  type DatabaseBindings,
} from "./db-config.ts";
import { createDatabaseClient } from "./db.ts";
import type { RoutedTenantDatabase } from "./tenant-router.ts";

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

/** The exact transaction control a write tool run uses. */
export const WRITE_TRANSACTION = {
  begin: "BEGIN",
  commit: "COMMIT",
  rollback: "ROLLBACK",
} as const;

/**
 * Sets the company for the current transaction.
 *
 * `$1` is the company from the verified tenant context, and the third argument
 * is always `true`: the setting is local to the transaction, so it ends at
 * COMMIT or ROLLBACK and a pooled connection never carries it to the next
 * request. Row-level security policies read it with
 * `current_setting('app.tenant_id', true)`.
 */
export const TENANT_SETTING_SQL = "SELECT set_config('app.tenant_id', $1, true)";

/**
 * Runs `run` inside one write transaction.
 *
 * BEGIN, the tool's statements, then COMMIT: every statement succeeds or none
 * is saved. On any failure (a tool error, a constraint, a dropped connection)
 * the transaction is rolled back and the error is rethrown, so a caller never
 * sees a successful result from a partial run and never a half-written order.
 *
 * If COMMIT itself fails, the transaction is rolled back and the error is
 * rethrown: the caller must not report success for a transaction whose end is
 * unknown. A failed ROLLBACK is swallowed so it cannot hide the original error.
 */
export async function runInTransaction<T>(
  queryable: Queryable,
  run: (queryable: Queryable) => Promise<T>,
): Promise<T> {
  await queryable.query(WRITE_TRANSACTION.begin);

  try {
    const value = await run(queryable);
    await queryable.query(WRITE_TRANSACTION.commit);
    return value;
  } catch (error) {
    await queryable.query(WRITE_TRANSACTION.rollback).catch(() => undefined);
    throw error;
  }
}

/** Options for one tenant-scoped transaction. */
export type TenantTransactionOptions = {
  /** Marks the transaction read-only, so a write behind a read tool fails. */
  readOnly?: boolean;
};

/**
 * Runs `run` in one transaction whose company context is set first.
 *
 * `orgId` must come from the verified tenant context, never from tool input.
 * The sequence is fixed: BEGIN, an optional SET TRANSACTION READ ONLY (which
 * must come before any query), the parameterized tenant setting, the tool's
 * queries, then COMMIT. On any failure the transaction is rolled back and the
 * error is rethrown.
 *
 * Row-level security policies compare `org_id` with this setting. A missing
 * setting is NULL, so a query outside this wrapper sees no rows and writes
 * nothing; the wrapper is what makes the company's own rows reachable.
 */
export async function runForTenant<T>(
  queryable: Queryable,
  orgId: string,
  run: (queryable: Queryable) => Promise<T>,
  options: TenantTransactionOptions = {},
): Promise<T> {
  return runInTransaction(queryable, async (transaction) => {
    if (options.readOnly === true) {
      await transaction.query(READ_ONLY_TRANSACTION.readOnly);
    }

    await transaction.query(TENANT_SETTING_SQL, [orgId]);
    return run(transaction);
  });
}

/** Builds the production client. Injectable so the lifecycle can be tested. */
export type DatabaseClientFactory = (bindings: DatabaseBindings) => Client;

/** The production factory: Hyperdrive's connection string, then one client. */
function createClientForBindings(bindings: DatabaseBindings): Client {
  return createDatabaseClient(readDatabaseUrl(bindings));
}

/**
 * Opens one client for an already-routed tenant database, runs `work` on it,
 * and closes it.
 *
 * The first parameter is the router's result, not raw bindings: only
 * `routeTenantDatabase` produces that shape, so a caller cannot pass a bare
 * `env.HYPERDRIVE` (the shared binding) for an enterprise company by accident.
 *
 * `end()` runs in `finally`, so a failed connect, query or rollback still closes
 * the connection. A failure while closing is logged by shape only and does not
 * turn completed work into an error: the caller's transaction has already
 * ended and nothing is left half done.
 */
export async function withBusinessClient<T>(
  routed: RoutedTenantDatabase,
  work: (queryable: Queryable) => Promise<T>,
  createClient: DatabaseClientFactory = createClientForBindings,
): Promise<T> {
  const client = createClient({ HYPERDRIVE: routed.hyperdrive });
  const queryable: Queryable = {
    query: (sql, params) => client.query<SqlRow>(sql, params),
  };

  try {
    await client.connect();
    // Fail closed before any business query: a role that can bypass row-level
    // security would make the policies and the tenant filter meaningless.
    await assertConnectorRoleDoesNotBypassRls(queryable);
    return await work(queryable);
  } finally {
    await client.end().catch((error: unknown) => {
      console.error(
        "Business database client could not close cleanly",
        failureForLog(error),
      );
    });
  }
}

/**
 * Opens one client, runs `run` inside a read-only transaction, and closes it.
 *
 * Read-only is the database's own guard: a write behind a read tool is refused
 * by Postgres, not just by convention.
 */
export async function withBusinessDatabase<T>(
  routed: RoutedTenantDatabase,
  run: (queryable: Queryable) => Promise<T>,
  createClient: DatabaseClientFactory = createClientForBindings,
): Promise<T> {
  return withBusinessClient(
    routed,
    (queryable) => runReadOnly(queryable, run),
    createClient,
  );
}

/**
 * Opens one client, runs `run` inside one write transaction, and closes it.
 *
 * It is the write counterpart of `withBusinessDatabase`, kept separate so the
 * read path can never accidentally gain a COMMIT.
 */
export async function withWritableBusinessDatabase<T>(
  routed: RoutedTenantDatabase,
  run: (queryable: Queryable) => Promise<T>,
  createClient: DatabaseClientFactory = createClientForBindings,
): Promise<T> {
  return withBusinessClient(
    routed,
    (queryable) => runInTransaction(queryable, run),
    createClient,
  );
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
  // Write failures. The code is explained; the statement, its parameters and
  // the driver's message are never returned.
  "23505":
    "A record with those values already exists, so nothing was saved. Check " +
    "the order and try again.",
  "23503":
    "A record this order refers to does not exist in your company, so " +
    "nothing was saved.",
  "23514":
    "The database refused a value in this order (for example a quantity or " +
    "price outside its allowed range), so nothing was saved.",
  "22001":
    "A value is too long for the database, so nothing was saved. Shorten it " +
    "and try again.",
  "40001":
    "Another request changed the same data at the same time, so nothing was " +
    "saved. Try again.",
  "40P01":
    "The request hit a database lock conflict, so nothing was saved. Try " +
    "again.",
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

  if (error instanceof ConnectorRoleError) {
    return (
      "The server's database connection is not safe for tenant isolation, " +
      "so the request was refused. Ask whoever owns the database to check " +
      "the connector role's row-level security settings."
    );
  }

  const code = readCode(error);
  if (code !== undefined) {
    const known = MESSAGES_BY_CODE[code];
    if (known !== undefined) return known;
  }

  return GENERIC_MESSAGE;
}
