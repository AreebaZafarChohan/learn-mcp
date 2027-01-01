/**
 * Request-scoped tenancy: the tier, the naming helpers and the envelope.
 *
 * Everything here takes the verified `TenantContext`, which `mcp-auth.ts`
 * builds only after the token was checked and the caller's membership and role
 * were read from D1. No function accepts a bare company or user ID from a
 * caller, and nothing reads tool arguments: the tool schemas refuse identity
 * fields, so untrusted input never reaches this module as a tenant.
 *
 * The tier is resolved separately from the identity, from trusted server-side
 * metadata. A missing or unknown tier is refused, never defaulted to `shared`.
 */

import {
  parseTenantTier,
  type TenantContext,
  type TenantTier,
} from "./identity.ts";

// ---------------------------------------------------------------------------
// Tier resolution
// ---------------------------------------------------------------------------

/**
 * Reads one company's isolation tier from trusted tenant metadata.
 *
 * The implementation will read the D1 `tenants` table once the tenant router
 * is built. It takes a company ID that this server already verified, never a
 * value from a request body or a tool argument.
 */
export type TenantTierSource = (orgId: string) => Promise<TenantTier | null>;

/** A tier that is missing, unknown or unreadable. */
export class TenantTierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantTierError";
  }
}

/** A context whose tier is resolved and safe to use. */
export type TieredTenantContext = TenantContext & { tier: TenantTier };

/**
 * The temporary unresolved data-source integration point.
 *
 * The D1 `tenants` table does not exist in this foundation, so there is no
 * trusted source yet. This source answers "unknown" for every company, and
 * `resolveTenantTier` refuses an unknown answer: no request can be served as
 * `shared` by default. The tenant router prompt replaces it with the real D1
 * lookup, after `resolveTenant` in `mcp-auth.ts`.
 */
export const UNRESOLVED_TIER_SOURCE: TenantTierSource = async () => null;

/**
 * Resolves a company's tier, failing closed.
 *
 * An unknown tier, a source that throws, or an empty company ID all raise
 * `TenantTierError`; there is no fallback tier.
 */
export async function resolveTenantTier(
  source: TenantTierSource,
  orgId: string,
): Promise<TenantTier> {
  if (typeof orgId !== "string" || orgId.trim() === "") {
    throw new TenantTierError(
      "The company ID is missing, so its isolation tier cannot be resolved.",
    );
  }

  let value: unknown;
  try {
    value = await source(orgId);
  } catch {
    // Nothing from the failed lookup is echoed: no company ID, no SQL, no
    // connection detail.
    throw new TenantTierError(
      "The company's isolation tier could not be read, so the request was refused.",
    );
  }

  const tier = parseTenantTier(value);
  if (tier === undefined) {
    throw new TenantTierError(
      "The company has no known isolation tier, so the request was refused.",
    );
  }

  return tier;
}

/** Resolves the tier for a context and returns it narrowed to a known tier. */
export async function withTier(
  ctx: TenantContext,
  source: TenantTierSource,
): Promise<TieredTenantContext> {
  const tier = await resolveTenantTier(source, ctx.orgId);
  return { ...ctx, tier };
}

/**
 * Narrows a context to one with a known tier, or refuses.
 *
 * This is the only supported way to read the tier. It never treats `null` as
 * `shared`, so a company whose tier was not resolved cannot reach a tier-
 * dependent decision.
 */
export function requireTier(ctx: TenantContext): TieredTenantContext {
  const tier = parseTenantTier(ctx.tier);
  if (tier === undefined) {
    throw new TenantTierError(
      "The company's isolation tier is not resolved, so the request was refused.",
    );
  }

  return { ...ctx, tier };
}

// ---------------------------------------------------------------------------
// Tenant-scoped names
// ---------------------------------------------------------------------------

/**
 * The longest one name segment may be. This is this project's own bound, not a
 * platform limit, so an oversized identifier fails clearly instead of being
 * truncated into another company's name.
 */
export const MAX_SEGMENT_LENGTH = 256;

/** The longest object name this project produces (its own bound, see above). */
export const MAX_OBJECT_NAME_LENGTH = 512;

/**
 * Encodes one segment so it can never contain the `:` separator.
 *
 * `encodeURIComponent` leaves `! ' ( ) * - . _ ~` and letters and digits
 * alone, and encodes `:` as `%3A` and `%` as `%25`. Because the separator is
 * always the literal `:` and never appears inside a segment, splitting a key
 * on `:` is unambiguous: two different segment lists can never produce the
 * same key.
 */
function encodeSegment(value: unknown, what: string): string {
  if (typeof value !== "string") {
    throw new TypeError(`${what} must be a string.`);
  }
  if (value.trim() === "") {
    throw new TypeError(`${what} must not be empty.`);
  }
  if (value.length > MAX_SEGMENT_LENGTH) {
    throw new TypeError(
      `${what} must be ${MAX_SEGMENT_LENGTH} characters or fewer.`,
    );
  }

  try {
    return encodeURIComponent(value);
  } catch {
    // A lone surrogate cannot be encoded as UTF-8.
    throw new TypeError(`${what} contains characters that cannot be encoded.`);
  }
}

/** The encoded company segment every name starts with. */
function companySegment(ctx: Pick<TenantContext, "orgId">): string {
  return encodeSegment(ctx?.orgId, "The company ID");
}

/**
 * A company-scoped storage key, such as `org:<orgId>:settings`.
 *
 * The company is always `ctx.orgId`, the verified one, and it is always the
 * first segment after the fixed `org` prefix. Every extra part is encoded and
 * must be non-empty. Without parts it returns the company's root key,
 * `org:<orgId>`.
 */
export function tenantKey(
  ctx: Pick<TenantContext, "orgId">,
  ...parts: string[]
): string {
  return [
    "org",
    companySegment(ctx),
    ...parts.map((part, index) =>
      encodeSegment(part, `Key segment ${index + 1}`),
    ),
  ].join(":");
}

/**
 * A deterministic, company-scoped name for a Durable Object or similar store.
 *
 * It names the company only (`org:<orgId>`), so it carries no person's email,
 * name or other personal data. Per-user objects, when a step needs them, append
 * their own encoded user segment beside this name rather than replacing the
 * company.
 */
export function tenantObjectName(ctx: Pick<TenantContext, "orgId">): string {
  const name = `org:${companySegment(ctx)}`;
  if (name.length > MAX_OBJECT_NAME_LENGTH) {
    throw new TypeError(
      `The object name must be ${MAX_OBJECT_NAME_LENGTH} characters or fewer.`,
    );
  }
  return name;
}

/**
 * A Durable Object name for one signed-in user's state.
 *
 * It is the company-scoped root (`org:<orgId>`) plus the user's own encoded
 * segment (`user:<userId>`), so two users with the same user ID in different
 * companies never share an object: the company segment differs.
 */
export function tenantUserObjectName(
  ctx: Pick<TenantContext, "orgId" | "userId">,
): string {
  const segments = [
    "org",
    companySegment(ctx),
    "user",
    encodeSegment(ctx.userId, "The user ID"),
  ];
  const name = segments.join(":");
  if (name.length > MAX_OBJECT_NAME_LENGTH) {
    throw new TypeError(
      `The object name must be ${MAX_OBJECT_NAME_LENGTH} characters or fewer.`,
    );
  }
  return name;
}

// ---------------------------------------------------------------------------
// Tenant envelope
// ---------------------------------------------------------------------------

/**
 * The tenant fields every background message, Workflow run, task or event
 * carries. The role and tier are deliberately absent: the handler re-reads
 * them, because they can change while the work waits.
 */
export type TenantEnvelope = {
  readonly orgId: string;
  readonly userId: string;
  readonly requestId: string;
};

/**
 * Builds an envelope from the verified context.
 *
 * `requestId` is always generated here, with a cryptographically secure UUID.
 * The function takes no request ID parameter, so no caller, and no tool
 * argument, can choose or override it.
 */
export function tenantEnvelope(
  ctx: Pick<TenantContext, "orgId" | "userId">,
): TenantEnvelope {
  const orgId = ctx?.orgId;
  const userId = ctx?.userId;

  if (typeof orgId !== "string" || orgId.trim() === "") {
    throw new TypeError("The company ID must be a non-empty string.");
  }
  if (typeof userId !== "string" || userId.trim() === "") {
    throw new TypeError("The user ID must be a non-empty string.");
  }

  return Object.freeze({
    orgId,
    userId,
    requestId: crypto.randomUUID(),
  });
}
