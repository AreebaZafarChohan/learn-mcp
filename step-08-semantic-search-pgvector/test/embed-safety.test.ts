import { describe, expect, it } from "vitest";
import {
  assertDatabaseIdentity,
  assertOrgExists,
  DATABASE_IDENTITY_SQL,
  documentNeedsEmbedding,
  httpEmbeddingSettings,
  ORG_PRESENCE_SQL,
  parseEmbedOptions,
  planEmbeddingWork,
  PRODUCT_EMBEDDING_PLAN_SQL,
  READ_POLICY_PASSAGES_SQL,
  readDatabaseIdentity,
  resolveTierConnection,
} from "../src/embed-pipeline";
import type { Queryable, SqlRow } from "../src/sales-db";
import { EnvSafetyError, planManagedEnv } from "../src/env-safety";

/**
 * Unit tests for the embedding script's safety rules. They use no database and
 * no AI model: a fake Queryable proves the SQL shape and the tenant parameter.
 */

type Call = { sql: string; params: unknown[] };

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[] = () => [],
): Queryable & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

const TENANT_URL = "TENANT_DATABASE_URL_SHARED_DB";

describe("embedding arguments", () => {
  it("refuses a missing tier", () => {
    expect(() =>
      parseEmbedOptions(["--org", "org-a", "--products"]),
    ).toThrow(/--tier/);
  });

  it("refuses an invalid tier", () => {
    expect(() =>
      parseEmbedOptions(["--tier", "prod", "--org", "org-a", "--products"]),
    ).toThrow(/shared or enterprise/);
  });

  it("refuses a missing organization", () => {
    expect(() => parseEmbedOptions(["--tier", "shared", "--products"])).toThrow(
      /--org/,
    );
  });

  it("accepts an explicit dry run", () => {
    expect(
      parseEmbedOptions([
        "--tier",
        "enterprise",
        "--org",
        "org-a",
        "--products",
        "--dry-run",
      ]),
    ).toEqual({
      tier: "enterprise",
      orgId: "org-a",
      products: true,
      dryRun: true,
    });
  });
});

describe("HTTP embedding settings", () => {
  it("passes batch, timeout and attempt overrides through", () => {
    expect(
      httpEmbeddingSettings({
        EMBEDDING_BATCH_TEXTS: "4",
        EMBEDDING_BATCH_CHARS: "2000",
        WORKERS_AI_TIMEOUT_MS: "5000",
        WORKERS_AI_MAX_ATTEMPTS: "2",
      }),
    ).toEqual({
      batch: { maxTexts: 4, maxChars: 2000 },
      timeoutMs: 5000,
      maxAttempts: 2,
    });
  });

  it("leaves defaults to the embedder when unset", () => {
    const settings = httpEmbeddingSettings({});
    expect(settings.batch.maxTexts).toBeUndefined();
    expect(settings.batch.maxChars).toBeUndefined();
    expect(settings.timeoutMs).toBeUndefined();
    expect(settings.maxAttempts).toBeUndefined();
  });
});

describe("connection selection", () => {
  it("never falls back to DATABASE_URL", () => {
    let message = "";
    try {
      resolveTierConnection(
        { DATABASE_URL: "postgres://a-step-07-target" },
        "shared",
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain(TENANT_URL);
    expect(message).not.toContain("postgres://");
  });

  it("reads the exact tier variable", () => {
    expect(
      resolveTierConnection(
        {
          TENANT_DATABASE_URL_SHARED_DB: "postgres://shared",
          TENANT_DATABASE_URL_ENTERPRISE_DB: "postgres://enterprise",
        },
        "enterprise",
      ),
    ).toBe("postgres://enterprise");
  });
});

describe("database identity", () => {
  it("maps the identity aliases the SQL declares", async () => {
    const db = fakeQueryable(() => [
      {
        database: "neondb",
        ownerRole: "neondb_owner",
        projectId: "project",
        branchId: "branch",
      },
    ]);

    await expect(readDatabaseIdentity(db)).resolves.toEqual({
      database: "neondb",
      ownerRole: "neondb_owner",
      projectId: "project",
      branchId: "branch",
    });

    // PostgreSQL folds unquoted aliases to lowercase, so these must be quoted
    // for the mapper's camelCase keys to exist.
    expect(DATABASE_IDENTITY_SQL).toContain('as "ownerRole"');
    expect(DATABASE_IDENTITY_SQL).toContain('as "projectId"');
    expect(DATABASE_IDENTITY_SQL).toContain('as "branchId"');
  });

  it("refuses the wrong database for the tier", () => {
    expect(() =>
      assertDatabaseIdentity(
        { database: "neondb", ownerRole: "neondb_owner" },
        "enterprise",
        {},
        { requireBranch: false },
      ),
    ).toThrow(/not the enterprise Step 08 database/);
  });

  it("requires branch identity for a real run", () => {
    expect(() =>
      assertDatabaseIdentity(
        {
          database: "neondb",
          ownerRole: "neondb_owner",
          projectId: "project",
          branchId: "branch",
        },
        "shared",
        {},
        { requireBranch: true },
      ),
    ).toThrow(/branch identity cannot be verified/);
  });

  it("refuses a mismatched project or branch", () => {
    expect(() =>
      assertDatabaseIdentity(
        {
          database: "neondb",
          ownerRole: "neondb_owner",
          projectId: "project-b",
          branchId: "branch",
        },
        "shared",
        { projectId: "project-a", branchId: "branch" },
        { requireBranch: true },
      ),
    ).toThrow(/project identity/);
  });

  it("accepts matching identity", () => {
    expect(() =>
      assertDatabaseIdentity(
        {
          database: "stockroom_enterprise",
          ownerRole: "neondb_owner",
          projectId: "project",
          branchId: "branch",
        },
        "enterprise",
        { projectId: "project", branchId: "branch" },
        { requireBranch: true },
      ),
    ).not.toThrow();
  });
});

describe("environment safety", () => {
  it("refuses a shell value that differs from .dev.vars", () => {
    expect(() =>
      planManagedEnv({
        environment: { [TENANT_URL]: "postgres://shell" },
        fileValues: { [TENANT_URL]: "postgres://file" },
        managed: [TENANT_URL],
        requiredFromFile: [TENANT_URL],
      }),
    ).toThrow(EnvSafetyError);
  });

  it("refuses a required value that exists only in the shell", () => {
    expect(() =>
      planManagedEnv({
        environment: { [TENANT_URL]: "postgres://shell" },
        fileValues: {},
        managed: [TENANT_URL],
        requiredFromFile: [TENANT_URL],
      }),
    ).toThrow(/must be set in the local .dev.vars/);
  });

  it("accepts identical values and a file-only value", () => {
    expect(
      planManagedEnv({
        environment: { [TENANT_URL]: "postgres://same" },
        fileValues: { [TENANT_URL]: "postgres://same" },
        managed: [TENANT_URL],
        requiredFromFile: [TENANT_URL],
      }),
    ).toEqual({ [TENANT_URL]: "postgres://same" });

    expect(
      planManagedEnv({
        environment: {},
        fileValues: { [TENANT_URL]: "postgres://file" },
        managed: [TENANT_URL],
        requiredFromFile: [TENANT_URL],
      }),
    ).toEqual({ [TENANT_URL]: "postgres://file" });
  });
});

describe("organization selection", () => {
  it("refuses a company with no rows in this database", async () => {
    const db = fakeQueryable(() => [{ present: false }]);

    await expect(assertOrgExists(db, "org-foreign")).rejects.toThrow(
      /no rows in this database/,
    );
    expect(db.calls[0]?.sql).toBe(ORG_PRESENCE_SQL);
    expect(db.calls[0]?.params).toEqual(["org-foreign"]);
  });

  it("accepts a company that has rows here", async () => {
    const db = fakeQueryable(() => [{ present: true }]);
    await expect(assertOrgExists(db, "org-own")).resolves.toBeUndefined();
  });
});

describe("policy idempotency", () => {
  const incoming = [{ line: 1, content: "A rule" }];

  it("skips an unchanged, fully embedded document", () => {
    expect(
      documentNeedsEmbedding(
        [{ line: 1, content: "A rule", embedded: true }],
        incoming,
      ),
    ).toBe(false);
  });

  it("re-embeds changed content", () => {
    expect(
      documentNeedsEmbedding(
        [{ line: 1, content: "Old rule", embedded: true }],
        incoming,
      ),
    ).toBe(true);
  });

  it("re-embeds when a vector is missing", () => {
    expect(
      documentNeedsEmbedding(
        [{ line: 1, content: "A rule", embedded: false }],
        incoming,
      ),
    ).toBe(true);
  });

  it("re-embeds when the line set changed", () => {
    expect(
      documentNeedsEmbedding(
        [{ line: 2, content: "A rule", embedded: true }],
        incoming,
      ),
    ).toBe(true);
  });
});

describe("the dry-run plan", () => {
  it("performs only reads and makes no AI call", async () => {
    const db = fakeQueryable((sql) => {
      if (sql === READ_POLICY_PASSAGES_SQL) {
        return [{ line: 1, content: "Rule one", embedded: true }];
      }
      if (sql === PRODUCT_EMBEDDING_PLAN_SQL) {
        return [{ total: 2, described: 2, embedded: 1 }];
      }
      return [];
    });

    const plan = await planEmbeddingWork(
      db,
      { tier: "shared", orgId: "org-a", products: true },
      {
        documents: [
          { documentId: "discounts", title: "Discounts", rules: ["Rule one"] },
        ],
      },
    );

    expect(plan.documents).toEqual([
      {
        documentId: "discounts",
        title: "Discounts",
        passageCount: 1,
        existingCount: 1,
        embeddedCount: 1,
        needsEmbedding: false,
      },
    ]);
    expect(plan.products).toEqual({
      total: 2,
      described: 2,
      embedded: 1,
      missingEmbeddings: 1,
    });

    // Every statement is a read: no INSERT, UPDATE, DELETE or DDL.
    for (const call of db.calls) {
      expect(call.sql.trim().toUpperCase().startsWith("SELECT")).toBe(true);
      expect(call.sql).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i);
    }

    // Every statement carries the verified organization as a parameter.
    expect(db.calls.every((call) => call.params[0] === "org-a")).toBe(true);
  });
});
