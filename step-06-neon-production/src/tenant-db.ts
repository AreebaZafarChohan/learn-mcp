/**
 * `forTenant`: the one way a tool reaches the business database.
 *
 * It turns the verified request's tenant into a database transaction with the
 * company set for row-level security, then runs the tool's queries inside it.
 * The company is read only from `TenantContext.orgId`, which `server.ts` got
 * from `tenantFromAuthInfo` after the token and membership checks; no tool
 * argument reaches this function.
 *
 * The connection comes from the existing Hyperdrive binding, and the client is
 * closed by `withWritableBusinessDatabase` in `finally`. Read tools pass
 * `readOnly: true`, which keeps the database's own guard against a write.
 */

import { env } from "cloudflare:workers";
import type { DatabaseBindings } from "./db-config.ts";
import type { TenantContext } from "./identity.ts";
import {
  runForTenant,
  withBusinessClient,
  type DatabaseClientFactory,
  type Queryable,
} from "./sales-db.ts";

/** Options for `forTenant`; the defaults are the production behavior. */
export type ForTenantOptions = {
  /** Run in a read-only transaction. Use it for every read-only tool. */
  readOnly?: boolean;
  /** Injectable for tests; production reads the Worker's `env`. */
  bindings?: DatabaseBindings;
  /** Injectable for tests; production builds a `pg` client. */
  createClient?: DatabaseClientFactory;
};

/**
 * Runs `run` in one transaction scoped to `ctx.orgId`.
 *
 * The transaction is the unit that owns the tenant setting: BEGIN, the
 * parameterized `set_config('app.tenant_id', $1, true)`, the tool's queries,
 * then COMMIT (or ROLLBACK on any failure). Because the setting is
 * transaction-local, a pooled connection that serves the next request cannot
 * inherit this company.
 */
export function forTenant<T>(
  ctx: TenantContext,
  run: (queryable: Queryable) => Promise<T>,
  options: ForTenantOptions = {},
): Promise<T> {
  return withBusinessClient(
    options.bindings ?? env,
    (queryable) =>
      runForTenant(queryable, ctx.orgId, run, {
        readOnly: options.readOnly,
      }),
    options.createClient,
  );
}
