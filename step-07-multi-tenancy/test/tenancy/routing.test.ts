import { describe, expect, it } from "vitest";
import { TenantTierError, resolveTenantTier } from "../../src/tenancy";
import {
  ENTERPRISE_DATABASE_BINDING,
  SHARED_DATABASE_BINDING,
  TenantRoutingError,
  d1TenantTierSource,
  readTenantRoutingRecord,
  routeTenantDatabase,
  type TenantDatabaseBindings,
  type TenantRoutingRecord,
} from "../../src/tenant-router";

/**
 * The routing table reader and the symbolic router, with fakes only.
 *
 * These tests prove the decision logic and the fail-closed cases. They prove
 * nothing about a real D1 database or a real Hyperdrive binding, neither of
 * which exists in this foundation.
 */

type ScriptedRow = Record<string, unknown> | null | Error;

/** A D1 stand-in that answers from a script and records every statement. */
function routingD1(script: ScriptedRow[]): {
  db: D1Database;
  calls: Array<{ sql: string; params: unknown[] }>;
} {
  const calls: Array<{ sql: string; params: unknown[] }> = [];

  const db = {
    prepare(sql: string) {
      const call = { sql, params: [] as unknown[] };
      calls.push(call);

      const statement = {
        bind(...params: unknown[]) {
          call.params = params;
          return statement;
        },
        async first() {
          const answer = script[calls.length - 1] ?? null;
          if (answer instanceof Error) throw answer;
          return answer;
        },
      };

      return statement;
    },
  };

  return { db: db as unknown as D1Database, calls };
}

const SHARED = { connectionString: "postgres://shared.example/db" } as Hyperdrive;
const ENTERPRISE = {
  connectionString: "postgres://enterprise.example/db",
} as Hyperdrive;

const BOTH_BINDINGS: TenantDatabaseBindings = {
  shared: SHARED,
  enterprise: ENTERPRISE,
};

const CTX = { orgId: "org-a" };

const SHARED_RECORD: TenantRoutingRecord = {
  orgId: "org-a",
  tier: "shared",
  databaseBinding: SHARED_DATABASE_BINDING,
};

const ENTERPRISE_RECORD: TenantRoutingRecord = {
  orgId: "org-a",
  tier: "enterprise",
  databaseBinding: ENTERPRISE_DATABASE_BINDING,
};

describe("readTenantRoutingRecord", () => {
  it("reads and validates one company's record", async () => {
    const { db } = routingD1([
      { orgId: "org-a", tier: "enterprise", databaseBinding: "ENTERPRISE_DB" },
    ]);

    await expect(readTenantRoutingRecord(db, "org-a")).resolves.toEqual({
      orgId: "org-a",
      tier: "enterprise",
      databaseBinding: "ENTERPRISE_DB",
    });
  });

  it("binds the verified company as a parameter and reads every time", async () => {
    const { db, calls } = routingD1([
      { orgId: "org-a", tier: "shared", databaseBinding: "SHARED_DB" },
      { orgId: "org-a", tier: "shared", databaseBinding: "SHARED_DB" },
    ]);

    await readTenantRoutingRecord(db, "org-a");
    await readTenantRoutingRecord(db, "org-a");

    expect(calls).toHaveLength(2);
    expect(calls[0]?.params).toEqual(["org-a"]);
    expect(calls[0]?.sql).toContain("?");
    expect(calls[0]?.sql).not.toContain("org-a");
  });

  it("returns null for a company with no record", async () => {
    const { db } = routingD1([null]);
    await expect(readTenantRoutingRecord(db, "org-a")).resolves.toBeNull();
  });

  it("refuses an unknown tier", async () => {
    const { db } = routingD1([
      { orgId: "org-a", tier: "gold", databaseBinding: "SHARED_DB" },
    ]);
    await expect(readTenantRoutingRecord(db, "org-a")).rejects.toThrow(
      TenantRoutingError,
    );
  });

  it("refuses an empty binding name", async () => {
    const { db } = routingD1([
      { orgId: "org-a", tier: "shared", databaseBinding: "   " },
    ]);
    await expect(readTenantRoutingRecord(db, "org-a")).rejects.toThrow(
      TenantRoutingError,
    );
  });

  it("refuses a missing company", async () => {
    const { db } = routingD1([null]);
    await expect(readTenantRoutingRecord(db, "")).rejects.toThrow(
      TenantRoutingError,
    );
  });

  it("fails closed on a database error, without echoing it", async () => {
    const { db } = routingD1([
      new Error("SELECT failed at ep-example.neon.tech as neondb_owner"),
    ]);

    const failure = readTenantRoutingRecord(db, "org-a");
    await expect(failure).rejects.toThrow(TenantRoutingError);
    await expect(failure).rejects.not.toThrow(/ep-example|neondb_owner|SELECT/);
  });
});

describe("d1TenantTierSource", () => {
  it("returns the record's tier", async () => {
    const { db } = routingD1([
      { orgId: "org-a", tier: "enterprise", databaseBinding: "ENTERPRISE_DB" },
    ]);

    await expect(
      resolveTenantTier(d1TenantTierSource(db), "org-a"),
    ).resolves.toBe("enterprise");
  });

  it("fails closed when the company has no record", async () => {
    const { db } = routingD1([null]);
    await expect(
      resolveTenantTier(d1TenantTierSource(db), "org-a"),
    ).rejects.toThrow(TenantTierError);
  });

  it("fails closed when the record is invalid", async () => {
    const { db } = routingD1([
      { orgId: "org-a", tier: "gold", databaseBinding: "SHARED_DB" },
    ]);
    await expect(
      resolveTenantTier(d1TenantTierSource(db), "org-a"),
    ).rejects.toThrow(TenantTierError);
  });

  it("fails closed when D1 fails", async () => {
    const { db } = routingD1([new Error("database unavailable")]);
    await expect(
      resolveTenantTier(d1TenantTierSource(db), "org-a"),
    ).rejects.toThrow(TenantTierError);
  });
});

describe("routeTenantDatabase", () => {
  it("routes a shared company to the shared binding only", () => {
    const routed = routeTenantDatabase(CTX, SHARED_RECORD, BOTH_BINDINGS);
    expect(routed.bindingName).toBe(SHARED_DATABASE_BINDING);
    expect(routed.hyperdrive).toBe(SHARED);
  });

  it("routes an enterprise company to the enterprise binding only", () => {
    const routed = routeTenantDatabase(CTX, ENTERPRISE_RECORD, BOTH_BINDINGS);
    expect(routed.bindingName).toBe(ENTERPRISE_DATABASE_BINDING);
    expect(routed.hyperdrive).toBe(ENTERPRISE);
  });

  it("refuses a company with no routing record", () => {
    expect(() => routeTenantDatabase(CTX, null, BOTH_BINDINGS)).toThrow(
      TenantRoutingError,
    );
  });

  it("refuses an unknown tier", () => {
    const record = { ...SHARED_RECORD, tier: "gold" as never };
    expect(() => routeTenantDatabase(CTX, record, BOTH_BINDINGS)).toThrow(
      TenantRoutingError,
    );
  });

  it("refuses an unknown symbolic binding", () => {
    const record = { ...SHARED_RECORD, databaseBinding: "OTHER_DB" };
    expect(() => routeTenantDatabase(CTX, record, BOTH_BINDINGS)).toThrow(
      TenantRoutingError,
    );
  });

  it("refuses when the shared binding is not configured", () => {
    expect(() =>
      routeTenantDatabase(CTX, SHARED_RECORD, { enterprise: ENTERPRISE }),
    ).toThrow(TenantRoutingError);
  });

  it("refuses when the enterprise binding is not configured", () => {
    expect(() =>
      routeTenantDatabase(CTX, ENTERPRISE_RECORD, { shared: SHARED }),
    ).toThrow(TenantRoutingError);
  });

  it("refuses a shared company whose record names the enterprise binding", () => {
    const record = {
      ...SHARED_RECORD,
      databaseBinding: ENTERPRISE_DATABASE_BINDING,
    };
    expect(() => routeTenantDatabase(CTX, record, BOTH_BINDINGS)).toThrow(
      TenantRoutingError,
    );
  });

  it("refuses an enterprise company whose record names the shared binding", () => {
    const record = {
      ...ENTERPRISE_RECORD,
      databaseBinding: SHARED_DATABASE_BINDING,
    };
    expect(() => routeTenantDatabase(CTX, record, BOTH_BINDINGS)).toThrow(
      TenantRoutingError,
    );
  });

  it("refuses a record that belongs to another company", () => {
    // Even a caller who supplies routing metadata cannot redirect a verified
    // company to another company's database.
    const otherCompanyRecord = { ...SHARED_RECORD, orgId: "org-b" };
    expect(() =>
      routeTenantDatabase(CTX, otherCompanyRecord, BOTH_BINDINGS),
    ).toThrow(TenantRoutingError);
  });

  it("ignores caller-supplied routing fields beside the verified context", () => {
    const callerSupplied = {
      orgId: "org-a",
      tier: "enterprise",
      databaseBinding: ENTERPRISE_DATABASE_BINDING,
    };

    const routed = routeTenantDatabase(callerSupplied, SHARED_RECORD, BOTH_BINDINGS);

    expect(routed.bindingName).toBe(SHARED_DATABASE_BINDING);
    expect(routed.hyperdrive).toBe(SHARED);
  });

  it("never falls back to shared for an enterprise company", () => {
    // The enterprise binding is missing, but the shared one is present.
    const attempt = () =>
      routeTenantDatabase(CTX, ENTERPRISE_RECORD, { shared: SHARED });

    expect(attempt).toThrow(TenantRoutingError);
    try {
      attempt();
    } catch (error) {
      expect(error).not.toBe(SHARED);
    }
  });

  it("names no credential or host in its errors", () => {
    let caught: unknown;
    try {
      routeTenantDatabase(CTX, ENTERPRISE_RECORD, { shared: SHARED });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TenantRoutingError);
    const text = String(caught);
    expect(text).not.toContain("postgres://");
    expect(text).not.toContain("shared.example");
    expect(text).not.toContain("enterprise.example");
  });
});
