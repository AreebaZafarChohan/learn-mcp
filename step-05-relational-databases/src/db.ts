/**
 * The PostgreSQL client for the business database.
 *
 * Step 05 uses node-postgres (`pg`) directly, one client per request. Step 06
 * adds Hyperdrive in front of Neon; until then the connection string comes
 * straight from `DATABASE_URL`.
 *
 * In the Worker, `pg` must reach Neon through the Cloudflare Sockets API. The
 * `pg` package does that itself: when it detects the Workers runtime it uses
 * its `pg-cloudflare` socket, and Wrangler resolves the `workerd` export
 * condition. Nothing here imports `cloudflare:sockets` by hand, and no
 * `nodejs_compat` flag is needed because Node compatibility is on by default.
 *
 * Every client gets an `error` listener. A dropped connection then arrives as
 * a logged event instead of an unhandled error that fails the whole request.
 * Only the error's code and message are logged: never the connection string,
 * a query's parameters or a row of customer data.
 */

import { Client } from "pg";
import {
  readDatabaseUrl,
  type DatabaseBindings,
} from "./db-config.ts";

/** An error from `pg` carries a PostgreSQL SQLSTATE code in `code`. */
type PostgresError = Error & { code?: string };

/**
 * Builds one client, with its error listener attached.
 *
 * The caller owns the client and must `end()` it. `connectionTimeoutMillis`
 * bounds a hung connection attempt; it does not cap query time, because a
 * migration may legitimately take longer than a request.
 */
export function createDatabaseClient(bindings: DatabaseBindings): Client {
  const client = new Client({
    connectionString: readDatabaseUrl(bindings),
    // Identifies this step's connections in Neon's monitoring, and makes a
    // stray connection from an earlier step easy to spot.
    application_name: "learn-mcp-step-05",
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
