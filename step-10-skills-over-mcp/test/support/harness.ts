/**
 * Shared harness for the OAuth tests.
 *
 * Every test file gets its own local D1 database, so each file builds its own
 * Better Auth instance and applies the migrations once. Nothing here reaches a
 * network or a remote account.
 */

import { env } from "cloudflare:workers";
import { getMigrations } from "better-auth/db/migration";
import { createAuth, type Auth, type AuthBindings } from "../../src/auth";
import { CSRF_INDEX_SQL, CSRF_TABLE_SQL } from "../../src/csrf";
import {
  OAUTH_COMPANY_SELECTION_INDEX_SQL,
  OAUTH_COMPANY_SELECTION_TABLE_SQL,
} from "../../src/oauth-company-selection";
import tenantsSql from "../../migrations/0004_tenants.sql?raw";
import provisioningSql from "../../migrations/0006_organization_tenant_provisioning.sql?raw";

export const TEST_ORIGIN = "https://stockroom.test";
export const TEST_RESOURCE = `${TEST_ORIGIN}/mcp`;
export const TEST_SECRET = "test-only-secret-with-at-least-32-characters";
export const TEST_PASSWORD = "correct-horse-battery-staple";

/** Configuration the Worker reads, pinned so assertions do not depend on
 *  whoever deployed last. */
export function bindings(
  overrides: Partial<AuthBindings> = {},
): AuthBindings {
  return {
    AUTH_DB: env.AUTH_DB,
    BETTER_AUTH_URL: TEST_ORIGIN,
    MCP_RESOURCE_URL: TEST_RESOURCE,
    BETTER_AUTH_SECRET: TEST_SECRET,
    ...overrides,
  };
}

/** A migrated auth instance for one test file. */
export async function createTestAuth(
  overrides: Partial<AuthBindings> = {},
): Promise<Auth> {
  const config = bindings(overrides);
  const auth = createAuth(config, TEST_RESOURCE);
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  // The CSRF table is ours, not Better Auth's, so its schema is applied here
  // from the same DDL the module uses. Production gets it from
  // `migrations/0002_csrf_tokens.sql`.
  await config.AUTH_DB.prepare(CSRF_TABLE_SQL).run();
  await config.AUTH_DB.prepare(CSRF_INDEX_SQL).run();
  await config.AUTH_DB.prepare(OAUTH_COMPANY_SELECTION_TABLE_SQL).run();
  await config.AUTH_DB.prepare(OAUTH_COMPANY_SELECTION_INDEX_SQL).run();
  // This step's routing table, from the same SQL the migration applies, so the
  // test schema cannot drift from it. This is the local test database only;
  // no remote migration runs. Comments are stripped and the statement is
  // normalized to one line because the local D1 exec handles input line by
  // line.
  const tenantsDdl = tenantsSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  await config.AUTH_DB.prepare(tenantsDdl).run();

  // 0006: the organization trigger provisions one routing row with each
  // company. The file holds a backfill and a trigger, so each statement is
  // prepared on its own (the trigger body contains semicolons).
  const provisioning = provisioningSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const triggerStart = provisioning.search(/create trigger/i);
  if (triggerStart < 0) {
    throw new Error("The tenant provisioning migration has no trigger.");
  }
  await config.AUTH_DB.prepare(provisioning.slice(0, triggerStart).trim()).run();
  await config.AUTH_DB.prepare(provisioning.slice(triggerStart).trim()).run();

  return auth;
}

/**
 * Bindings for driving the Worker's own `fetch` export.
 *
 * `cf workers types` writes the configured vars as literal string types, so
 * pointing the Worker at the test origin needs one assertion. The runtime shape
 * is exactly what the Worker reads.
 */
export function workerEnv(overrides: Partial<AuthBindings> = {}): Env {
  return {
    ...env,
    ...bindings(overrides),
  } as unknown as Env;
}

/** Sends one request through the authorization server's real HTTP handler. */
export function authRequest(
  auth: Auth,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return auth.handler(new Request(`${TEST_ORIGIN}${path}`, init));
}

/**
 * Reads every `Set-Cookie` value from a response.
 *
 * `Headers.getSetCookie()` is the only API that keeps multiple cookies apart;
 * joining them through `get("set-cookie")` would split on the wrong commas.
 */
export function setCookies(response: Response): string[] {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  return headers.getSetCookie?.() ?? [];
}

/** Turns `Set-Cookie` values into a single `Cookie` request header. */
export function cookieHeader(response: Response): string {
  return setCookies(response)
    .map((cookie) => cookie.split(";")[0]?.trim() ?? "")
    .filter((pair) => pair !== "")
    .join("; ");
}

/** Creates a user directly through the auth API (not the HTTP routes). */
export async function createUser(
  auth: Auth,
  name = "Test User",
): Promise<{ id: string; email: string; password: string }> {
  const email = `user-${crypto.randomUUID()}@stockroom.test`;
  const result = await auth.api.signUpEmail({
    body: { email, password: TEST_PASSWORD, name },
  });

  return { id: result.user.id, email, password: TEST_PASSWORD };
}

/** Signs in over HTTP so the response carries a real session cookie. */
export async function signInOverHttp(
  auth: Auth,
  email: string,
  password: string,
  ip = "203.0.113.10",
): Promise<string> {
  const response = await authRequest(auth, "/sign-in/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: TEST_ORIGIN,
      "cf-connecting-ip": ip,
    },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error(`sign-in failed with ${response.status}`);
  }

  const cookie = cookieHeader(response);
  if (cookie === "") throw new Error("sign-in returned no session cookie");

  return cookie;
}

/** base64url without padding, the encoding PKCE uses. */
export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A fresh PKCE verifier and its S256 challenge. */
export async function createPkce(): Promise<{
  verifier: string;
  challenge: string;
}> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64Url(bytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );

  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

/** A dynamic client registration request body that this server accepts. */
export function registrationBody(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    client_name: "Test MCP client",
    redirect_uris: ["https://client.example/callback"],
    token_endpoint_auth_method: "none",
    // Only the grant this server advertises; there is no `offline_access`, so
    // a refresh grant would never be usable.
    grant_types: ["authorization_code"],
    response_types: ["code"],
    application_type: "web",
    scope: "openid profile email",
    ...overrides,
  };
}

/** Registers one dynamic client and returns its `client_id`. */
export async function registerClient(
  auth: Auth,
  options: { ip?: string; body?: Record<string, unknown> } = {},
): Promise<string> {
  const response = await authRequest(auth, "/oauth2/register", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "cf-connecting-ip": options.ip ?? "203.0.113.20",
    },
    body: JSON.stringify(registrationBody(options.body)),
  });

  if (response.status !== 201) {
    throw new Error(
      `registration failed with ${response.status}: ${await response.text()}`,
    );
  }

  const body = (await response.json()) as { client_id?: string };
  if (!body.client_id) throw new Error("registration returned no client_id");

  return body.client_id;
}
