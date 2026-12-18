import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG_ID_CLAIM, type Auth } from "../src/auth";
import {
  IdentityError,
  canManageMembers,
  identityFromClaims,
  resolveTenant,
  tenantFromAuthInfo,
  tenantKey,
  withTenant,
  type TenantRoutingReader,
} from "../src/identity";
import { createTestAuth, createUser } from "./support/harness";

/**
 * Claim validation and membership resolution, exercised against the real D1
 * test database. The token guard's signature checks live in
 * `oauth-token-guard.test.ts`; these tests start from already-verified claims.
 */

let auth: Auth;

beforeAll(async () => {
  auth = await createTestAuth();
}, 120_000);

function claims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sub: "user-1",
    azp: "client-1",
    client_id: "client-1",
    scope: "openid profile email",
    [ORG_ID_CLAIM]: "org-1",
    ...overrides,
  };
}

function reasonOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof IdentityError) return error.reason;
    throw error;
  }
  throw new Error("Expected an IdentityError.");
}

async function membershipOf(userId: string): Promise<{
  organizationId: string;
  role: string;
}> {
  const row = await env.AUTH_DB.prepare(
    "SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(userId)
    .first<{ organizationId: string; role: string }>();

  if (row === null) throw new Error("Test user has no membership.");
  return row;
}

describe("identityFromClaims", () => {
  it("reads the user, client, company and scopes from verified claims", () => {
    const identity = identityFromClaims(claims());

    expect(identity).toEqual({
      userId: "user-1",
      clientId: "client-1",
      orgId: "org-1",
      scopes: ["openid", "profile", "email"],
    });
  });

  it("refuses a token with no subject", () => {
    expect(reasonOf(() => identityFromClaims(claims({ sub: "" })))).toBe(
      "missing_identity",
    );
  });

  it("refuses a token with no client identity", () => {
    expect(
      reasonOf(() =>
        identityFromClaims(claims({ azp: undefined, client_id: undefined })),
      ),
    ).toBe("missing_identity");
  });

  it("refuses two client claims that disagree", () => {
    expect(
      reasonOf(() =>
        identityFromClaims(claims({ azp: "client-1", client_id: "client-2" })),
      ),
    ).toBe("missing_identity");
  });

  it("refuses a token with no company claim", () => {
    const withoutOrg = claims();
    delete withoutOrg[ORG_ID_CLAIM];

    expect(reasonOf(() => identityFromClaims(withoutOrg))).toBe(
      "missing_org_claim",
    );
  });

  it("treats a malformed scope claim as no scopes, not as authority", () => {
    const identity = identityFromClaims(claims({ scope: 42 }));
    expect(identity.scopes).toEqual([]);
  });
});

describe("resolveTenant", () => {
  // The request lifecycle supplies the D1-backed reader; these tests use a
  // fixed record, so they exercise the tenant logic without a tenants table.
  const routingFor: TenantRoutingReader = async (orgId) => ({
    orgId,
    tier: "shared",
    databaseBinding: "SHARED_DB",
  });

  it("reads the caller's current role from D1", async () => {
    const user = await createUser(auth, "Identity Owner");
    const membership = await membershipOf(user.id);

    expect(membership.role).toBe("owner");

    const tenant = await resolveTenant(
      env.AUTH_DB,
      {
        userId: user.id,
        clientId: "client-1",
        orgId: membership.organizationId,
        scopes: ["openid"],
      },
      routingFor,
    );

    expect(tenant).toEqual({
      userId: user.id,
      clientId: "client-1",
      orgId: membership.organizationId,
      scopes: ["openid"],
      role: "owner",
      tier: "shared",
      routing: {
        orgId: membership.organizationId,
        tier: "shared",
        databaseBinding: "SHARED_DB",
      },
    });
  });

  it("refuses a user who is not a member of the claimed company", async () => {
    const user = await createUser(auth, "Identity Outsider");

    await expect(
      resolveTenant(
        env.AUTH_DB,
        {
          userId: user.id,
          clientId: "client-1",
          orgId: `org_${crypto.randomUUID()}`,
          scopes: [],
        },
        routingFor,
      ),
    ).rejects.toMatchObject({ reason: "not_a_member", status: 403 });
  });

  it("refuses a role this server does not know", async () => {
    const user = await createUser(auth, "Identity Odd Role");
    const membership = await membershipOf(user.id);

    await env.AUTH_DB.prepare(
      "UPDATE member SET role = ? WHERE userId = ? AND organizationId = ?",
    )
      .bind("superuser", user.id, membership.organizationId)
      .run();

    await expect(
      resolveTenant(
        env.AUTH_DB,
        {
          userId: user.id,
          clientId: "client-1",
          orgId: membership.organizationId,
          scopes: [],
        },
        routingFor,
      ),
    ).rejects.toMatchObject({ reason: "unknown_role", status: 403 });
  });

  it("refuses a company with no routing record", async () => {
    const user = await createUser(auth, "Identity Unrouted");
    const membership = await membershipOf(user.id);

    await expect(
      resolveTenant(
        env.AUTH_DB,
        {
          userId: user.id,
          clientId: "client-1",
          orgId: membership.organizationId,
          scopes: [],
        },
        async () => null,
      ),
    ).rejects.toMatchObject({ reason: "unknown_tenant", status: 403 });
  });

  it("reports a database failure without leaking its cause", async () => {
    const failing = {
      prepare() {
        throw new Error("D1_ERROR: SELECT secret FROM somewhere");
      },
    } as unknown as D1Database;

    const error = await resolveTenant(
      failing,
      {
        userId: "user-1",
        clientId: "client-1",
        orgId: "org-1",
        scopes: [],
      },
      routingFor,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(IdentityError);
    expect(error).toMatchObject({ reason: "database_unavailable", status: 503 });
    expect(String((error as Error).message)).not.toContain("SELECT");
  });
});

describe("tenant-scoped keys", () => {
  const tenant = { orgId: "org-1", userId: "user-1" };

  it("puts the company and user in the key", () => {
    expect(tenantKey(tenant)).toBe("org:org-1:user:user-1");
  });

  it("gives different users different keys", () => {
    expect(tenantKey({ orgId: "org-1", userId: "user-2" })).not.toBe(
      tenantKey(tenant),
    );
  });

  it("refuses a malformed tenant attached to auth info with a typed error", () => {
    const missing = (() => {
      try {
        tenantFromAuthInfo(undefined);
      } catch (error) {
        return error;
      }
      return undefined;
    })();

    expect(missing).toBeInstanceOf(IdentityError);
    expect(missing).toMatchObject({ reason: "missing_identity", status: 401 });

    const malformed = (() => {
      try {
        tenantFromAuthInfo({
          token: "t",
          clientId: "c",
          scopes: [],
          extra: { tenant: { userId: "u", orgId: "o" } },
        });
      } catch (error) {
        return error;
      }
      return undefined;
    })();

    expect(malformed).toBeInstanceOf(IdentityError);
    expect(malformed).toMatchObject({ reason: "missing_identity", status: 401 });
    // The refusal names no value from the caller's token or tenant context.
    expect(String((malformed as Error).message)).not.toContain("user-1");
    expect(String((malformed as Error).message)).not.toContain("org-1");
  });

  it("refuses a tenant with an unknown role or blank identifiers", () => {
    const base = {
      userId: "user-1",
      orgId: "org-1",
      clientId: "client-1",
      scopes: ["openid"],
      role: "owner",
    };

    for (const tenant of [
      { ...base, role: "superuser" },
      { ...base, role: undefined },
      { ...base, userId: "" },
      { ...base, orgId: "   " },
      { ...base, clientId: undefined },
      { ...base, scopes: "openid" },
    ]) {
      expect(() =>
        tenantFromAuthInfo({
          token: "t",
          clientId: "c",
          scopes: [],
          extra: { tenant },
        }),
      ).toThrow(IdentityError);
    }
  });

  it("round-trips a tenant through auth info", () => {
    const authInfo = withTenant(
      { token: "t", clientId: "client-1", scopes: ["openid"] },
      { ...tenant, clientId: "client-1", scopes: ["openid"], role: "admin", tier: "shared", routing: { orgId: "org-1", tier: "shared", databaseBinding: "SHARED_DB" } },
    );

    expect(tenantFromAuthInfo(authInfo)).toMatchObject({
      orgId: "org-1",
      userId: "user-1",
      role: "admin",
    });
  });

  it("lets owners and admins manage members, not members", () => {
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
    expect(canManageMembers("member")).toBe(false);
  });
});
