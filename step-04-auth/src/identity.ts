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

/** The roles the organization plugin creates. Anything else is refused. */
export const ROLES = ["owner", "admin", "member"] as const;
export type Role = (typeof ROLES)[number];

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
};

/** Why a request has no usable company. Each maps to one HTTP status. */
export type IdentityFailure =
  | "missing_identity"
  | "missing_org_claim"
  | "not_a_member"
  | "unknown_role"
  | "database_unavailable";

const STATUS_BY_FAILURE: Record<IdentityFailure, 401 | 403 | 503> = {
  missing_identity: 401,
  missing_org_claim: 401,
  not_a_member: 403,
  unknown_role: 403,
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
function readRole(value: unknown): Role | undefined {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
    ? (value as Role)
    : undefined;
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
 * Proves the identity is still a member of the claimed company and reads the
 * role from D1. Membership is re-checked on every request, so a user removed
 * or demoted after their token was issued loses access immediately.
 */
export async function resolveTenant(
  db: D1Database,
  identity: VerifiedIdentity,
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

  return { ...identity, role };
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
 * The KV key prefix for one user's notes.
 *
 * The user is part of the prefix, so one person's notes never share a prefix
 * with another's. No scan ever uses a prefix shorter than this one.
 */
export function noteKeyPrefix(tenant: Pick<TenantContext, "orgId" | "userId">): string {
  return `${tenantKey(tenant)}:note:`;
}

/** The key one note is stored under. */
export function noteKey(
  tenant: Pick<TenantContext, "orgId" | "userId">,
  id: string,
): string {
  return `${noteKeyPrefix(tenant)}${id}`;
}

/** The `extra` field the tenant context travels in, inside one request. */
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

  return { userId, orgId, clientId, role, scopes };
}
