import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { TenantContext } from "../src/identity";
import { tenantUserObjectName } from "../src/tenancy";

/**
 * Unit tests for the per-user Durable Object naming.
 *
 * Two users with the same user ID in different companies must never share
 * an object: the object name contains the company, so it differs.
 */

function tenantOf(
  orgId: string,
  userId: string,
): Pick<TenantContext, "orgId" | "userId"> {
  return { orgId, userId };
}

describe("tenantUserObjectName", () => {
  it("names the object from the verified company and user IDs", () => {
    expect(
      tenantUserObjectName(tenantOf("org-acme", "user-1")),
    ).toBe("org:org-acme:user:user-1");
  });

  it("never shares an object for the same user ID in different companies", () => {
    const acme = tenantUserObjectName(tenantOf("org-acme", "user-1"));
    const northwind = tenantUserObjectName(
      tenantOf("org-northwind", "user-1"),
    );
    expect(acme).not.toBe(northwind);
  });

  it("is deterministic for the same verified tenant", () => {
    expect(
      tenantUserObjectName(tenantOf("org-acme", "user-1")),
    ).toBe(tenantUserObjectName(tenantOf("org-acme", "user-1")));
  });

  it("encodes IDs so the separators stay unambiguous", () => {
    // An org ID containing ":" must not collide with another segment list.
    expect(
      tenantUserObjectName(tenantOf("org:a", "user:b")),
    ).toBe("org:org%3Aa:user:user%3Ab");
  });

  it("gives the two same-user-ID tenants different objects", () => {
    // The USER_STATE binding exists in the test runtime because the
    // cloudflare.config.ts declares it.
    const ns = env.USER_STATE;
    const acme = ns.getByName(
      tenantUserObjectName(tenantOf("org-acme", "user-1")),
    );
    const northwind = ns.getByName(
      tenantUserObjectName(tenantOf("org-northwind", "user-1")),
    );
    expect(acme.id.toString()).not.toBe(northwind.id.toString());
  });
});
