import { describe, expect, it } from "vitest";
import {
  checkDeploymentConfig,
  EXPECTED_STEP11,
  snapshotFromWorkerConfig,
  type WorkerConfigSnapshot,
} from "../src/deploy-preflight";

/**
 * Pure configuration checks. No Cloudflare call is made.
 */

function goodSnapshot(): WorkerConfigSnapshot {
  const origin = "https://learn-mcp-step-13.example.workers.dev";

  return {
    workerName: EXPECTED_STEP11.workerName,
    compatibilityDate: EXPECTED_STEP11.compatibilityDate,
    env: {
      AUTH_DB: {
        type: "d1",
        name: EXPECTED_STEP11.d1Name,
        id: EXPECTED_STEP11.d1Id,
      },
      TENANT_KV: { type: "kv", id: EXPECTED_STEP11.kvId },
      HYPERDRIVE: {
        type: "hyperdrive",
        id: EXPECTED_STEP11.sharedHyperdriveId,
      },
      ENTERPRISE_HYPERDRIVE: {
        type: "hyperdrive",
        id: EXPECTED_STEP11.enterpriseHyperdriveId,
      },
      AI: { type: "ai" },
      ORDER_IMPORTS: { type: "queue", name: EXPECTED_STEP11.orderImportQueueName },
      USER_STATE: { type: "durable-object" },
      BETTER_AUTH_URL: { type: "text", value: origin },
      MCP_RESOURCE_URL: { type: "text", value: `${origin}/mcp` },
      BETTER_AUTH_SECRET: { type: "secret" },
    },
    exports: {
      [EXPECTED_STEP11.userStateExportName]: {
        type: "durable-object",
        storage: "sqlite",
      },
    },
  };
}

describe("deployment preflight", () => {
  it("accepts the Step 12 configuration", () => {
    const result = checkDeploymentConfig(goodSnapshot());
    expect(result.ready).toBe(true);
  });

  it("rejects the wrong Worker name", () => {
    const snapshot = goodSnapshot();
    snapshot.workerName = "learn-mcp-step-07";
    expect(checkDeploymentConfig(snapshot).ready).toBe(false);
  });

  it("rejects the wrong compatibility date", () => {
    const snapshot = goodSnapshot();
    snapshot.compatibilityDate = "2026-12-16";
    expect(checkDeploymentConfig(snapshot).ready).toBe(false);
  });

  it("rejects a missing AI binding", () => {
    const snapshot = goodSnapshot();
    delete snapshot.env.AI;
    expect(checkDeploymentConfig(snapshot).ready).toBe(false);
  });

  it("rejects a missing or misnamed order-import queue binding", () => {
    const missing = goodSnapshot();
    delete missing.env.ORDER_IMPORTS;
    expect(checkDeploymentConfig(missing).ready).toBe(false);

    const wrong = goodSnapshot();
    wrong.env.ORDER_IMPORTS = { type: "queue", name: "learn-mcp-step-11-order-imports" };
    expect(checkDeploymentConfig(wrong).ready).toBe(false);
  });

  it("rejects a Step 07 or unknown D1, KV or Hyperdrive ID", () => {
    for (const [key, field] of [
      ["AUTH_DB", "id"],
      ["TENANT_KV", "id"],
      ["HYPERDRIVE", "id"],
      ["ENTERPRISE_HYPERDRIVE", "id"],
    ] as const) {
      const snapshot = goodSnapshot();
      snapshot.env[key]![field] = "not-the-step-13-resource";
      expect(checkDeploymentConfig(snapshot).ready).toBe(false);
    }
  });

  it("rejects a missing MCP resource URL", () => {
    const snapshot = goodSnapshot();
    delete snapshot.env.MCP_RESOURCE_URL;
    const result = checkDeploymentConfig(snapshot);

    expect(result.ready).toBe(false);
    expect(
      result.checks.find((check) => check.name === "MCP_RESOURCE_URL")?.ok,
    ).toBe(false);
  });

  it("rejects a missing Better Auth URL", () => {
    const snapshot = goodSnapshot();
    delete snapshot.env.BETTER_AUTH_URL;
    const result = checkDeploymentConfig(snapshot);

    expect(result.ready).toBe(false);
    expect(
      result.checks.find((check) => check.name === "MCP_RESOURCE_URL")?.ok,
    ).toBe(false);
  });

  it("rejects either URL existing without the other", () => {
    const authOnly = goodSnapshot();
    delete authOnly.env.MCP_RESOURCE_URL;
    expect(
      checkDeploymentConfig(authOnly).checks.find(
        (check) => check.name === "MCP_RESOURCE_URL",
      )?.ok,
    ).toBe(false);

    const mcpOnly = goodSnapshot();
    delete mcpOnly.env.BETTER_AUTH_URL;
    expect(
      checkDeploymentConfig(mcpOnly).checks.find(
        (check) => check.name === "MCP_RESOURCE_URL",
      )?.ok,
    ).toBe(false);
  });

  it("rejects a URL that is not the Step 12 origin or /mcp path", () => {
    const wrongOrigin = goodSnapshot();
    wrongOrigin.env.BETTER_AUTH_URL = {
      type: "text",
      value: "https://learn-mcp-step-07.example.workers.dev",
    };
    expect(checkDeploymentConfig(wrongOrigin).ready).toBe(false);

    const wrongPath = goodSnapshot();
    wrongPath.env.MCP_RESOURCE_URL = {
      type: "text",
      value: "https://learn-mcp-step-13.example.workers.dev/other",
    };
    expect(checkDeploymentConfig(wrongPath).ready).toBe(false);
  });

  it("rejects a secret binding that carries a value", () => {
    const snapshot = goodSnapshot();
    snapshot.env.BETTER_AUTH_SECRET = {
      type: "secret",
      value: "should-never-be-read",
    };
    const result = checkDeploymentConfig(snapshot);
    expect(result.ready).toBe(false);
    expect(JSON.stringify(result)).not.toContain("should-never-be-read");
  });

  it("rejects a production EMBEDDING_PROVIDER binding", () => {
    const snapshot = goodSnapshot();
    snapshot.env.EMBEDDING_PROVIDER = { type: "text", value: "test" };

    const result = checkDeploymentConfig(snapshot);
    expect(result.ready).toBe(false);
    expect(
      result.checks.find(
        (check) => check.name === "No EMBEDDING_PROVIDER binding",
      )?.ok,
    ).toBe(false);
  });

  it("rejects a generic DATABASE_URL binding", () => {
    const snapshot = goodSnapshot();
    snapshot.env.DATABASE_URL = {
      type: "text",
      value: "postgres://not-a-real-target",
    };
    expect(checkDeploymentConfig(snapshot).ready).toBe(false);
  });

  it("maps only safe fields from the Worker config", () => {
    const snapshot = snapshotFromWorkerConfig({
      worker: {
        name: "worker",
        compatibilityDate: "date",
        env: {
          SECRET: { type: "secret", value: "hidden" },
          TEXT: { type: "text", value: "https://example.test" },
          D1: { type: "d1", name: "db", id: "id" },
        },
      },
    });

    expect(snapshot.env.SECRET).toEqual({ type: "secret" });
    expect(snapshot.env.TEXT).toEqual({
      type: "text",
      value: "https://example.test",
    });
    expect(snapshot.env.D1).toEqual({ type: "d1", name: "db", id: "id" });
  });
});
