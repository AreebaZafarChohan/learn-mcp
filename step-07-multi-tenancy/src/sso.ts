/**
 * Stockroom's conservative boundary around Better Auth SSO.
 *
 * Better Auth verifies OIDC/SAML and applies its own organization checks.
 * Stockroom only permits organization-linked providers, forbids unsafe
 * caller-selected authority, verifies employee/provider domains through Better
 * Auth, provisions new organization members as `member`, and keeps connector
 * OAuth + current D1 membership/role checks independent and authoritative.
 */

export const SSO_PROVIDERS_PER_USER = 5;

const FORBIDDEN_CALLER_AUTHORITY_FIELDS = [
  "userId",
  "user_id",
  "orgId",
  "organization",
  "organization_id",
  "companyId",
  "company",
  "tenant",
  "tenantId",
  "role",
  "roles",
] as const;

export class SsoConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsoConfigurationError";
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function rejectCallerAuthority(value: Record<string, unknown>): void {
  for (const field of FORBIDDEN_CALLER_AUTHORITY_FIELDS) {
    if (value[field] !== undefined) {
      throw new SsoConfigurationError(
        `SSO request cannot supply ${field}; authority comes from verified membership.`,
      );
    }
  }
}

/**
 * Require organization linking and reject provider registration attempts that
 * try to choose a different owner, caller, tenant, or already-verified state.
 * Better Auth then checks current organization membership + owner/admin.
 */
export function assertStockroomSsoRegistration(body: unknown): void {
  const input = record(body);
  rejectCallerAuthority(input);

  if (input.domainVerified !== undefined || input.domain_verified !== undefined) {
    throw new SsoConfigurationError("SSO domain verification cannot be caller-set.");
  }
  if (!nonEmptyString(input.organizationId)) {
    throw new SsoConfigurationError(
      "Stockroom SSO providers must link to an organization.",
    );
  }
  if (!nonEmptyString(input.providerId)) {
    throw new SsoConfigurationError("SSO providerId is required.");
  }
  if (!nonEmptyString(input.domain)) {
    throw new SsoConfigurationError("SSO provider domain is required.");
  }
  if (input.domain.includes("*") || input.domain.includes("@") || input.domain.includes("://")) {
    throw new SsoConfigurationError("SSO domain must be bare verified domain(s), not a wildcard or URL.");
  }

  const oidc = record(input.oidcConfig);
  if (oidc.pkce === false) {
    throw new SsoConfigurationError("SSO OIDC PKCE cannot be disabled.");
  }
  const scopes = Array.isArray(oidc.scopes) ? oidc.scopes : [];
  if (scopes.some((scope) => scope === "offline_access")) {
    throw new SsoConfigurationError("SSO registration cannot request offline_access.");
  }
}

/** Reject connector scope widening + caller-selected tenant/identity fields. */
export function assertStockroomSsoSignIn(body: unknown): void {
  const input = record(body);
  rejectCallerAuthority(input);
  if (input.organizationId !== undefined) {
    throw new SsoConfigurationError("SSO sign-in cannot choose an organization ID.");
  }

  const scope = typeof input.scope === "string" ? input.scope : "";
  if (scope.split(/\s+/).includes("offline_access")) {
    throw new SsoConfigurationError("SSO sign-in cannot request offline_access.");
  }
}

/** Parse only exact, vetted HTTPS origins; never return request-supplied data. */
export function parseSsoTrustedOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") return [];

  const origins = new Set<string>();
  for (const part of raw.split(",")) {
    const value = part.trim();
    if (value === "") continue;
    if (value === "*" || value.includes("*")) {
      throw new SsoConfigurationError("SSO trusted origins cannot contain wildcards.");
    }

    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new SsoConfigurationError("SSO trusted origins must be absolute URLs.");
    }

    if (url.protocol !== "https:") {
      throw new SsoConfigurationError("SSO trusted origins must use HTTPS.");
    }
    if (url.username !== "" || url.password !== "") {
      throw new SsoConfigurationError("SSO trusted origins cannot contain credentials.");
    }
    if (url.pathname !== "/" || url.search !== "" || url.hash !== "") {
      throw new SsoConfigurationError(
        "SSO trusted origins must contain origins only, not paths, query or fragment.",
      );
    }

    origins.add(url.origin);
  }

  return [...origins];
}
