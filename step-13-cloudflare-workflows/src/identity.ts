/**
 * Verified identity and tenant resolution.
 *
 * This module is the only place that turns an access token's claims into a
 * company and role. It reads from D1 on every call, so removal from a company
 * or a role change takes effect on the next request rather than when the token
 * happens to expire. Nothing here caches, and there is no fallback company: a
 * claim that cannot be proven against the database fails closed.
 */

import type { AuthInfo } from "@modelcontextprotocol/server";
import { ORG_ID_CLAIM } from "./auth";
import type { TenantRoutingRecord } from "./tenant-router.ts";

/** The roles the organization plugin creates. Anything else is refused. */
export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

/**
 * The isolation tiers a company can be on.
 *
 * `shared` uses the shared Neon database with row-level security;
 * `enterprise` uses its own database behind its own Hyperdrive configuration.
 * The tier is tenant metadata: it comes from the server's trusted tenant
 * record, never from a token claim or a tool argument.
 */
export const TENANT_TIERS = ["shared", "enterprise"] as const;
export type TenantTier = (typeof TENANT_TIERS)[number];

/** Reads a tier only when it is one this server understands. */
export function parseTenantTier(value: unknown): TenantTier | undefined {
  return typeof value === "string" &&
    (TENANT_TIERS as readonly string[]).includes(value)
    ? (value as TenantTier)
    : undefined;
}

/**
 * The symbolic routing names a tenant's database may use.
 *
 * They are identifiers, not credentials: the Worker's configuration maps each
 * one to a Hyperdrive resource, and Hyperdrive holds the credential.
 */
export const SHARED_DATABASE_BINDING = "SHARED_DB";
export const ENTERPRISE_DATABASE_BINDING = "ENTERPRISE_DB";

/** The one binding each tier is allowed to use. */
export function bindingForTier(tier: TenantTier): string {
  return tier === "shared" ? SHARED_DATABASE_BINDING : ENTERPRISE_DATABASE_BINDING;
}

/** The identity claims this server acts on, after the signature is verified. */
export type VerifiedIdentity = {
  userId: string;
  clientId: string;
  orgId: string;
  scopes: string[];
};

/** A request's company, user, role and client, all proven for this request. */
export type TenantContext = VerifiedIdentity & {
  role: Role;
  /**
   * The company's isolation tier, from trusted tenant metadata.
   *
   * `null` means "not resolved yet". `resolveTenant` fills it from the D1
   * routing record; a context built by hand may leave it null. Every consumer
   * that depends on the tier must call `requireTier`, which refuses `null`
   * rather than defaulting to `shared`.
   */
  tier: TenantTier | null;
  /**
   * The trusted routing record read for this request, or `null` when the
   * context was built without one. It holds only a symbolic binding name,
   * never a credential, and is read by `forTenant` through the router.
   */
  routing: TenantRoutingRecord | null;
};

/** Why a request has no usable company. Each maps to one HTTP status. */
export type IdentityFailure =
  | "missing_identity"
  | "missing_org_claim"
  | "not_a_member"
  | "unknown_role"
  | "unknown_tenant"
  | "database_unavailable";

const STATUS_BY_FAILURE: Record<IdentityFailure, 401 | 403 | 503> = {
  missing_identity: 401,
  missing_org_claim: 401,
  not_a_member: 403,
  unknown_role: 403,
  unknown_tenant: 403,
  database_unavailable: 503,
};

/**
 * A refusal to act for a user or company.
 *
 * `message` is safe to log and is never sent to the caller: responses carry
 * only `reason`, so a token's contents, SQL text or a stack trace cannot leak.
 */
export class IdentityError extends Error {
  readonly reason: IdentityFailure;
  readonly status: 401 | 403 | 503;

  constructor(
    reason: IdentityFailure,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "IdentityError";
    this.reason = reason;
    this.status = STATUS_BY_FAILURE[reason];
  }
}

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.trim() === "" ? undefined : value;
}

/** Reads a role only when it is one this server understands. */
export function parseRole(value: unknown): Role | undefined {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
    ? (value as Role)
    : undefined;
}

const readRole = parseRole;

/**
 * Which roles may start or continue an order import.
 *
 * All three company roles may create orders (as they can with create_order),
 * so all three may import them. The check still runs in the consumer before
 * any write: a removed member has no role at all, and an unknown role is not
 * one this server grants.
 */
export function canImportOrders(role: Role): boolean {
  return role === "owner" || role === "admin" || role === "member";
}

/**
 * Reads a user's current role in one company straight from D1.
 *
 * Returns null when the user is not a member (or was removed). A D1 failure
 * throws so background work can retry rather than guess that access was lost.
 * Background handlers call this right before writing, because a role captured
 * when a job started may be stale.
 */
export async function readMemberRole(
  db: D1Database,
  orgId: string,
  userId: string,
): Promise<{ role: string } | null> {
  const row = await db
    .prepare(
      "SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1",
    )
    .bind(orgId, userId)
    .first<{ role: unknown }>();

  if (row === null) return null;
  return { role: typeof row.role === "string" ? row.role : "" };
}

/**
 * Validates the claims of an already-verified token.
 *
 * Signature, issuer, audience and expiry were checked by the request guard.
 * This function only decides whether the claims name a user, a client and a
 * company; it never trusts a company supplied anywhere else.
 */
export function identityFromClaims(
  claims: Record<string, unknown>,
): VerifiedIdentity {
  const userId = readNonEmptyString(claims.sub);
  if (userId === undefined) {
    throw new IdentityError(
      "missing_identity",
      "The access token has no subject.",
    );
  }

  // The provider sets `azp`. `client_id` is accepted only as the same value
  // for tokens that predate `azp`; a different value is a contradiction and is
  // refused rather than resolved by guessing.
  const azp = readNonEmptyString(claims.azp);
  const clientIdClaim = readNonEmptyString(claims.client_id);
  if (azp !== undefined && clientIdClaim !== undefined && azp !== clientIdClaim) {
    throw new IdentityError(
      "missing_identity",
      "The access token names two different clients.",
    );
  }
  const clientId = azp ?? clientIdClaim;
  if (clientId === undefined) {
    throw new IdentityError(
      "missing_identity",
      "The access token has no authorized party.",
    );
  }

  const orgId = readNonEmptyString(claims[ORG_ID_CLAIM]);
  if (orgId === undefined) {
    throw new IdentityError(
      "missing_org_claim",
      "The access token has no company claim.",
    );
  }

  // Scopes are identity metadata, not authority: company data is reached
  // through the tenant layer. A malformed `scope` claim yields no scopes.
  const scopes =
    typeof claims.scope === "string"
      ? claims.scope.split(/\s+/).filter((scope) => scope !== "")
      : [];

  return { userId, clientId, orgId, scopes };
}

/**
 * Reads the tenant routing record for one verified company.
 *
 * `mcp-auth.ts` supplies the D1-backed reader; tests supply fakes.
 */
export type TenantRoutingReader = (
  orgId: string,
) => Promise<TenantRoutingRecord | null>;

/**
 * Proves the identity is still a member of the claimed company, reads the
 * role from D1, and resolves the company's trusted routing record. Membership,
 * role and routing are re-checked on every request, so a user removed or
 * demoted after their token was issued loses access on the next call.
 *
 * The routing record is read with a parameterized, non-session D1 query from
 * the verified company ID only. A missing record, one for another company, or
 * a read failure refuses the request; nothing falls back to `shared`.
 */
export async function resolveTenant(
  db: D1Database,
  identity: VerifiedIdentity,
  readRouting: TenantRoutingReader,
): Promise<TenantContext> {
  let row: { role: unknown } | null;
  try {
    row = await db
      .prepare(
        "SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1",
      )
      .bind(identity.orgId, identity.userId)
      .first<{ role: unknown }>();
  } catch (error) {
    throw new IdentityError(
      "database_unavailable",
      "Could not verify the caller's company membership.",
      { cause: error },
    );
  }

  if (row === null) {
    throw new IdentityError(
      "not_a_member",
      "The caller is not a member of the claimed company.",
    );
  }

  const role = readRole(row.role);
  if (role === undefined) {
    throw new IdentityError(
      "unknown_role",
      "The caller's role in the claimed company is not one this server knows.",
    );
  }

  let routing: TenantRoutingRecord | null;
  try {
    routing = await readRouting(identity.orgId);
  } catch (error) {
    throw new IdentityError(
      "database_unavailable",
      "Could not verify the caller's company routing.",
      { cause: error },
    );
  }

  // A record that names another company is never followed, even though the
  // parameterized lookup should already make it impossible.
  if (routing === null || routing.orgId !== identity.orgId) {
    throw new IdentityError(
      "unknown_tenant",
      "The caller's company has no usable routing record.",
    );
  }

  return { ...identity, role, tier: routing.tier, routing };
}

/** Owner and admin may read the company's member list; member may not. */
export function canManageMembers(role: Role): boolean {
  return role === "owner" || role === "admin";
}

/**
 * The stable key for one proven company and user.
 *
 * It is used for the KV prefix and for the per-tenant MCP handler: a handler
 * built for one key never serves a request or publishes a notification for
 * another. The company comes first so an operator can audit or delete one
 * company's data at a glance.
 */
export function tenantKey(
  tenant: Pick<TenantContext, "orgId" | "userId">,
): string {
  return `org:${tenant.orgId}:user:${tenant.userId}`;
}

/**
 * The `extra` field the tenant context travels in, inside one request.
 */
export const TENANT_EXTRA_KEY = "tenant";

/**
 * Attaches a proven tenant to the request's auth info.
 *
 * `authInfo` is the SDK's per-request channel to `createServer`. Its `extra`
 * field is set here, after verification, and is never read from a header or
 * tool argument, so a caller cannot supply it.
 */
export function withTenant(
  authInfo: AuthInfo,
  tenant: TenantContext,
): AuthInfo {
  return {
    ...authInfo,
    extra: { ...(authInfo.extra ?? {}), [TENANT_EXTRA_KEY]: tenant },
  };
}

/**
 * Reads the tenant the factory receives.
 *
 * This is the last gate before a tool runs, so a missing or malformed value
 * fails closed with the same typed refusal the token path uses. Nothing in the
 * value is echoed back: the response carries only `missing_identity`, and the
 * internal message is safe to log.
 */
export function tenantFromAuthInfo(authInfo: AuthInfo | undefined): TenantContext {
  const value = authInfo?.extra?.[TENANT_EXTRA_KEY];
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new IdentityError(
      "missing_identity",
      "No verified tenant context was attached to this request.",
    );
  }

  const record = value as Record<string, unknown>;
  const userId = readNonEmptyString(record.userId);
  const orgId = readNonEmptyString(record.orgId);
  const clientId = readNonEmptyString(record.clientId);
  const role = readRole(record.role);
  const scopes = Array.isArray(record.scopes)
    ? record.scopes.filter((scope): scope is string => typeof scope === "string")
    : undefined;

  if (
    userId === undefined ||
    orgId === undefined ||
    clientId === undefined ||
    role === undefined ||
    scopes === undefined
  ) {
    throw new IdentityError(
      "missing_identity",
      "The tenant context attached to this request is malformed.",
    );
  }

  // A tier, when attached, must be one this server knows. A missing tier is
  // the explicit unresolved state (`null`); a bogus one is malformed context.
  let tier: TenantTier | null = null;
  const tierValue = record.tier;
  if (tierValue !== undefined && tierValue !== null) {
    const parsed = parseTenantTier(tierValue);
    if (parsed === undefined) {
      throw new IdentityError(
        "missing_identity",
        "The tenant context attached to this request is malformed.",
      );
    }
    tier = parsed;
  }

  // Routing is required at this gate: it is the last point before a tool runs,
  // and a context without it cannot choose a database safely. The record must
  // belong to this company, agree with the tier, and use that tier's binding.
  const routingValue = record.routing;
  if (routingValue === undefined || routingValue === null) {
    throw new IdentityError(
      "missing_identity",
      "The tenant context attached to this request is malformed.",
    );
  }
  if (typeof routingValue !== "object" || Array.isArray(routingValue)) {
    throw new IdentityError(
      "missing_identity",
      "The tenant context attached to this request is malformed.",
    );
  }

  const candidate = routingValue as Record<string, unknown>;
  const routingOrgId = readNonEmptyString(candidate.orgId);
  const routingTier = parseTenantTier(candidate.tier);
  const routingBinding = readNonEmptyString(candidate.databaseBinding);

  if (
    routingOrgId === undefined ||
    routingTier === undefined ||
    routingBinding === undefined ||
    routingOrgId !== orgId ||
    tier === null ||
    routingTier !== tier ||
    routingBinding !== bindingForTier(tier)
  ) {
    throw new IdentityError(
      "missing_identity",
      "The tenant context attached to this request is malformed.",
    );
  }

  const routing: TenantRoutingRecord = {
    orgId: routingOrgId,
    tier: routingTier,
    databaseBinding: routingBinding,
  };

  return { userId, orgId, clientId, role, scopes, tier, routing };
}
