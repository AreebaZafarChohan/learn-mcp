import type { AuthInfo } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import {
  IdentityError,
  resolveTenant,
  tenantFromAuthInfo,
  type TenantContext,
  type VerifiedIdentity,
} from "../../src/identity";
import {
  TenantTierError,
  UNRESOLVED_TIER_SOURCE,
  requireTier,
  resolveTenantTier,
  withTier,
} from "../../src/tenancy";

/**
 * The tier is tenant metadata, never identity input.
 *
 * These tests prove that a missing or unknown tier is refused rather than
 * treated as `shared`, and that membership and role are read from D1 on every
 * request (nothing is memoized).
 */

const BASE: TenantContext = {
  userId: "user-1",
  clientId: "client-1",
  orgId: "org-a",
  scopes: ["openid"],
  role: "member",
  tier: null,
  routing: null,
};

/** The routing record the request lifecycle would read from D1. */
const routing = async (orgId: string) => ({
  orgId,
  tier: "shared" as const,
  databaseBinding: "SHARED_DB",
});

const IDENTITY: VerifiedIdentity = {
  userId: "user-1",
  clientId: "client-1",
  orgId: "org-a",
  scopes: ["openid"],
};

describe("requireTier", () => {
  it("accepts a shared company", () => {
    expect(requireTier({ ...BASE, tier: "shared" }).tier).toBe("shared");
  });

  it("accepts a dedicated enterprise company", () => {
    expect(requireTier({ ...BASE, tier: "enterprise" }).tier).toBe("enterprise");
  });

  it("fails closed when the tier is missing", () => {
    expect(() => requireTier(BASE)).toThrow(TenantTierError);
  });

  it("fails closed when the tier is unknown", () => {
    const unknown = { ...BASE, tier: "gold" as unknown as TenantContext["tier"] };
    expect(() => requireTier(unknown)).toThrow(TenantTierError);
  });
});

describe("resolveTenantTier", () => {
  it("reads the tier from the trusted source", async () => {
    expect(await resolveTenantTier(async () => "enterprise", "org-a")).toBe(
      "enterprise",
    );
  });

  it("fails closed when the source knows no tier", async () => {
    await expect(
      resolveTenantTier(async () => null, "org-a"),
    ).rejects.toThrow(TenantTierError);
  });

  it("fails closed when the source returns an unknown value", async () => {
    await expect(
      resolveTenantTier(async () => "gold" as never, "org-a"),
    ).rejects.toThrow(TenantTierError);
  });

  it("fails closed when the source fails, without echoing the company", async () => {
    const failure = resolveTenantTier(async () => {
      throw new Error("connection to ep-example failed for org-a");
    }, "org-a");

    await expect(failure).rejects.toThrow(TenantTierError);
    await expect(failure).rejects.not.toThrow(/org-a|ep-example/);
  });

  it("fails closed for a missing company", async () => {
    await expect(resolveTenantTier(async () => "shared", "")).rejects.toThrow(
      TenantTierError,
    );
  });

  it("the unresolved integration point refuses every company", async () => {
    await expect(
      resolveTenantTier(UNRESOLVED_TIER_SOURCE, "org-a"),
    ).rejects.toThrow(TenantTierError);
  });

  it("withTier returns a context narrowed to a known tier", async () => {
    const tiered = await withTier(BASE, async () => "shared");
    expect(tiered.tier).toBe("shared");
    expect(tiered.orgId).toBe("org-a");
  });
});

describe("tenantFromAuthInfo routing context", () => {
  function authInfo(tenant: Record<string, unknown>): AuthInfo {
    return {
      token: "test-token",
      clientId: "client-1",
      scopes: [],
      resource: new URL("https://stockroom.test/mcp"),
      extra: { tenant },
    };
  }

  const valid = {
    userId: "user-1",
    orgId: "org-a",
    clientId: "client-1",
    role: "member",
    scopes: ["openid"],
    tier: "shared",
    routing: { orgId: "org-a", tier: "shared", databaseBinding: "SHARED_DB" },
  };

  it("accepts a shared context whose routing record matches", () => {
    expect(tenantFromAuthInfo(authInfo(valid))).toMatchObject({
      tier: "shared",
      routing: {
        orgId: "org-a",
        tier: "shared",
        databaseBinding: "SHARED_DB",
      },
    });
  });

  it("accepts an enterprise context whose routing record matches", () => {
    const tenant = {
      ...valid,
      tier: "enterprise",
      routing: {
        orgId: "org-a",
        tier: "enterprise",
        databaseBinding: "ENTERPRISE_DB",
      },
    };

    expect(tenantFromAuthInfo(authInfo(tenant)).tier).toBe("enterprise");
  });

  it("refuses a routing record for another company", () => {
    expect(() =>
      tenantFromAuthInfo(
        authInfo({ ...valid, routing: { ...valid.routing, orgId: "org-b" } }),
      ),
    ).toThrow(IdentityError);
  });

  it("refuses a shared tier paired with the enterprise binding", () => {
    expect(() =>
      tenantFromAuthInfo(
        authInfo({
          ...valid,
          routing: { ...valid.routing, databaseBinding: "ENTERPRISE_DB" },
        }),
      ),
    ).toThrow(IdentityError);
  });

  it("refuses an enterprise tier paired with the shared binding", () => {
    const tenant = {
      ...valid,
      tier: "enterprise",
      routing: {
        orgId: "org-a",
        tier: "enterprise",
        databaseBinding: "SHARED_DB",
      },
    };

    expect(() => tenantFromAuthInfo(authInfo(tenant))).toThrow(IdentityError);
  });

  it("refuses a missing routing record", () => {
    const { routing: _routing, ...withoutRouting } = valid;

    expect(() => tenantFromAuthInfo(authInfo(withoutRouting))).toThrow(
      IdentityError,
    );
  });

  it("refuses an invalid tier", () => {
    expect(() =>
      tenantFromAuthInfo(authInfo({ ...valid, tier: "gold" })),
    ).toThrow(IdentityError);
  });
});

/**
 * A D1 stand-in that answers from a script and counts statements. Each entry is
 * the membership row for one request, so a second request can return a
 * different role or none.
 */
function scriptedD1(answers: Array<{ role: string } | null>): {
  db: D1Database;
  queries: () => number;
} {
  let queries = 0;

  const db = {
    prepare() {
      const answer = answers[queries] ?? null;
      queries += 1;
      const statement = {
        bind: () => statement,
        first: async () => answer,
      };
      return statement;
    },
  };

  return { db: db as unknown as D1Database, queries: () => queries };
}

describe("membership and role are read on every request", () => {
  it("queries D1 per request and never caches the role", async () => {
    const { db, queries } = scriptedD1([
      { role: "admin" },
      { role: "member" },
    ]);

    const first = await resolveTenant(db, IDENTITY, routing);
    const second = await resolveTenant(db, IDENTITY, routing);

    expect(queries()).toBe(2);
    expect(first.role).toBe("admin");
    expect(second.role).toBe("member");
  });

  it("refuses a removed membership on the next request", async () => {
    const { db } = scriptedD1([{ role: "owner" }, null]);

    expect((await resolveTenant(db, IDENTITY, routing)).role).toBe("owner");
    await expect(resolveTenant(db, IDENTITY, routing)).rejects.toMatchObject({
      reason: "not_a_member",
    });
  });

  it("refuses an unknown role", async () => {
    const { db } = scriptedD1([{ role: "superuser" }]);
    await expect(resolveTenant(db, IDENTITY, routing)).rejects.toMatchObject({
      reason: "unknown_role",
    });
  });
});
