import { describe, expect, it, vi } from "vitest";
import { EVAL_POLICIES } from "../evals/policies";
import { DATABASE_IDENTITY_SQL } from "../src/embed-pipeline";
import { deterministicTestEmbedder } from "../src/embeddings";
import {
  assertReportDestinationAvailable,
  assertRuntimeRole,
  parseDbEvalOptions,
  preflightDbEval,
  RUNTIME_ROLE_SQL,
  runDatabaseBackedEval,
  targetById,
  TENANT_REFERENCE_EXISTS_SQL,
  validateReportOutputPath,
  type DbEvalClient,
  type DbEvalQuestion,
} from "../src/db-retrieval-eval";
import { SEARCH_POLICY_PASSAGES_SQL } from "../src/retrieval";
import {
  READ_ONLY_TRANSACTION,
  TENANT_SETTING_SQL,
  type SqlRow,
} from "../src/sales-db";

/**
 * Unit tests for the database-backed harness. Every client is a fake: no Neon
 * connection is opened, and no SQL reaches a server.
 */

const FIXTURE_ENV: Record<string, string> = {
  DB_EVAL_FIXTURE_ORG_SHARED_ACME: "fixture-shared-acme-org",
  DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND: "fixture-shared-northwind-org",
};

const ENV: Record<string, string> = {
  RUNTIME_DATABASE_URL_SHARED_DB: "postgres://runtime-shared",
  RUNTIME_DATABASE_URL_ENTERPRISE_DB: "postgres://runtime-enterprise",
  EXPECTED_NEON_PROJECT_ID: "project-expected",
  EXPECTED_NEON_BRANCH_ID: "branch-expected",
  EMBEDDING_PROVIDER: "test",
  ...FIXTURE_ENV,
};

const LEAST_PRIVILEGE_ROLE = {
  rolname: "stockroom_app",
  rolsuper: false,
  rolbypassrls: false,
  rolcreaterole: false,
  rolcanlogin: true,
};

const ACME_QUESTION: DbEvalQuestion = {
  id: "q-acme",
  companyId: "acme",
  question: "What are the standard credit terms?",
  expected: { outcome: "answerable", documentId: "credit", line: 1 },
  split: "baseline",
};

type Call = { sql: string; params: unknown[] };

function fakeClient(options: {
  database?: string;
  projectId?: string;
  branchId?: string;
  role?: typeof LEAST_PRIVILEGE_ROLE;
  searchRows?: SqlRow[];
  referenceExists?: boolean;
} = {}): DbEvalClient & { calls: Call[]; ended: () => boolean } {
  const calls: Call[] = [];
  let ended = false;

  return {
    calls,
    ended: () => ended,
    async query(sql, params = []) {
      calls.push({ sql, params });

      if (sql === DATABASE_IDENTITY_SQL) {
        return {
          rows: [
            {
              database: options.database ?? "neondb",
              ownerRole: "neondb_owner",
              projectId: options.projectId ?? "project-expected",
              branchId: options.branchId ?? "branch-expected",
            },
          ],
        };
      }

      if (sql === RUNTIME_ROLE_SQL) {
        return { rows: [options.role ?? LEAST_PRIVILEGE_ROLE] };
      }

      if (sql === SEARCH_POLICY_PASSAGES_SQL) {
        return { rows: options.searchRows ?? [] };
      }

      if (sql === TENANT_REFERENCE_EXISTS_SQL) {
        return { rows: [{ present: options.referenceExists ?? true }] };
      }

      return { rows: [] };
    },
    async end() {
      ended = true;
    },
  };
}

async function runOne(overrides: {
  environment?: Record<string, string | undefined>;
  client?: DbEvalClient;
  question?: DbEvalQuestion;
  retrieve?: Parameters<typeof runDatabaseBackedEval>[2]["retrieve"];
}) {
  const client = overrides.client ?? fakeClient();

  return runDatabaseBackedEval(
    {
      mode: "execute",
      dataset: "baseline",
      targetIds: ["shared:acme"],
    },
    [overrides.question ?? ACME_QUESTION],
    {
      environment: overrides.environment ?? ENV,
      policies: EVAL_POLICIES,
      embedder: deterministicTestEmbedder,
      threshold: 0.3,
      connect: async () => client,
      ...(overrides.retrieve === undefined ? {} : { retrieve: overrides.retrieve }),
    },
  );
}

describe("target allowlisting", () => {
  it("maps a valid tier and organization from fixture configuration", () => {
    expect(targetById("shared:acme", ENV)).toMatchObject({
      tier: "shared",
      database: "neondb",
      company: "acme",
      orgId: "fixture-shared-acme-org",
    });
    expect(targetById("enterprise:demo-company", ENV)).toMatchObject({
      tier: "enterprise",
      database: "stockroom_enterprise",
      company: "northwind",
    });
  });

  it("rejects unknown targets without echoing an organization ID", () => {
    const forged = "shared:forged-organization-id";
    expect(() => targetById("shared:not-a-tenant", ENV)).toThrow(
      /Unknown evaluation target/,
    );
    let message = "";
    try {
      parseDbEvalOptions(["--dataset", "baseline", "--target", forged]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/Unknown evaluation target/);
    expect(message).not.toContain("forged-organization-id");
  });

  it("rejects an organization ID on the command line even when it is configured", () => {
    expect(() =>
      parseDbEvalOptions([
        "--dataset",
        "baseline",
        "--target",
        "shared:fixture-shared-acme-org",
      ]),
    ).toThrow(/Unknown evaluation target/);
  });

  it("rejects an unknown tier", () => {
    expect(() => targetById("other:demo-company", ENV)).toThrow(/Unknown/);
    expect(() =>
      parseDbEvalOptions(["--dataset", "baseline", "--target", "other:demo-company"]),
    ).toThrow(/Unknown/);
  });

  it("keeps the same organization ID separate across tiers", () => {
    const shared = targetById("shared:demo-company", ENV);
    const enterprise = targetById("enterprise:demo-company", ENV);

    expect(shared.orgId).toBe(enterprise.orgId);
    expect(shared.tier).not.toBe(enterprise.tier);
    expect(shared.database).not.toBe(enterprise.database);
    expect(shared.id).not.toBe(enterprise.id);
  });
});

describe("fixture organization environment configuration", () => {
  it("refuses a missing mapping by variable name and opens no connection", async () => {
    const environment = {
      ...ENV,
      DB_EVAL_FIXTURE_ORG_SHARED_ACME: undefined,
    };
    const options = {
      mode: "preflight" as const,
      dataset: "baseline" as const,
      targetIds: ["shared:acme"],
    };
    const preflight = preflightDbEval(
      options,
      environment,
      [ACME_QUESTION],
      EVAL_POLICIES,
    );

    expect(preflight.ready).toBe(false);
    expect(preflight.missing).toEqual(["DB_EVAL_FIXTURE_ORG_SHARED_ACME"]);
    expect(() => targetById("shared:acme", environment)).toThrow(
      /Missing fixture organization setting DB_EVAL_FIXTURE_ORG_SHARED_ACME/,
    );
    const connect = vi.fn();
    await expect(
      runDatabaseBackedEval(options, [ACME_QUESTION], {
        environment,
        policies: EVAL_POLICIES,
        embedder: deterministicTestEmbedder,
        threshold: 0.3,
        connect,
      }),
    ).rejects.toThrow(/DB_EVAL_FIXTURE_ORG_SHARED_ACME/);
    expect(connect).not.toHaveBeenCalled();
  });

  it("refuses a malformed mapping without echoing its value", () => {
    for (const badValue of ["not a valid organization", " fixture-org "]) {
      let message = "";
      try {
        targetById("shared:acme", {
          ...ENV,
          DB_EVAL_FIXTURE_ORG_SHARED_ACME: badValue,
        });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toMatch(/DB_EVAL_FIXTURE_ORG_SHARED_ACME is not a valid/);
      expect(message).not.toContain(badValue.trim());
    }
  });

  it("refuses an unexpected fixture variable", () => {
    expect(() =>
      targetById("shared:acme", {
        ...ENV,
        DB_EVAL_FIXTURE_ORG_SHARED_EXTRA: "fixture-extra-org",
      }),
    ).toThrow(/Unexpected fixture organization environment variable/);
  });

  it("refuses ambiguous mappings within one tier and database", () => {
    const shared = "fixture-same-org";
    let message = "";
    try {
      targetById("shared:acme", {
        ...ENV,
        DB_EVAL_FIXTURE_ORG_SHARED_ACME: shared,
        DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND: shared,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/Ambiguous fixture organization mapping/);
    expect(message).not.toContain(shared);

    expect(() =>
      targetById("shared:acme", {
        ...ENV,
        DB_EVAL_FIXTURE_ORG_SHARED_ACME: "demo-company",
      }),
    ).toThrow(/Ambiguous fixture organization mapping/);
  });
});

describe("identity and role guards", () => {
  it("rejects a database identity mismatch", async () => {
    await expect(
      runOne({ client: fakeClient({ database: "other_database" }) }),
    ).rejects.toThrow(/not the shared Step 09 database/);
  });

  it("rejects a project or branch identity mismatch", async () => {
    await expect(
      runOne({ client: fakeClient({ projectId: "other-project" }) }),
    ).rejects.toThrow(/project identity/);

    await expect(
      runOne({ client: fakeClient({ branchId: "other-branch" }) }),
    ).rejects.toThrow(/branch identity/);
  });

  it("rejects an elevated database role", () => {
    expect(() =>
      assertRuntimeRole({
        rolname: "neondb_owner",
        rolsuper: false,
        rolbypassrls: true,
        rolcreaterole: true,
        rolcanlogin: true,
      }),
    ).toThrow(/least-privilege/);
  });
});

describe("missing configuration", () => {
  it("reports missing names and opens no connection", async () => {
    const options = {
      mode: "execute" as const,
      dataset: "baseline" as const,
      targetIds: ["shared:acme"],
    };
    const preflight = preflightDbEval(options, {}, [ACME_QUESTION], EVAL_POLICIES);

    expect(preflight.ready).toBe(false);
    expect(preflight.missing).toContain("RUNTIME_DATABASE_URL_SHARED_DB");
    expect(preflight.missing).toContain("DB_EVAL_FIXTURE_ORG_SHARED_ACME");
    expect(preflight.expectedIdentityMissing).toEqual([
      "EXPECTED_NEON_PROJECT_ID",
      "EXPECTED_NEON_BRANCH_ID",
    ]);

    const connect = vi.fn();
    await expect(
      runDatabaseBackedEval(options, [ACME_QUESTION], {
        environment: {},
        policies: EVAL_POLICIES,
        embedder: deterministicTestEmbedder,
        threshold: 0.3,
        connect,
      }),
    ).rejects.toThrow(/RUNTIME_DATABASE_URL_SHARED_DB/);
    expect(connect).not.toHaveBeenCalled();
  });
});

describe("read-only tenant execution", () => {
  it("sets the transaction read-only and the tenant before retrieval", async () => {
    const client = fakeClient();
    await runOne({ client });

    const sql = client.calls.map((call) => call.sql);
    const readOnlyIndex = sql.indexOf(READ_ONLY_TRANSACTION.readOnly);
    const tenantIndex = client.calls.findIndex(
      (call) =>
        call.sql === TENANT_SETTING_SQL &&
        call.params[0] === "fixture-shared-acme-org",
    );
    const searchIndex = sql.indexOf(SEARCH_POLICY_PASSAGES_SQL);

    expect(readOnlyIndex).toBeGreaterThanOrEqual(0);
    expect(tenantIndex).toBeGreaterThan(readOnlyIndex);
    expect(searchIndex).toBeGreaterThan(tenantIndex);
    expect(client.ended()).toBe(true);
  });

  it("uses the production search by default", async () => {
    const client = fakeClient();
    await runOne({ client });

    expect(client.calls.some((call) => call.sql === SEARCH_POLICY_PASSAGES_SQL)).toBe(
      true,
    );
  });
});

describe("isolation checks", () => {
  it("detects an unexpected document ID", async () => {
    const client = fakeClient({
      searchRows: [
        {
          documentId: "not-a-document",
          line: 1,
          content: "unexpected",
          similarity: 0.9,
        },
      ],
    });

    const report = await runOne({ client });
    expect(report.targets[0]?.summary.unexpectedReferences).toBe(1);
    expect(report.targets[0]?.results[0]?.unexpectedReferences).toEqual([
      { documentId: "not-a-document", line: 1 },
    ]);
  });

  it("detects a cross-tenant result", async () => {
    const client = fakeClient({
      searchRows: [
        {
          documentId: "credit",
          line: 1,
          content: "A rule",
          similarity: 0.9,
        },
      ],
      referenceExists: false,
    });

    const report = await runOne({ client });
    expect(report.targets[0]?.summary.crossTenantReferences).toBe(1);
    expect(report.targets[0]?.results[0]?.crossTenantReferences).toEqual([
      { documentId: "credit", line: 1 },
    ]);
  });

  it("fails closed when the expected inventory is missing", () => {
    expect(() =>
      preflightDbEval(
        {
          mode: "execute",
          dataset: "baseline",
          targetIds: ["shared:acme"],
        },
        ENV,
        [ACME_QUESTION],
        {
          ...EVAL_POLICIES,
          acme: { ...EVAL_POLICIES.acme, documents: [] },
        },
      ),
    ).toThrow(/inventory/);
  });
});

describe("label separation and error safety", () => {
  it("never passes an expected label into retrieval", async () => {
    const retrieve = vi.fn(
      async (
        _queryable: unknown,
        _orgId: string,
        _embedding: readonly number[],
        options: { threshold: number },
      ) => ({
        abstained: true,
        threshold: options.threshold,
        passages: [],
        message: "none",
      }),
    );

    await runOne({
      retrieve,
      question: {
        ...ACME_QUESTION,
        expected: { outcome: "answerable", documentId: "bogus", line: 99 },
      },
    });

    expect(retrieve).toHaveBeenCalledTimes(1);
    const call = retrieve.mock.calls[0]!;
    expect(call[1]).toBe("fixture-shared-acme-org");
    expect(call[2]).toHaveLength(1024);
    expect(call[3]).toEqual({ threshold: 0.3 });
    expect(JSON.stringify(call)).not.toContain("bogus");
    expect(JSON.stringify(call)).not.toContain("99");
  });

  it("redacts a driver error that contains a connection string", async () => {
    let message = "";

    try {
      await runDatabaseBackedEval(
        {
          mode: "execute",
          dataset: "baseline",
          targetIds: ["shared:acme"],
        },
        [ACME_QUESTION],
        {
          environment: ENV,
          policies: EVAL_POLICIES,
          embedder: deterministicTestEmbedder,
          threshold: 0.3,
          connect: async () => {
            throw new Error(
              "failed postgres://user:super-secret@host.example/database",
            );
          },
        },
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain("RUNTIME_DATABASE_URL_SHARED_DB");
    expect(message).not.toContain("super-secret");
    expect(message).not.toContain("postgres://");
    expect(message).not.toContain("host.example");
  });
});

describe("persisted scores", () => {
  it("keeps ranked candidates and explicit best/second/margin", async () => {
    const client = fakeClient({
      searchRows: [
        { documentId: "credit", line: 1, content: "one", similarity: 0.9 },
        { documentId: "credit", line: 2, content: "two", similarity: 0.5 },
        { documentId: "credit", line: 3, content: "three", similarity: 0.4 },
      ],
    });

    const report = await runOne({ client });
    const result = report.targets[0]!.results[0]!;

    expect(result.passages.map((passage) => passage.rank)).toEqual([1, 2, 3]);
    expect(result.bestSimilarity).toBe(0.9);
    expect(result.secondBestSimilarity).toBe(0.5);
    expect(result.thirdBestSimilarity).toBe(0.4);
    expect(result.bestSecondMargin).toBeCloseTo(0.4);
    expect(report.version).toBe(1);
    expect(report.dataset).toBe("baseline");
    expect(report.threshold).toBe(0.3);
  });
});

describe("report output options", () => {
  it("accepts an ordinary JSON report path", () => {
    expect(validateReportOutputPath("C:\\temp\\step-11-report.json")).toBe(
      "C:\\temp\\step-11-report.json",
    );
  });

  it("refuses configuration, secret and generated directories", () => {
    for (const path of [
      "report.txt",
      ".dev.vars",
      ".env.json",
      "node_modules/report.json",
      ".cloudflare/report.json",
      ".git/report.json",
    ]) {
      expect(() => validateReportOutputPath(path)).toThrow();
    }
  });

  it("refuses to replace an existing report without --overwrite", () => {
    expect(() => assertReportDestinationAvailable(true, false)).toThrow(
      /--overwrite/,
    );
    expect(() =>
      assertReportDestinationAvailable(true, undefined),
    ).toThrow(/--overwrite/);
    expect(() => assertReportDestinationAvailable(true, true)).not.toThrow();
    expect(() => assertReportDestinationAvailable(false, false)).not.toThrow();
  });

  it("requires --execute for --output and --output for --overwrite", () => {
    expect(() =>
      parseDbEvalOptions([
        "--dataset",
        "expanded",
        "--output",
        "C:\\temp\\report.json",
      ]),
    ).toThrow(/only valid with --execute/);

    expect(() =>
      parseDbEvalOptions(["--dataset", "expanded", "--overwrite"]),
    ).toThrow(/only valid with --output/);

    expect(
      parseDbEvalOptions([
        "--dataset",
        "expanded",
        "--execute",
        "--output",
        "C:\\temp\\report.json",
        "--overwrite",
      ]),
    ).toMatchObject({
      outputPath: "C:\\temp\\report.json",
      overwrite: true,
    });
  });
});
