/**
 * Local deployment preflight for Step 12.
 *
 * It checks the Worker configuration's names, bindings and Step 12 resource
 * identities. It never reads a secret value and never contacts Cloudflare.
 */

import {
  ENTERPRISE_HYPERDRIVE_ID,
  HYPERDRIVE_ID,
} from "./db-config.ts";
import { ORDER_IMPORT_QUEUE_NAME } from "./queue-names.ts";

export const EXPECTED_STEP11 = {
  workerName: "learn-mcp-step-12",
  compatibilityDate: "2026-12-31",
  userStateExportName: "UserState",
  orderImportQueueName: ORDER_IMPORT_QUEUE_NAME,
  d1Name: "learn-mcp-step-12-auth",
  d1Id: "848f89df-7c13-43ff-9001-0e8f3c532373",
  kvId: "2c3a212a74df43be9dd8e4f4d6e9f0e3",
  sharedHyperdriveId: HYPERDRIVE_ID,
  enterpriseHyperdriveId: ENTERPRISE_HYPERDRIVE_ID,
  authOriginPrefix: "https://learn-mcp-step-12.",
  mcpPath: "/mcp",
} as const;

/** One binding, without any secret value. */
export type BindingSnapshot = {
  type: string;
  name?: string;
  id?: string;
  value?: string;
  storage?: string;
};

export type WorkerConfigSnapshot = {
  workerName: string;
  compatibilityDate: string;
  env: Record<string, BindingSnapshot>;
  exports: Record<string, BindingSnapshot>;
};

export type PreflightCheck = {
  name: string;
  ok: boolean;
  detail: string;
};

/**
 * Reduces a `cf/config` Worker definition to the safe fields checked here.
 *
 * A secret binding has no value to copy. Text values (the public auth URLs) are
 * kept only for comparison, never for printing.
 */
export function snapshotFromWorkerConfig(config: unknown): WorkerConfigSnapshot {
  const worker = (config as {
    worker: {
      name: string;
      compatibilityDate: string;
      env: Record<string, unknown>;
      exports?: Record<string, unknown>;
    };
  }).worker;

  const env: Record<string, BindingSnapshot> = {};
  for (const [key, raw] of Object.entries(worker.env)) {
    const binding = raw as {
      type: string;
      name?: string;
      id?: string;
      value?: unknown;
    };
    env[key] = {
      type: binding.type,
      ...(binding.name === undefined ? {} : { name: binding.name }),
      ...(binding.id === undefined ? {} : { id: binding.id }),
      // A secret's value is never copied, even if a caller supplies one.
      ...(binding.type !== "secret" && typeof binding.value === "string"
        ? { value: binding.value }
        : {}),
    };
  }

  const exports: Record<string, BindingSnapshot> = {};
  for (const [key, raw] of Object.entries(worker.exports ?? {})) {
    const entry = raw as {
      type: string;
      storage?: string;
    };
    exports[key] = {
      type: entry.type,
      ...(entry.storage === undefined ? {} : { storage: entry.storage }),
    };
  }

  return {
    workerName: worker.name,
    compatibilityDate: worker.compatibilityDate,
    env,
    exports,
  };
}

function isOrigin(value: string | undefined): boolean {
  if (value === undefined) return false;
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

/** Runs every check and returns the full list, including failures. */
export function checkDeploymentConfig(
  snapshot: WorkerConfigSnapshot,
  expected = EXPECTED_STEP11,
): { checks: PreflightCheck[]; ready: boolean } {
  const checks: PreflightCheck[] = [];
  const add = (name: string, ok: boolean, detail: string): void => {
    checks.push({ name, ok, detail });
  };

  add(
    "Worker name",
    snapshot.workerName === expected.workerName,
    "matches the Step 12 Worker name",
  );
  add(
    "Compatibility date",
    snapshot.compatibilityDate === expected.compatibilityDate,
    "matches the Step 12 date",
  );

  const binding = (key: string, type: string): BindingSnapshot | undefined => {
    const found = snapshot.env[key];
    add(
      `${key} binding`,
      found?.type === type,
      `expected a ${type} binding`,
    );
    return found;
  };

  const d1 = binding("AUTH_DB", "d1");
  add("AUTH_DB name", d1?.name === expected.d1Name, "matches the Step 12 D1 name");
  add("AUTH_DB ID", d1?.id === expected.d1Id, "matches the Step 12 D1 database");

  const kv = binding("TENANT_KV", "kv");
  add("TENANT_KV ID", kv?.id === expected.kvId, "matches the Step 12 KV namespace");

  const shared = binding("HYPERDRIVE", "hyperdrive");
  add(
    "HYPERDRIVE ID",
    shared?.id === expected.sharedHyperdriveId,
    "matches the Step 12 shared Hyperdrive",
  );

  const enterprise = binding("ENTERPRISE_HYPERDRIVE", "hyperdrive");
  add(
    "ENTERPRISE_HYPERDRIVE ID",
    enterprise?.id === expected.enterpriseHyperdriveId,
    "matches the Step 12 enterprise Hyperdrive",
  );

  const userState = binding("USER_STATE", "durable-object");
  add(
    "USER_STATE export name",
    userState?.name === undefined,
    "the binding is declared by the USER_STATE key",
  );

  // The UserState class is also declared in worker.exports, as an
  // exports.durableObject entry with SQLite storage.
  const userStateExport = snapshot.exports[expected.userStateExportName];
  add(
    "UserState export entry",
    userStateExport?.type === "durable-object" &&
      userStateExport?.storage === "sqlite",
    "exports.durableObject with storage sqlite",
  );

  binding("AI", "ai");

  const queue = binding("ORDER_IMPORTS", "queue");
  add(
    "ORDER_IMPORTS queue name",
    queue?.name === expected.orderImportQueueName,
    "matches the Step 12 order-import queue",
  );

  add(
    "No EMBEDDING_PROVIDER binding",
    snapshot.env.EMBEDDING_PROVIDER === undefined,
    "production must not be able to select the deterministic test embedder",
  );

  const authUrl = binding("BETTER_AUTH_URL", "text");
  add(
    "BETTER_AUTH_URL",
    typeof authUrl?.value === "string" &&
      isOrigin(authUrl.value) &&
      authUrl.value.startsWith(expected.authOriginPrefix),
    "is an origin on the Step 12 workers.dev host",
  );

  const mcpUrl = binding("MCP_RESOURCE_URL", "text");
  add(
    "MCP_RESOURCE_URL",
    typeof mcpUrl?.value === "string" &&
      typeof authUrl?.value === "string" &&
      mcpUrl.value === `${authUrl.value}${expected.mcpPath}`,
    "is the /mcp path of the same origin",
  );

  const secret = binding("BETTER_AUTH_SECRET", "secret");
  add(
    "BETTER_AUTH_SECRET is value-free",
    secret !== undefined && secret.value === undefined,
    "declared by name; no secret value is read",
  );

  add(
    "No DATABASE_URL binding",
    snapshot.env.DATABASE_URL === undefined,
    "the Worker must not receive a generic owner URL",
  );

  return { checks, ready: checks.every((check) => check.ok) };
}
