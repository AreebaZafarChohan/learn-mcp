/**
 * The routing table's reader and the symbolic database router.
 *
 * The routing record lives in D1 (`migrations/0004_tenants.sql`). It holds a
 * company ID, a tier and a SYMBOLIC binding name; it never holds a URL,
 * hostname, password or connection string. The Hyperdrive bindings, which do
 * hold the credentials, are supplied by the Worker's configuration.
 *
 * Everything here takes the verified `TenantContext` (or its company ID) that
 * `mcp-auth.ts` built from the token after checking membership. No function
 * accepts tool arguments, and a routing record that names another company is
 * refused rather than followed.
 *
 * Fail-closed is the rule: a missing record, an unknown tier, a mismatched
 * tier and binding, an unknown binding name or an unconfigured binding all
 * raise `TenantRoutingError`/`TenantTierError`. There is no fallback to the
 * shared database.
 */

import {
  bindingForTier,
  parseTenantTier,
  type TenantContext,
  type TenantTier,
} from "./identity.ts";
import type { TenantTierSource } from "./tenancy.ts";

// The symbolic names live beside the tier that defines them; they are
// re-exported here because the router is their public surface.
export {
  ENTERPRISE_DATABASE_BINDING,
  SHARED_DATABASE_BINDING,
} from "./identity.ts";

// ---------------------------------------------------------------------------
// The routing record
// ---------------------------------------------------------------------------

/** One company's routing row. No credential is part of it. */
export type TenantRoutingRecord = {
  readonly orgId: string;
  readonly tier: TenantTier;
  readonly databaseBinding: string;
};

/** A routing problem. Messages are safe: no company data, SQL or connection. */
export class TenantRoutingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantRoutingError";
  }
}

/**
 * Reads one company's routing row by its verified company ID.
 *
 * It is parameterized (`?`), never interpolated, and runs on every call: there
 * is no in-memory cache, so a tier change is seen on the next request. The
 * caller's D1 binding must serve these reads from the primary database; read
 * replication is a per-database setting that this code cannot prove.
 *
 * A row that exists but is malformed (unknown tier, empty binding, mismatched
 * ID) raises rather than being skipped, so bad metadata stops the request.
 */
export const TENANT_ROUTING_SQL =
  "SELECT org_id AS orgId, tier, database_binding AS databaseBinding " +
  "FROM tenants WHERE org_id = ? LIMIT 1";

export async function readTenantRoutingRecord(
  db: D1Database,
  orgId: string,
): Promise<TenantRoutingRecord | null> {
  if (typeof orgId !== "string" || orgId.trim() === "") {
    throw new TenantRoutingError(
      "The company ID is missing, so its database cannot be chosen.",
    );
  }

  let row: {
    orgId?: unknown;
    tier?: unknown;
    databaseBinding?: unknown;
  } | null;

  try {
    row = await db
      .prepare(TENANT_ROUTING_SQL)
      .bind(orgId)
      .first<{
        orgId?: unknown;
        tier?: unknown;
        databaseBinding?: unknown;
      }>();
  } catch {
    // The database error is deliberately dropped: it can carry SQL text, a
    // parameter or a host.
    throw new TenantRoutingError(
      "The company's database routing could not be read, so the request was refused.",
    );
  }

  if (row === null) return null;

  const recordOrgId =
    typeof row.orgId === "string" && row.orgId.trim() !== ""
      ? row.orgId
      : undefined;
  const tier = parseTenantTier(row.tier);
  const databaseBinding =
    typeof row.databaseBinding === "string"
      ? row.databaseBinding.trim()
      : undefined;

  if (
    recordOrgId === undefined ||
    tier === undefined ||
    databaseBinding === undefined ||
    databaseBinding === ""
  ) {
    throw new TenantRoutingError(
      "The company's database routing record is invalid, so the request was refused.",
    );
  }

  return { orgId: recordOrgId, tier, databaseBinding };
}

/**
 * The production-facing tier source, backed by D1.
 *
 * It reads the routing row on every call. A missing row returns `null`, and
 * `resolveTenantTier` refuses that: a company without routing metadata is
 * never treated as shared. A D1 failure propagates and is also refused there.
 *
 * INTEGRATION POINT: the request path still resolves no tier (the context's
 * tier is `null`). The router prompt connects this source after
 * `resolveTenant` in `mcp-auth.ts`, once routing records can exist.
 */
export function d1TenantTierSource(db: D1Database): TenantTierSource {
  return async (orgId) => {
    const record = await readTenantRoutingRecord(db, orgId);
    return record?.tier ?? null;
  };
}

// ---------------------------------------------------------------------------
// The router
// ---------------------------------------------------------------------------

/**
 * The Hyperdrive bindings a deployment may route to.
 *
 * Both are optional so a missing binding is a clear refusal at run time, not a
 * crash while the module loads. They hold credentials supplied by Cloudflare;
 * nothing here reads or returns those credentials.
 */
export type TenantDatabaseBindings = {
  readonly shared?: Hyperdrive;
  readonly enterprise?: Hyperdrive;
};

/**
 * The Hyperdrive bindings as the Worker's environment names them.
 *
 * `ENTERPRISE_HYPERDRIVE` is optional because no enterprise resource exists
 * yet (no ID is invented). An enterprise request without it is refused, never
 * served by the shared binding.
 */
export type TenantHyperdriveEnv = {
  readonly HYPERDRIVE?: Hyperdrive;
  readonly ENTERPRISE_HYPERDRIVE?: Hyperdrive;
};

/** The chosen connection. The binding name is safe to log; the binding is not. */
export type RoutedTenantDatabase = {
  readonly bindingName: string;
  readonly hyperdrive: Hyperdrive;
};

/**
 * Chooses the database connection for one verified company.
 *
 * `ctx` must be the request's verified tenant context and `record` the row
 * read for that same company. The checks, in order:
 *
 * 1. The company ID is present.
 * 2. A routing record exists (a missing one is refused, never defaulted).
 * 3. The record belongs to this company.
 * 4. The tier is one this server knows.
 * 5. The tier and the symbolic binding agree (shared -> SHARED_DB,
 *    enterprise -> ENTERPRISE_DB).
 * 6. That binding is configured.
 *
 * An enterprise company therefore can never fall back to the shared binding:
 * its only allowed binding is the enterprise one, and a missing one refuses.
 */
export function routeTenantDatabase(
  ctx: Pick<TenantContext, "orgId">,
  record: TenantRoutingRecord | null,
  bindings: TenantDatabaseBindings,
): RoutedTenantDatabase {
  const orgId = ctx?.orgId;
  if (typeof orgId !== "string" || orgId.trim() === "") {
    throw new TenantRoutingError(
      "The company ID is missing, so its database cannot be chosen.",
    );
  }

  if (record === null) {
    throw new TenantRoutingError(
      "The company has no database routing record, so the request was refused.",
    );
  }

  if (record.orgId !== orgId) {
    throw new TenantRoutingError(
      "The routing record does not belong to this company, so the request was refused.",
    );
  }

  const tier = parseTenantTier(record.tier);
  if (tier === undefined) {
    throw new TenantRoutingError(
      "The company's routing record has an unknown tier, so the request was refused.",
    );
  }

  const bindingName = record.databaseBinding;
  if (bindingName !== bindingForTier(tier)) {
    throw new TenantRoutingError(
      "The company's tier and database binding do not agree, so the request was refused.",
    );
  }

  const hyperdrive =
    tier === "shared" ? bindings.shared : bindings.enterprise;

  if (hyperdrive === undefined) {
    throw new TenantRoutingError(
      "The database binding for this company is not configured, so the request was refused.",
    );
  }

  return { bindingName, hyperdrive };
}
