/**
 * Local deployment preflight for Step 08.
 *
 * It checks the Worker configuration's names, bindings and Step 08 resource
 * identities. It never reads a secret value and never contacts Cloudflare.
 */

import {
  ENTERPRISE_HYPERDRIVE_ID,
  HYPERDRIVE_ID,
} from "./db-config.ts";

export const EXPECTED_STEP08 = {
  workerName: "learn-mcp-step-08",
  compatibilityDate: "2026-12-19",
  d1Name: "learn-mcp-step-08-auth",
  d1Id: "e160847b-1ebe-4ae8-b12e-b8d7ce8582fc",
  kvId: "ce7b3e6de6b4483fb758fafa3d800d76",
  sharedHyperdriveId: HYPERDRIVE_ID,
  enterpriseHyperdriveId: ENTERPRISE_HYPERDRIVE_ID,
  authOriginPrefix: "https://learn-mcp-step-08.",
  mcpPath: "/mcp",
} as const;

/** One binding, without any secret value. */
export type BindingSnapshot = {
  type: string;
  name?: string;
  id?: string;
  value?: string;
};

export type WorkerConfigSnapshot = {
  workerName: string;
  compatibilityDate: string;
  env: Record<string, BindingSnapshot>;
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

  return {
    workerName: worker.name,
    compatibilityDate: worker.compatibilityDate,
    env,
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
  expected = EXPECTED_STEP08,
): { checks: PreflightCheck[]; ready: boolean } {
  const checks: PreflightCheck[] = [];
  const add = (name: string, ok: boolean, detail: string): void => {
    checks.push({ name, ok, detail });
  };

  add(
    "Worker name",
    snapshot.workerName === expected.workerName,
    "matches the Step 08 Worker name",
  );
  add(
    "Compatibility date",
    snapshot.compatibilityDate === expected.compatibilityDate,
    "matches the Step 08 date",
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
  add("AUTH_DB name", d1?.name === expected.d1Name, "matches the Step 08 D1 name");
  add("AUTH_DB ID", d1?.id === expected.d1Id, "matches the Step 08 D1 database");

  const kv = binding("TENANT_KV", "kv");
  add("TENANT_KV ID", kv?.id === expected.kvId, "matches the Step 08 KV namespace");

  const shared = binding("HYPERDRIVE", "hyperdrive");
  add(
    "HYPERDRIVE ID",
    shared?.id === expected.sharedHyperdriveId,
    "matches the Step 08 shared Hyperdrive",
  );

  const enterprise = binding("ENTERPRISE_HYPERDRIVE", "hyperdrive");
  add(
    "ENTERPRISE_HYPERDRIVE ID",
    enterprise?.id === expected.enterpriseHyperdriveId,
    "matches the Step 08 enterprise Hyperdrive",
  );

  binding("AI", "ai");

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
    "is an origin on the Step 08 workers.dev host",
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
