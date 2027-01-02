/**
 * Better Auth configuration for Step 09.
 *
 * The same Worker is both the OAuth authorization server and the MCP resource
 * server. `createAuth` resolves the two public URLs through the step's URL
 * policy first, so a missing or unsafe configuration fails before Better Auth
 * starts and never falls back to a guessed origin.
 *
 * Tenancy starts here. A user belongs to a company (an organization) with a
 * role, and the company never comes from the client: it is resolved from the
 * database on every sign-in and every access token, and any state that cannot
 * be verified fails closed.
 */

import { createCimdClientDiscovery } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { sso } from "@better-auth/sso";
import { APIError } from "@better-auth/core/error";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { jwt, organization } from "better-auth/plugins";
import { AuthConfigError, resolveAuthUrls, type AuthEnv } from "./auth-config";
import { cancelExpiredInvitationForEmail } from "./invitations";
import { CONSENT_PATH, LOGIN_PATH, SELECT_COMPANY_PATH } from "./routing";
import {
  deleteCompanySelection,
  isSelectionExpired,
  readCompanySelection,
} from "./oauth-company-selection";
import {
  assertStockroomSsoRegistration,
  assertStockroomSsoSignIn,
  parseSsoTrustedOrigins,
  SsoConfigurationError,
  SSO_PROVIDERS_PER_USER,
} from "./sso";

/** Bindings and variables this module reads. `BETTER_AUTH_SECRET` is optional
 *  in the type so a missing value is a clear runtime error, not a crash while
 *  the module loads. */
export type AuthBindings = AuthEnv & {
  AUTH_DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  /** Comma-separated, exact HTTPS origins for vetted SSO IdP endpoints. */
  SSO_TRUSTED_ORIGINS?: string;
};

/** A state problem this server refuses to work around: missing membership,
 *  conflicting companies, a session that belongs to no company. Distinct from
 *  `AuthConfigError`, which an operator fixes in configuration. */
export class AuthStateError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AuthStateError";
  }
}

/** Better Auth warns below this length; this server refuses to start. */
const MIN_SECRET_LENGTH = 32;

/** A personal company's slug is derived from the user ID alone, so the same
 *  user can never end up with two personal companies. */
const PERSONAL_COMPANY_SLUG_PREFIX = "personal-";

/** Pages the Worker renders itself; the paths are fixed here so the OAuth
 *  metadata clients discover does not change once the pages exist. */
const LOGIN_PAGE = LOGIN_PATH;
const CONSENT_PAGE = CONSENT_PATH;

/**
 * The identity scopes this server grants. MCP clients need a verified subject
 * and the user's basic profile, and nothing else: no `offline_access`, so a
 * client cannot keep access after the user's session ends, and no business
 * scopes, because a company's data is reached through the tenant layer, not
 * through an OAuth scope.
 */
export const OAUTH_SCOPES = ["openid", "profile", "email"] as const;

/** One hour, the provider's documented default, stated here so the token
 *  lifetime is a deliberate choice rather than an inherited one. */
export const ACCESS_TOKEN_TTL_SECONDS = 3600;

/** The only grants this server needs. A machine-to-machine
 *  `client_credentials` grant would mint a token with no user and therefore no
 *  company, so it is not offered.
 *
 *  `refresh_token` is deliberately absent: this server does not grant
 *  `offline_access`, and the provider only issues a refresh token for a grant
 *  that includes it. Advertising a refresh grant that could never succeed
 *  would make the metadata lie, so a client re-authorizes when its hour is up.
 *  Offering long-lived access is a deliberate later decision, not a default. */
const OAUTH_GRANT_TYPES = ["authorization_code"] as const;

/**
 * The one custom access-token claim, namespaced as a URI so it cannot collide
 * with a registered JWT claim (RFC 7519 section 4.3). `.example` is reserved
 * by RFC 2606, so this is clearly a teaching value rather than a real domain.
 */
export const ORG_ID_CLAIM = "https://learn-mcp.example/claims/org_id";

/** The shape of `auth.api.createOrganization` this module needs, kept narrow
 *  so hooks can be tested with a stub. */
export type CreateOrganizationFn = (input: {
  body: { name: string; slug: string; userId: string };
}) => Promise<unknown>;

type MembershipRow = {
  organizationId: string;
  role: string;
};

type OrganizationRow = {
  id: string;
  slug: string;
};

function readNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.trim() === "" ? undefined : value;
}

/** Convert only our safe validation rejection into a Better Auth 400. */
function rethrowSsoRejection(error: unknown): never {
  if (error instanceof SsoConfigurationError) {
    throw APIError.from("BAD_REQUEST", {
      message: error.message,
      code: "SSO_CONFIGURATION_REFUSED",
    });
  }
  throw error;
}

function readOrganizationId(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  return readNonEmptyString((value as { id?: unknown }).id);
}

/** The secret must be present and long enough; a short secret is a misconfig,
 *  not a warning, because it weakens every token and cookie this server signs. */
function requireSecret(secret: string | undefined): string {
  if (secret === undefined || secret.trim() === "") {
    throw new AuthConfigError(
      "BETTER_AUTH_SECRET is not set. Generate one with `npx auth secret` " +
        "(or `openssl rand -base64 32`) and add it with " +
        "`cf workers secrets update BETTER_AUTH_SECRET`.",
    );
  }

  if (secret.length < MIN_SECRET_LENGTH) {
    throw new AuthConfigError(
      `BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters. ` +
        "Generate one with `npx auth secret`.",
    );
  }

  return secret;
}

/** The checked secret, for code outside this module that must verify a
 *  provider signature (the sign-in and consent pages). */
export function requireAuthSecret(env: Pick<AuthBindings, "BETTER_AUTH_SECRET">): string {
  return requireSecret(env.BETTER_AUTH_SECRET);
}

/** The deterministic slug of a user's personal company. */
export function personalCompanySlug(userId: string): string {
  return `${PERSONAL_COMPANY_SLUG_PREFIX}${userId}`;
}

function personalCompanyName(user: {
  id: string;
  name?: string | null;
}): string {
  const name = readNonEmptyString(user.name);
  return name === undefined ? "Personal company" : `${name}'s company`;
}

async function findOrganizationBySlug(
  db: D1Database,
  slug: string,
): Promise<OrganizationRow | null> {
  return db
    .prepare("SELECT id, slug FROM organization WHERE slug = ? LIMIT 1")
    .bind(slug)
    .first<OrganizationRow>();
}

export async function findMembership(
  db: D1Database,
  organizationId: string,
  userId: string,
): Promise<MembershipRow | null> {
  return db
    .prepare(
      "SELECT organizationId, role FROM member " +
        "WHERE organizationId = ? AND userId = ? LIMIT 1",
    )
    .bind(organizationId, userId)
    .first<MembershipRow>();
}

export async function listMemberships(
  db: D1Database,
  userId: string,
): Promise<MembershipRow[]> {
  const { results } = await db
    .prepare(
      "SELECT organizationId, role FROM member WHERE userId = ? " +
        "ORDER BY createdAt ASC, organizationId ASC",
    )
    .bind(userId)
    .all<MembershipRow>();
  return results;
}

/** Reads the company back from D1 and proves this user is a member. A company
 *  that exists with the expected slug but belongs to someone else is never
 *  accepted, even when its slug looks like a personal company. */
async function requireMembership(
  db: D1Database,
  organization: OrganizationRow,
  userId: string,
): Promise<{ id: string; slug: string }> {
  const membership = await findMembership(db, organization.id, userId);
  if (membership === null) {
    throw new AuthStateError(
      `Company "${organization.slug}" exists but user "${userId}" is not a ` +
        "member of it. Refusing to use it.",
    );
  }

  return { id: organization.id, slug: organization.slug };
}

/**
 * Ensures a user has exactly one personal company and is a member of it.
 *
 * Idempotent: an existing, verified personal company is returned unchanged.
 * The creation goes through the organization plugin's own endpoint with
 * `userId` in the body (a system action, not a fabricated session or header),
 * which lets the plugin create the owner membership exactly as it does for a
 * normal sign-up. If a concurrent sign-in creates the same slug first, the
 * duplicate is re-read and verified rather than accepted or re-created.
 */
export async function ensurePersonalOrganization(
  db: D1Database,
  user: { id: string; name?: string | null },
  createOrganization: CreateOrganizationFn,
): Promise<{ id: string; slug: string }> {
  const userId = readNonEmptyString(user?.id);
  if (userId === undefined) {
    throw new AuthStateError(
      "Cannot create a personal company for a user without an ID.",
    );
  }

  const slug = personalCompanySlug(userId);
  const existing = await findOrganizationBySlug(db, slug);
  if (existing !== null) return requireMembership(db, existing, userId);

  try {
    const created = await createOrganization({
      body: { name: personalCompanyName(user), slug, userId },
    });

    const organizationId = readOrganizationId(created);
    if (organizationId === undefined) {
      throw new AuthStateError(
        `Creating the personal company "${slug}" returned no organization ID.`,
      );
    }

    return requireMembership(
      db,
      { id: organizationId, slug },
      userId,
    );
  } catch (error) {
    // Another sign-up may have won the race for this slug. Read it back: if it
    // is the same user's verified company the outcome is correct; if it is
    // someone else's, `requireMembership` fails closed.
    const raced = await findOrganizationBySlug(db, slug);
    if (raced !== null) return requireMembership(db, raced, userId);

    if (error instanceof AuthStateError) throw error;

    throw new AuthStateError(
      `Could not create the personal company "${slug}" for user "${userId}".`,
      { cause: error },
    );
  }
}

/**
 * Picks the company a session should be active in, using only verified
 * memberships from D1.
 *
 * - No memberships: no active company (the token layer then refuses to mint).
 * - The verified personal company wins over every other membership.
 * - Otherwise a single membership is unambiguous and is used.
 * - Several memberships and no personal company: refuse to guess.
 */
export async function resolveActiveOrganizationId(
  db: D1Database,
  userId: unknown,
): Promise<string | null> {
  const verifiedUserId = readNonEmptyString(userId);
  if (verifiedUserId === undefined) {
    throw new AuthStateError(
      "Cannot choose an active company for a session without a user ID.",
    );
  }

  const memberships = await listMemberships(db, verifiedUserId);
  if (memberships.length === 0) return null;

  const personal = await findOrganizationBySlug(
    db,
    personalCompanySlug(verifiedUserId),
  );
  if (personal !== null) {
    const personalMembership = memberships.find(
      (membership) => membership.organizationId === personal.id,
    );
    if (personalMembership !== undefined) return personalMembership.organizationId;
  }

  if (memberships.length === 1) return memberships[0].organizationId;

  throw new AuthStateError(
    `User "${verifiedUserId}" belongs to ${memberships.length} companies and ` +
      "none of them is their verified personal company. Refusing to choose " +
      "an active company.",
  );
}

/**
 * Resolves the company a new session should be active in.
 *
 * An existing value is kept only after the membership behind it is read from
 * D1 again; anything the caller supplied that this user is not a member of is
 * discarded and replaced by the verified choice below. Clients cannot set the
 * field at all (the organization plugin marks it `input: false`); this second
 * check is what makes that guarantee explicit in this server's own code.
 */
export async function resolveSessionActiveOrganization(
  db: D1Database,
  session: { userId: unknown; activeOrganizationId?: unknown },
): Promise<{ activeOrganizationId: string | null }> {
  const userId = readNonEmptyString(session.userId);
  if (userId === undefined) {
    throw new AuthStateError(
      "Cannot choose an active company for a session without a user ID.",
    );
  }

  const requested = readNonEmptyString(session.activeOrganizationId);
  if (requested !== undefined) {
    const membership = await findMembership(db, requested, userId);
    if (membership !== null) {
      return { activeOrganizationId: membership.organizationId };
    }
  }

  return { activeOrganizationId: await resolveActiveOrganizationId(db, userId) };
}

/**
 * Builds the access token's custom claims.
 *
 * `referenceId` is the company the client or consent was scoped to. It is
 * only a hint: the membership is read from D1 again here, because a token can
 * outlive the membership that existed when the flow started. When there is no
 * reference (this server does not configure `postLogin`), the verified active
 * company is used. Either way, a token without a proven company is refused.
 *
 * Only the company ID is emitted: roles and permissions stay out of tokens,
 * so they are re-checked from the database on every request.
 */
export async function buildAccessTokenClaims(
  db: D1Database,
  user: { id?: unknown } | null | undefined,
  referenceId: unknown,
): Promise<Record<string, string>> {
  const userId = readNonEmptyString(user?.id);
  if (userId === undefined) {
    throw new AuthStateError(
      "Refusing to mint an access token without a verified user.",
    );
  }

  const referencedCompanyId = readNonEmptyString(referenceId);
  if (referencedCompanyId !== undefined) {
    const membership = await findMembership(db, referencedCompanyId, userId);
    if (membership === null) {
      throw new AuthStateError(
        `Refusing to mint an access token for company "${referencedCompanyId}": ` +
          `user "${userId}" is not a member.`,
      );
    }

    return { [ORG_ID_CLAIM]: membership.organizationId };
  }

  const activeOrganizationId = await resolveActiveOrganizationId(db, userId);
  if (activeOrganizationId === null) {
    throw new AuthStateError(
      `Refusing to mint an access token: user "${userId}" has no verified company.`,
    );
  }

  return { [ORG_ID_CLAIM]: activeOrganizationId };
}

/**
 * Fetches a Client ID Metadata Document (CIMD) for a client.
 *
 * CIMD lets a client identify itself with a URL, which means the server would
 * fetch an arbitrary URL supplied by an unauthenticated caller. That is an
 * SSRF surface, and the Worker has no pinned transport for it yet, so this
 * transport is deliberately closed: it makes no network request and answers
 * with a clear, retryable error. Clients can still connect through dynamic
 * client registration. A pinned transport can replace this function later
 * without changing the plugin configuration.
 */
export async function fetchClientMetadataResource(): Promise<Response> {
  return Response.json(
    {
      error: "temporarily_unavailable",
      error_description:
        "This server cannot fetch Client ID Metadata Documents yet. Retry " +
        "later, or register the client with dynamic client registration.",
    },
    {
      status: 503,
      headers: {
        "cache-control": "no-store",
        "content-type": "application/json; charset=utf-8",
      },
    },
  );
}

/**
 * The Client ID Metadata Document discovery, composed explicitly.
 *
 * The `cimd()` plugin always advertises
 * `client_id_metadata_document_supported: true`, which would be a lie while
 * `fetchClientMetadataResource` refuses every fetch. The provider's documented
 * explicit-composition route lets this server keep CIMD's resolver and
 * validation while correcting the advertisement through the discovery's own
 * `discoveryMetadata`. A client that reads the metadata sees CIMD as
 * unsupported and uses dynamic registration, which this server does support.
 *
 * To enable CIMD later: install a pinned transport, replace
 * `fetchClientMetadataResource` with it, and set this flag to `true`. Until
 * then no code path makes an outbound request for a client metadata document.
 */
function cimdDiscovery() {
  return {
    ...createCimdClientDiscovery({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),
    discoveryMetadata: { client_id_metadata_document_supported: false },
  };
}

/**
 * Creates the Better Auth instance for one request.
 *
 * Called with the request URL because local development derives both public
 * URLs from a loopback request; in production both come from configuration.
 */
export function createAuth(env: AuthBindings, requestUrl: string | URL) {
  // `resolveAuthUrls` throws `AuthConfigError` for anything it cannot prove
  // safe, so this call is the fail-closed gate for the whole instance.
  const { origin, resource } = resolveAuthUrls(env, requestUrl);
  const secret = requireSecret(env.BETTER_AUTH_SECRET);

  // The user hook creates the personal company through the same auth
  // instance. The instance does not exist yet while its options are built, so
  // the hook reads this variable at request time instead.
  let createOrganizationFn: CreateOrganizationFn | null = null;

  const auth = betterAuth({
    appName: "Stockroom",
    baseURL: origin,
    // The authorization server is the Worker's root, so its routes and its
    // metadata documents sit at the standard paths clients probe
    // (`/.well-known/oauth-authorization-server`, `/oauth2/token`). Leaving the
    // default `/api/auth` base path would advertise metadata under a
    // non-standard path that MCP clients do not look for.
    basePath: "/",
    secret,
    database: env.AUTH_DB,

    // Only vetted IdP origins are added. Better Auth always includes the
    // server's own origin; no caller-supplied origin is trusted.
    trustedOrigins: [
      origin,
      ...parseSsoTrustedOrigins(env.SSO_TRUSTED_ORIGINS),
    ],

    // Email and password remains available. SSO is an additional verified
    // identity provider, never a replacement for membership authorization.
    emailAndPassword: {
      enabled: true,
    },

    account: {
      accountLinking: {
        enabled: true,
        // Existing local accounts are linked only with Better Auth's verified-
        // domain + verified-local-email + verified-provider-domain checks.
        requireLocalEmailVerified: true,
        disableImplicitLinking: false,
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        try {
          if (ctx.path === "/sso/register") {
            assertStockroomSsoRegistration(ctx.body);
          }
          if (ctx.path === "/sign-in/sso") {
            assertStockroomSsoSignIn(ctx.body);
          }
        } catch (error) {
          rethrowSsoRejection(error);
        }
      }),
    },

    // Better Auth's own session-token endpoint is not part of the OAuth flow
    // this server exposes. Closing it keeps one token endpoint (the OAuth
    // provider's) as the only way to get a token.
    disabledPaths: ["/token"],

    // Rate limiting is on in every environment and stored in D1. The default
    // (production-only, in-memory) would neither protect local runs nor be
    // shared between Workers isolates, so a caller could reset a limit just by
    // landing on a fresh instance.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
    },

    // Cloudflare sets `cf-connecting-ip` at the edge and overwrites any value
    // a client sends, so it is the only address rate limiting can trust.
    // Reading `x-forwarded-for` would let a caller choose the bucket their
    // request is counted in.
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },

    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            if (createOrganizationFn === null) {
              throw new AuthStateError(
                "Cannot create a personal company: the auth instance is not ready.",
              );
            }
            await ensurePersonalOrganization(
              env.AUTH_DB,
              user,
              createOrganizationFn,
            );
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            // Always resolve the company from D1. A client-supplied
            // `activeOrganizationId` is ignored because the plugin marks the
            // field `input: false`, and this hook verifies and overwrites it
            // regardless. A session created during sign-up arrives before the
            // user hook has created the personal company, so it may carry no
            // company yet; the next session resolves it.
            const { activeOrganizationId } =
              await resolveSessionActiveOrganization(env.AUTH_DB, session);

            const data = { ...session } as typeof session &
              Record<string, unknown>;
            if (activeOrganizationId === null) {
              delete data.activeOrganizationId;
            } else {
              data.activeOrganizationId = activeOrganizationId;
            }

            return { data };
          },
        },
      },
    },

    plugins: [
      // Companies (tenants) and roles: `owner`, `admin` and `member`.
      // Invitations are accepted only by a signed-in user whose verified
      // email matches, because this server sends no invitation email.
      organization({
        requireEmailVerificationOnInvitation: true,
        organizationHooks: {
          // Runs only before a new invitation row is inserted (never on
          // resend). Better Auth ignores an expired pending row, but a future
          // partial unique index would still count it, so cancel it first.
          // History is kept: the row moves to `canceled`.
          beforeCreateInvitation: async ({ invitation }) => {
            await cancelExpiredInvitationForEmail(
              env.AUTH_DB,
              invitation.organizationId,
              invitation.email,
            );
          },
          // An invitation may never grant owner, whatever created the row.
          beforeAcceptInvitation: async ({ invitation }) => {
            const roles = String(invitation.role ?? "")
              .split(",")
              .map((role) => role.trim());

            if (roles.includes("owner")) {
              throw APIError.from("FORBIDDEN", {
                message: "An invitation cannot grant the owner role.",
                code: "OWNER_ROLE_INVITATION_REFUSED",
              });
            }
          },
        },
      }),

      // Optional upstream employee SSO. Better Auth verifies OIDC/SAML, while
      // Stockroom's independent connector OAuth + current D1 tenant checks
      // remain authoritative. Organization provisioning can only add `member`.
      sso({
        providersLimit: SSO_PROVIDERS_PER_USER,
        domainVerification: { enabled: true },
        organizationProvisioning: {
          disabled: false,
          defaultRole: "member",
        },
        saml: {
          enableInResponseToValidation: true,
          allowIdpInitiated: false,
          requireTimestamps: true,
        },
      }),

      // The OAuth 2.1 authorization server for MCP, plus the RFC 9728
      // protected-resource metadata. It replaces `oauthProvider()`, so that
      // plugin is never added as well.
      mcp({
        resource,
        loginPage: LOGIN_PAGE,
        consentPage: CONSENT_PAGE,

        // After login and before consent, users with more than one company must
        // pick which company this new MCP connection should act for. The choice
        // is stored per session, verified against D1 membership, consumed once,
        // and surfaced as the token's referenceId (the org claim). Single-company
        // users skip this page and keep the existing default.
        postLogin: {
          page: SELECT_COMPANY_PATH,
          shouldRedirect: async ({ session, user, isContinuation }) => {
            const userId = readNonEmptyString((user as { id?: unknown }).id);
            const sessionId = readNonEmptyString((session as { id?: unknown }).id);
            if (userId === undefined || sessionId === undefined) {
              throw new AuthStateError(
                "Cannot choose a company for a session without a verified user and session.",
              );
            }

            const memberships = await listMemberships(env.AUTH_DB, userId);
            if (memberships.length <= 1) return false;

            if (!isContinuation) return true;

            // Continuation: only proceed when a valid, still-member selection
            // exists for this exact session+user. Do not trust the continue
            // request by itself.
            const selection = await readCompanySelection(env.AUTH_DB, sessionId);
            if (
              selection === null ||
              selection.userId !== userId ||
              isSelectionExpired(selection)
            ) {
              return true;
            }

            const membership = await findMembership(
              env.AUTH_DB,
              selection.organizationId,
              userId,
            );
            if (membership === null) {
              await deleteCompanySelection(env.AUTH_DB, sessionId);
              return true;
            }

            return false;
          },
          consentReferenceId: async ({ session, user }) => {
            const userId = readNonEmptyString((user as { id?: unknown }).id);
            const sessionId = readNonEmptyString((session as { id?: unknown }).id);
            if (userId === undefined || sessionId === undefined) {
              throw new AuthStateError(
                "Cannot resolve a company selection without a verified user and session.",
              );
            }

            const memberships = await listMemberships(env.AUTH_DB, userId);
            const selection = await readCompanySelection(env.AUTH_DB, sessionId);

            if (selection !== null) {
              if (selection.userId !== userId || isSelectionExpired(selection)) {
                await deleteCompanySelection(env.AUTH_DB, sessionId);
                throw new AuthStateError(
                  "The company selection is invalid or expired. Start the connection again.",
                );
              }

              const membership = await findMembership(
                env.AUTH_DB,
                selection.organizationId,
                userId,
              );
              if (membership === null) {
                await deleteCompanySelection(env.AUTH_DB, sessionId);
                throw new AuthStateError(
                  `Refusing to mint an access token for company "${selection.organizationId}": ` +
                    `user "${userId}" is not a member.`,
                );
              }

              // Keep the row until it expires/overwritten so the same OAuth flow
              // can read it again during consent; it is session-bound, membership-
              // verified, and short-lived.
              return membership.organizationId;
            }

            // No selection row. Single-membership users never see the selector;
            // fall back to the verified default. Multi-membership users must pick.
            if (memberships.length > 1) {
              throw new AuthStateError(
                `User "${userId}" belongs to ${memberships.length} companies and no company was selected. ` +
                  "Refusing to mint an access token without an explicit company choice.",
              );
            }

            return undefined;
          },
        },

        // MCP clients register themselves when they connect, with no user
        // session yet, so dynamic registration has to be open. Hardening keeps
        // it from becoming an open door:
        //   - a registration may only ask for the three identity scopes and
        //     the one configured resource,
        //   - PKCE is mandatory for every client,
        //   - only the authorization-code grant is offered.
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationRequirePKCE: true,
        clientRegistrationDefaultApplicationType: "infer",
        // `offline_access` is not in this list, so no refresh token is issued;
        // see `OAUTH_GRANT_TYPES`.
        scopes: [...OAUTH_SCOPES],
        clientRegistrationDefaultScopes: [...OAUTH_SCOPES],
        clientRegistrationAllowedScopes: [...OAUTH_SCOPES],
        grantTypes: [...OAUTH_GRANT_TYPES],

        // One hour, the provider's documented default, stated explicitly.
        accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,

        // CIMD stays disabled (no outbound fetch) and is advertised as such.
        // See `cimdDiscovery` and `fetchClientMetadataResource`.
        extensions: [{ clientDiscovery: cimdDiscovery() }],

        customAccessTokenClaims: ({ user, referenceId }) =>
          buildAccessTokenClaims(env.AUTH_DB, user, referenceId),
      }),

      // No `cimd()` plugin: it advertises CIMD as supported unconditionally,
      // and its transport here is a deliberate no-network stub. The discovery
      // above keeps its resolver while advertising the truth.

      // Signs the OAuth provider's JWTs. The `jwt` response header would put a
      // session token in every response; the MCP client gets an OAuth access
      // token instead, so the header stays off.
      jwt({ disableSettingJwtHeader: true }),
    ],
  });

  // Better Auth exposes this organization endpoint at runtime; adding the SSO
  // plugin makes its inferred intersection omit it in TypeScript 7, so keep a
  // narrow typed view of only the verified server-only call used above.
  const api = auth.api as typeof auth.api & {
    createOrganization: CreateOrganizationFn;
  };
  createOrganizationFn = (input) => api.createOrganization(input);

  return auth;
}

/** The instance type later steps reuse for `requireMcpAuth`. */
export type Auth = ReturnType<typeof createAuth>;
