import type { Client } from "pg";
import { describe, expect, it } from "vitest";
import {
  CONNECTED_ROLE_RLS_SQL,
  ConnectorRoleError,
} from "../src/connector-role";
import type { TenantContext } from "../src/identity";
import {
  READ_ONLY_TRANSACTION,
  runForTenant,
  TENANT_SETTING_SQL,
  WRITE_TRANSACTION,
  type Queryable,
  type SqlRow,
} from "../src/sales-db";
import { forTenant } from "../src/tenant-db";

/**
 * Unit tests for the tenant transaction wrapper.
 *
 * A fake `Queryable` proves the transaction's statement order, the tenant
 * parameter and the rollback. It proves nothing about PostgreSQL: whether
 * `set_config` and the policies accept these statements is tested in
 * `test-integration/rls-matrix.test.ts`.
 */

type Call = { sql: string; params: unknown[] };

const TENANT: TenantContext = {
  userId: "user-1",
  clientId: "client-1",
  orgId: "org-a",
  scopes: ["openid"],
  role: "member",
  tier: "shared",
  routing: {
    orgId: "org-a",
    tier: "shared",
    databaseBinding: "SHARED_DB",
  },
};

function fakeQueryable(
  handler: (sql: string) => SqlRow[] = () => [],
): Queryable & { calls: Call[] } {
  const calls: Call[] = [];

  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql) };
    },
  };
}

type ClientCall = { sql: string; params: unknown[] };

/**
 * A `pg.Client` stand-in that records the lifecycle and every parameter.
 *
 * It answers the connector-role check like a least-privilege connection, or,
 * with `bypass`, like a role that skips row-level security.
 */
function fakeClient(
  calls: ClientCall[],
  failOn?: string,
  options: { bypass?: boolean } = {},
): Client {
  const client = {
    async connect() {
      calls.push({ sql: "connect", params: [] });
    },
    async query(text: string, params: unknown[] = []) {
      calls.push({ sql: text, params });
      if (failOn !== undefined && text === failOn) {
        throw Object.assign(new Error("simulated failure"), { code: "23514" });
      }
      if (text === CONNECTED_ROLE_RLS_SQL) {
        return {
          rows: [
            {
              rolname: "stockroom_app",
              rolbypassrls: options.bypass === true,
              rolsuper: false,
            },
          ],
        };
      }
      return { rows: [] };
    },
    async end() {
      calls.push({ sql: "end", params: [] });
    },
  };

  return client as unknown as Client;
}

describe("runForTenant", () => {
  it("sets the tenant first, with a parameterized transaction-local setting", async () => {
    const db = fakeQueryable();

    const value = await runForTenant(db, "org-a", (queryable) =>
      queryable.query("SELECT tool"),
    );

    expect(value).toEqual({ rows: [] });
    expect(db.calls.map((call) => call.sql)).toEqual([
      WRITE_TRANSACTION.begin,
      TENANT_SETTING_SQL,
      "SELECT tool",
      WRITE_TRANSACTION.commit,
    ]);
    expect(db.calls[1]?.params).toEqual(["org-a"]);
    expect(TENANT_SETTING_SQL).toContain("$1");
    expect(TENANT_SETTING_SQL).toContain("true");
    expect(TENANT_SETTING_SQL).not.toContain("org-a");
  });

  it("marks read tools read-only before setting the tenant", async () => {
    const db = fakeQueryable();

    await runForTenant(
      db,
      "org-a",
      (queryable) => queryable.query("SELECT read"),
      { readOnly: true },
    );

    expect(db.calls.map((call) => call.sql)).toEqual([
      WRITE_TRANSACTION.begin,
      READ_ONLY_TRANSACTION.readOnly,
      TENANT_SETTING_SQL,
      "SELECT read",
      WRITE_TRANSACTION.commit,
    ]);
  });

  it("rolls back and rethrows when the tool fails", async () => {
    const db = fakeQueryable((sql) => {
      if (sql === "SELECT broken") throw new Error("query failed");
      return [];
    });

    await expect(
      runForTenant(db, "org-a", (queryable) => queryable.query("SELECT broken")),
    ).rejects.toThrow("query failed");

    const statements = db.calls.map((call) => call.sql);
    expect(statements).toContain(TENANT_SETTING_SQL);
    expect(statements.at(-1)).toBe(WRITE_TRANSACTION.rollback);
    expect(statements).not.toContain(WRITE_TRANSACTION.commit);
  });
});

describe("forTenant", () => {
  const bindings = {
    HYPERDRIVE: {
      connectionString: "postgres://example/test",
    } as Hyperdrive,
  };

  it("takes the company from the context and closes the client", async () => {
    const calls: ClientCall[] = [];

    const value = await forTenant(
      TENANT,
      (queryable) => queryable.query("SELECT tool"),
      { bindings, createClient: () => fakeClient(calls) },
    );

    expect(value).toEqual({ rows: [] });
    expect(calls.map((call) => call.sql)).toEqual([
      "connect",
      CONNECTED_ROLE_RLS_SQL,
      WRITE_TRANSACTION.begin,
      TENANT_SETTING_SQL,
      "SELECT tool",
      WRITE_TRANSACTION.commit,
      "end",
    ]);
    expect(calls[3]?.params).toEqual(["org-a"]);
  });

  it("keeps read tools read-only", async () => {
    const calls: ClientCall[] = [];

    await forTenant(TENANT, (queryable) => queryable.query("SELECT read"), {
      readOnly: true,
      bindings,
      createClient: () => fakeClient(calls),
    });

    expect(calls.map((call) => call.sql)).toContain(
      READ_ONLY_TRANSACTION.readOnly,
    );
  });

  it("rolls back and still closes the client on failure", async () => {
    const calls: ClientCall[] = [];

    await expect(
      forTenant(TENANT, (queryable) => queryable.query("SELECT broken"), {
        bindings,
        createClient: () => fakeClient(calls, "SELECT broken"),
      }),
    ).rejects.toThrow("simulated failure");

    expect(calls.map((call) => call.sql)).toEqual([
      "connect",
      CONNECTED_ROLE_RLS_SQL,
      WRITE_TRANSACTION.begin,
      TENANT_SETTING_SQL,
      "SELECT broken",
      WRITE_TRANSACTION.rollback,
      "end",
    ]);
  });

  it("refuses a connection whose role can bypass row-level security", async () => {
    const calls: ClientCall[] = [];

    await expect(
      forTenant(TENANT, (queryable) => queryable.query("SELECT tool"), {
        bindings,
        createClient: () => fakeClient(calls, undefined, { bypass: true }),
      }),
    ).rejects.toThrow(ConnectorRoleError);

    // The tool never ran, and the client was still closed.
    expect(calls.map((call) => call.sql)).toEqual([
      "connect",
      CONNECTED_ROLE_RLS_SQL,
      "end",
    ]);
  });

  it("routes an enterprise company only to the enterprise binding", async () => {
    const connectTo: string[] = [];
    const shared = { connectionString: "postgres://shared/test" } as Hyperdrive;
    const enterprise = {
      connectionString: "postgres://enterprise/test",
    } as Hyperdrive;

    await forTenant(
      {
        ...TENANT,
        tier: "enterprise",
        routing: {
          orgId: "org-a",
          tier: "enterprise",
          databaseBinding: "ENTERPRISE_DB",
        },
      },
      (queryable) => queryable.query("SELECT tool"),
      {
        bindings: { HYPERDRIVE: shared, ENTERPRISE_HYPERDRIVE: enterprise },
        createClient: (bindings) => {
          connectTo.push(bindings.HYPERDRIVE?.connectionString ?? "");
          return fakeClient([]);
        },
      },
    );

    expect(connectTo).toEqual(["postgres://enterprise/test"]);
  });

  it("does not need the shared binding for an enterprise company", async () => {
    const connectTo: string[] = [];
    const enterprise = {
      connectionString: "postgres://enterprise/test",
    } as Hyperdrive;

    await forTenant(
      {
        ...TENANT,
        tier: "enterprise",
        routing: {
          orgId: "org-a",
          tier: "enterprise",
          databaseBinding: "ENTERPRISE_DB",
        },
      },
      (queryable) => queryable.query("SELECT tool"),
      {
        bindings: { ENTERPRISE_HYPERDRIVE: enterprise },
        createClient: (bindings) => {
          connectTo.push(bindings.HYPERDRIVE?.connectionString ?? "");
          return fakeClient([]);
        },
      },
    );

    expect(connectTo).toEqual(["postgres://enterprise/test"]);
  });

  it("refuses an enterprise company when the enterprise binding is missing", async () => {
    await expect(
      forTenant(
        {
          ...TENANT,
          tier: "enterprise",
          routing: {
            orgId: "org-a",
            tier: "enterprise",
            databaseBinding: "ENTERPRISE_DB",
          },
        },
        (queryable) => queryable.query("SELECT tool"),
        {
          bindings: {
            HYPERDRIVE: { connectionString: "postgres://shared/test" } as Hyperdrive,
          },
          createClient: () => fakeClient([]),
        },
      ),
    ).rejects.toThrow();
  });

  it("refuses a company with no routing record", async () => {
    await expect(
      forTenant(
        { ...TENANT, tier: null, routing: null },
        (queryable) => queryable.query("SELECT tool"),
        { bindings, createClient: () => fakeClient([]) },
      ),
    ).rejects.toThrow();
  });

  it("keeps concurrent tenant contexts on their own clients", async () => {
    const callsA: ClientCall[] = [];
    const callsB: ClientCall[] = [];

    // Two requests overlap: each must set only its own company on its own
    // connection, with no module-level state carrying one into the other.
    await Promise.all([
      forTenant(
        {
          ...TENANT,
          orgId: "org-a",
          routing: { orgId: "org-a", tier: "shared", databaseBinding: "SHARED_DB" },
        },
        (queryable) => queryable.query("SELECT a"),
        { bindings, createClient: () => fakeClient(callsA) },
      ),
      forTenant(
        {
          ...TENANT,
          orgId: "org-b",
          routing: { orgId: "org-b", tier: "shared", databaseBinding: "SHARED_DB" },
        },
        (queryable) => queryable.query("SELECT b"),
        { bindings, createClient: () => fakeClient(callsB) },
      ),
    ]);

    const tenantSettings = (calls: ClientCall[]): unknown[] =>
      calls
        .filter((call) => call.sql === TENANT_SETTING_SQL)
        .map((call) => call.params[0]);

    expect(tenantSettings(callsA)).toEqual(["org-a"]);
    expect(tenantSettings(callsB)).toEqual(["org-b"]);
    // And each query ran only after its own setting.
    expect(callsA.map((call) => call.sql)).toContain("SELECT a");
    expect(callsB.map((call) => call.sql)).toContain("SELECT b");
  });
});
