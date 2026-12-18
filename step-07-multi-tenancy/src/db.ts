/**
 * The PostgreSQL client for the business database.
 *
 * The Worker reaches Neon through Cloudflare Hyperdrive: the connection
 * string comes from the HYPERDRIVE binding (and, locally, from the binding's
 * dev connection string). Only the migration and seed scripts pass an
 * owner-role connection string here, read from DATABASE_URL.
 *
 * In the Worker, `pg` must reach the database through the Cloudflare Sockets
 * API. The `pg` package does that itself: when it detects the Workers runtime
 * it uses its `pg-cloudflare` socket, and the build resolves the `workerd`
 * export condition. Nothing here imports `cloudflare:sockets` by hand, and no
 * `nodejs_compat` flag is needed because Node compatibility is on by default.
 *
 * Every client gets an `error` listener. A dropped connection then arrives as
 * a logged event instead of an unhandled error that fails the whole request.
 * Only the error's code and message are logged: never the connection string,
 * a query's parameters or a row of customer data.
 */

import { Client } from "pg";

/** An error from `pg` carries a PostgreSQL SQLSTATE code in `code`. */
type PostgresError = Error & { code?: string };

/**
 * Builds one client, with its error listener attached.
 *
 * The caller owns the client and must `end()` it. `connectionTimeoutMillis`
 * bounds a hung connection attempt; it does not cap query time, because a
 * migration may legitimately take longer than a request.
 */
export function createDatabaseClient(connectionString: string): Client {
  const client = new Client({
    connectionString,
    // Identifies this step's connections in Neon's monitoring, and makes a
    // stray connection from an earlier step easy to spot.
    application_name: "learn-mcp-step-07",
    connectionTimeoutMillis: 10_000,
  });

  client.on("error", (error: PostgresError) => {
    console.error("PostgreSQL connection error", {
      code: error.code ?? "unknown",
      message: error.message,
    });
  });

  return client;
}
