/**
 * `forTenant`: the one way a tool reaches the business database.
 *
 * It turns the verified request's tenant into a database transaction with the
 * company set for row-level security, then runs the tool's queries inside it.
 * The company is read only from `TenantContext.orgId`, which `server.ts` got
 * from `tenantFromAuthInfo` after the token and membership checks; no tool
 * argument reaches this function.
 *
 * The connection is chosen by the tenant router from the trusted routing
 * record that `resolveTenant` read for this request. Tools never see the tier:
 * they get the same transaction whichever database serves their company. A
 * missing record or an unconfigured binding refuses the call; nothing falls
 * back to the shared database.
 *
 * The client is closed by `withBusinessClient` in `finally`. Read tools pass
 * `readOnly: true`, which keeps the database's own guard against a write.
 */

import { env } from "cloudflare:workers";
import type { TenantContext } from "./identity.ts";
import {
  routeTenantDatabase,
  type TenantHyperdriveEnv,
} from "./tenant-router.ts";
import {
  runForTenant,
  withBusinessClient,
  type DatabaseClientFactory,
  type Queryable,
} from "./sales-db.ts";

/**
 * The part of a tenant context `forTenant` needs: which company and where its
 * database lives. A background consumer builds this from its message envelope
 * and the company's trusted routing record, while tools pass their full
 * verified `TenantContext`.
 */
export type TenantDatabaseContext = Pick<TenantContext, "orgId" | "routing"> & {
  /** Accepted for callers holding a full context; routing alone picks the database. */
  tier?: TenantContext["tier"];
};

/** Options for `forTenant`; the defaults are the production behavior. */
export type ForTenantOptions = {
  /** Run in a read-only transaction. Use it for every read-only tool. */
  readOnly?: boolean;
  /** Injectable for tests; production reads the Worker's `env`. */
  bindings?: TenantHyperdriveEnv;
  /** Injectable for tests; production builds a `pg` client. */
  createClient?: DatabaseClientFactory;
};

/**
 * Runs `run` in one transaction scoped to `ctx.orgId`, on the database the
 * router selects for this company.
 *
 * The transaction is the unit that owns the tenant setting: BEGIN, the
 * parameterized `set_config('app.tenant_id', $1, true)`, the tool's queries,
 * then COMMIT (or ROLLBACK on any failure). Because the setting is
 * transaction-local, a pooled connection that serves the next request cannot
 * inherit this company.
 */
export async function forTenant<T>(
  ctx: TenantDatabaseContext,
  run: (queryable: Queryable) => Promise<T>,
  options: ForTenantOptions = {},
): Promise<T> {
  const bindings: TenantHyperdriveEnv = options.bindings ?? env;

  const routed = routeTenantDatabase(ctx, ctx.routing, {
    shared: bindings.HYPERDRIVE,
    enterprise: bindings.ENTERPRISE_HYPERDRIVE,
  });

  return withBusinessClient(
    routed,
    (queryable) =>
      runForTenant(queryable, ctx.orgId, run, {
        readOnly: options.readOnly,
      }),
    options.createClient,
  );
}
