import { describe, expect, it } from "vitest";
import { tenantKey as handlerTenantKey } from "../../src/identity";
import {
  MAX_SEGMENT_LENGTH,
  tenantEnvelope,
  tenantKey,
  tenantObjectName,
} from "../../src/tenancy";

/**
 * Naming helpers must be company-scoped, deterministic and collision-safe.
 *
 * A collision here would let two companies share one KV entry or one Durable
 * Object, so the delimiter tests matter as much as the happy path.
 */

const CTX = { orgId: "org-a", userId: "user-1" };
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe("tenantKey", () => {
  it("scopes every key to the company", () => {
    expect(tenantKey(CTX, "settings")).toBe("org:org-a:settings");
    expect(tenantKey(CTX)).toBe("org:org-a");
  });

  it("is deterministic", () => {
    expect(tenantKey(CTX, "settings")).toBe(tenantKey(CTX, "settings"));
  });

  it("keeps two companies apart", () => {
    expect(tenantKey({ orgId: "org-a" }, "settings")).not.toBe(
      tenantKey({ orgId: "org-b" }, "settings"),
    );
  });

  it("cannot be made to collide with a delimiter inside a segment", () => {
    expect(tenantKey({ orgId: "a:b" }, "c")).not.toBe(
      tenantKey({ orgId: "a" }, "b:c"),
    );
    expect(tenantKey({ orgId: "a" }, "b:c")).not.toBe(
      tenantKey({ orgId: "a" }, "b", "c"),
    );
  });

  it("cannot be made to collide with percent-encoding", () => {
    expect(tenantKey({ orgId: "a%3Ab" })).not.toBe(tenantKey({ orgId: "a:b" }));
  });

  it("encodes unusual characters", () => {
    expect(tenantKey({ orgId: "org/../a b" }, "settings")).toBe(
      "org:org%2F..%2Fa%20b:settings",
    );
  });

  it("rejects empty or whitespace-only segments", () => {
    expect(() => tenantKey({ orgId: "" }, "settings")).toThrow(TypeError);
    expect(() => tenantKey({ orgId: "   " }, "settings")).toThrow(TypeError);
    expect(() => tenantKey(CTX, "")).toThrow(TypeError);
    expect(() => tenantKey(CTX, "   ")).toThrow(TypeError);
  });

  it("rejects an oversized segment rather than truncating it", () => {
    expect(() => tenantKey(CTX, "a".repeat(MAX_SEGMENT_LENGTH + 1))).toThrow(
      TypeError,
    );
  });

  it("rejects a non-string segment", () => {
    expect(() => tenantKey(CTX, 7 as unknown as string)).toThrow(TypeError);
  });

  it("does not accept a bare tenant ID in place of the context", () => {
    // @ts-expect-error -- a raw tenant id is not a TenantContext
    expect(() => tenantKey("org-b", "settings")).toThrow(TypeError);
  });

  it("keeps the existing per-tenant handler key unchanged", () => {
    // The MCP handler registry still uses this company-and-user key; the new
    // storage helper above must not have changed its meaning.
    expect(handlerTenantKey({ orgId: "org-a", userId: "user-1" })).toBe(
      "org:org-a:user:user-1",
    );
  });
});

describe("tenantObjectName", () => {
  it("derives the name from the company only", () => {
    expect(tenantObjectName(CTX)).toBe("org:org-a");
  });

  it("is deterministic", () => {
    expect(tenantObjectName(CTX)).toBe(tenantObjectName(CTX));
  });

  it("keeps two companies apart", () => {
    expect(tenantObjectName({ orgId: "org-a" })).not.toBe(
      tenantObjectName({ orgId: "org-b" }),
    );
  });

  it("cannot collide through a delimiter", () => {
    expect(tenantObjectName({ orgId: "a:b" })).not.toBe(
      tenantObjectName({ orgId: "a" }),
    );
  });

  it("leaks no user information", () => {
    expect(tenantObjectName(CTX)).not.toContain("user-1");
  });

  it("rejects an empty company", () => {
    expect(() => tenantObjectName({ orgId: "" })).toThrow(TypeError);
    expect(() => tenantObjectName({ orgId: "   " })).toThrow(TypeError);
  });

  it("rejects an oversized company", () => {
    expect(() =>
      tenantObjectName({ orgId: "a".repeat(MAX_SEGMENT_LENGTH + 1) }),
    ).toThrow(TypeError);
  });
});

describe("tenantEnvelope", () => {
  it("derives identity from the verified context", () => {
    const envelope = tenantEnvelope(CTX);
    expect(envelope.orgId).toBe("org-a");
    expect(envelope.userId).toBe("user-1");
    expect(envelope.requestId).toMatch(UUID);
  });

  it("generates a fresh request ID each time", () => {
    expect(tenantEnvelope(CTX).requestId).not.toBe(
      tenantEnvelope(CTX).requestId,
    );
  });

  it("cannot have its request ID controlled by the caller", () => {
    const callerControlled = {
      orgId: "org-a",
      userId: "user-1",
      requestId: "attacker-chosen",
    };

    const envelope = tenantEnvelope(callerControlled);

    expect(envelope.requestId).not.toBe("attacker-chosen");
    expect(envelope.requestId).toMatch(UUID);
    expect(Object.keys(envelope).sort()).toEqual([
      "orgId",
      "requestId",
      "userId",
    ]);
  });

  it("is frozen, so a handler cannot rewrite the tenant it carries", () => {
    expect(Object.isFrozen(tenantEnvelope(CTX))).toBe(true);
  });

  it("rejects a context without a company or user", () => {
    expect(() => tenantEnvelope({ orgId: "", userId: "user-1" })).toThrow(
      TypeError,
    );
    expect(() => tenantEnvelope({ orgId: "org-a", userId: "" })).toThrow(
      TypeError,
    );
  });
});
