import { describe, expect, it } from "vitest";
import {
  CONNECTED_ROLE_RLS_SQL,
  ConnectorRoleError,
  assertConnectorRoleDoesNotBypassRls,
} from "../src/connector-role";
import type { Queryable, SqlRow } from "../src/sales-db";

type Call = { sql: string; params?: unknown[] };

/** A Queryable that records each call and answers with the supplied rows. */
function fakeDatabase(rows: SqlRow[], calls: Call[] = []): Queryable {
  return {
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows };
    },
  };
}

/** A Queryable whose inspection query fails, like a lost connection. */
function failingDatabase(): Queryable {
  return {
    async query() {
      throw Object.assign(new Error("connection lost to the host"), {
        code: "08006",
      });
    },
  };
}

const SAFE_ROLE: SqlRow = {
  rolname: "stockroom_app",
  rolbypassrls: false,
  rolsuper: false,
};

describe("assertConnectorRoleDoesNotBypassRls", () => {
  it("passes when the connected role does not bypass row-level security", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(fakeDatabase([SAFE_ROLE])),
    ).resolves.toBeUndefined();
  });

  it("accepts the text form of false", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(
        fakeDatabase([{ ...SAFE_ROLE, rolbypassrls: "false", rolsuper: "false" }]),
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects when the connected role bypasses row-level security", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(
        fakeDatabase([{ ...SAFE_ROLE, rolbypassrls: true }]),
      ),
    ).rejects.toThrow(ConnectorRoleError);
  });

  it("rejects the text form of true", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(
        fakeDatabase([{ ...SAFE_ROLE, rolbypassrls: "true" }]),
      ),
    ).rejects.toThrow(/BYPASSRLS/);
  });

  it("rejects a superuser even when BYPASSRLS is not listed", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(
        fakeDatabase([{ ...SAFE_ROLE, rolsuper: true }]),
      ),
    ).rejects.toThrow(/superuser/);
  });

  it("rejects when the connected role is missing", async () => {
    await expect(
      assertConnectorRoleDoesNotBypassRls(fakeDatabase([])),
    ).rejects.toThrow(/not found/);
  });

  it("rejects when the role cannot be inspected, without echoing the database error", async () => {
    const failure = assertConnectorRoleDoesNotBypassRls(failingDatabase());

    await expect(failure).rejects.toThrow(ConnectorRoleError);
    await expect(failure).rejects.not.toThrow(/connection lost|host/);
  });

  it("reads the connected role from pg_roles with a fixed statement", async () => {
    const calls: Call[] = [];

    await assertConnectorRoleDoesNotBypassRls(fakeDatabase([SAFE_ROLE], calls));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toBe(CONNECTED_ROLE_RLS_SQL);
    expect(calls[0]?.sql).toContain("pg_roles");
    expect(calls[0]?.sql).toContain("current_user");
    expect(calls[0]?.sql).not.toContain("stockroom_app");
    expect(calls[0]?.params).toBeUndefined();
  });
});
