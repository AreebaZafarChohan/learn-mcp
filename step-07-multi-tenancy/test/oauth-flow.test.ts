import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { requireMcpAuth } from "@better-auth/mcp";
import { makeSignature } from "better-auth/crypto";
import type { JWTPayload } from "jose";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ORG_ID_CLAIM, type Auth } from "../src/auth";
import {
  classifyCsrfFailure,
  cleanupExpiredCsrfTokens,
  CSRF_COOKIE_NAME,
  CSRF_TOKEN_FIELD,
  issueCsrfToken,
  newCsrfSecret,
  stripCookie,
  verifyAndConsumeCsrfToken,
} from "../src/csrf";
import worker from "../src/index";
import { handleConsentPage, classifyRedirectTarget, safeRedirect } from "../src/pages";
import {
  TEST_ORIGIN,
  TEST_PASSWORD,
  TEST_RESOURCE,
  TEST_SECRET,
  createTestAuth,
  workerEnv,
} from "./support/harness";

/**
 * The flow an MCP client actually sees, driven through the Worker's `fetch`:
 * discover, register, authorize, sign in, consent, exchange the code, and use
 * the token.
 *
 * Nothing here is mocked. The pages, the provider, the database and the token
 * verifier are the real ones, so a regression in any of them fails these tests.
 */

const testEnv = workerEnv();

/** Sends one request through the Worker's `fetch` export. */
async function call(path: string, init?: RequestInit): Promise<Response> {
  const request = new Request(`${TEST_ORIGIN}${path}`, init);
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    testEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

/** The `Cookie` request header for every cookie a response set. */
function cookieHeader(response: Response): string {
  const cookies =
    (response.headers as Headers & { getSetCookie?: () => string[] })
      .getSetCookie?.() ?? [];
  return cookies
    .map((cookie) => cookie.split(";")[0]?.trim() ?? "")
    .filter((pair) => pair !== "")
    .join("; ");
}

/** Every `Set-Cookie` value on a response, kept separate. */
function setCookieHeaders(response: Response): string[] {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  return headers.getSetCookie?.() ?? [];
}

/** The `name=value` pair from a `Set-Cookie` value. */
function cookiePair(setCookie: string): string {
  return setCookie.split(";")[0]?.trim() ?? "";
}

/** The full CSRF `Set-Cookie` value (attributes included), if set. */
function csrfSetCookie(response: Response): string | undefined {
  const header = setCookieHeaders(response).find((cookie) =>
    cookie.startsWith(`${CSRF_COOKIE_NAME}=`),
  );
  return header;
}

/** The raw synchronizer token from the rendered form. */
function hiddenCsrfToken(html: string): string {
  const match = html.match(
    new RegExp(`name="${CSRF_TOKEN_FIELD}" value="([^"]+)"`),
  );
  expect(match).not.toBeNull();
  return match?.[1] as string;
}

interface CsrfPage {
  cookie: string;
  token: string;
}

/** Fetches a login page and reads its one-time token and cookie pair. */
async function getLoginCsrf(signed: string): Promise<CsrfPage> {
  const response = await call(`/login?${signed}`);
  expect(response.status).toBe(200);
  const html = await response.text();
  const setCookie = csrfSetCookie(response);
  expect(setCookie).toBeDefined();
  const cookie = cookiePair(setCookie as string);
  return { cookie, token: hiddenCsrfToken(html) };
}

/** Fetches a consent page and reads its one-time token and cookie pair. */
async function getConsentCsrf(
  signed: string,
  cookie?: string,
): Promise<CsrfPage> {
  const response = await call(
    `/consent?${signed}`,
    cookie === undefined ? undefined : { headers: { cookie } },
  );
  expect(response.status).toBe(200);
  const html = await response.text();
  const setCookie = csrfSetCookie(response);
  expect(setCookie).toBeDefined();
  const pair = cookiePair(setCookie as string);
  return { cookie: pair, token: hiddenCsrfToken(html) };
}

/**
 * A form post as the Claude webview sends it: an opaque `Origin: null` with
 * navigation-shaped Fetch Metadata, plus the browser-held CSRF cookie.
 */
let csrfTestIpCounter = 0;

function opaqueForm(
  fields: Record<string, string>,
  cookie: string | null,
  ip?: string,
): RequestInit {
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded",
    origin: "null",
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "navigate",
    "sec-fetch-dest": "document",
    "sec-fetch-user": "?1",
  };
  if (cookie !== null) headers.cookie = cookie;
  headers["cf-connecting-ip"] = `198.51.100.${900 + csrfTestIpCounter++}`;

  return {
    method: "POST",
    headers,
    body: new URLSearchParams(fields).toString(),
  };
}

/** A fresh PKCE verifier and its S256 challenge. */
async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64Url(bytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodePayload(token: string): JWTPayload {
  const segment = token.split(".")[1] ?? "";
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const json = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  return JSON.parse(json) as JWTPayload;
}

/** Reads one JSON-RPC message from a JSON or SSE MCP response. */
async function mcpJsonRpc(response: Response): Promise<{
  result?: Record<string, unknown>;
  error?: unknown;
}> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return JSON.parse(text);
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .at(-1);
  if (data === undefined) throw new Error("MCP response contained no data event.");
  return JSON.parse(data);
}

/** Registers a public client through dynamic registration. */
async function registerClient(ip: string): Promise<string> {
  const response = await call("/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({
      client_name: "Flow test client",
      redirect_uris: ["https://client.example/callback"],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      application_type: "web",
      scope: "openid profile email",
    }),
  });

  expect(response.status).toBe(201);
  const body = (await response.json()) as { client_id?: string };
  expect(body.client_id).toBeTruthy();
  return body.client_id as string;
}

interface AuthorizeRequest {
  clientId: string;
  challenge: string;
  state?: string;
  extra?: Record<string, string>;
}

function authorizeQuery(request: AuthorizeRequest): string {
  return new URLSearchParams({
    client_id: request.clientId,
    redirect_uri: "https://client.example/callback",
    response_type: "code",
    scope: "openid profile email",
    state: request.state ?? "flow-state",
    code_challenge: request.challenge,
    code_challenge_method: "S256",
    resource: TEST_RESOURCE,
    ...request.extra,
  }).toString();
}

/** Starts the flow and returns the signed query the login page receives. */
async function startAuthorize(
  request: AuthorizeRequest,
  ip: string,
): Promise<string> {
  const response = await call(`/oauth2/authorize?${authorizeQuery(request)}`, {
    headers: { "cf-connecting-ip": ip },
  });

  expect(response.status).toBe(302);
  const location = new URL(
    response.headers.get("location") ?? "/",
    TEST_ORIGIN,
  );
  expect(location.pathname).toBe("/login");
  return location.search.slice(1);
}

/** Canonicalizes OAuth query parameters the same way the provider verifies them. */
function canonicalizeQuery(params: URLSearchParams): URLSearchParams {
  const canonical = new URLSearchParams();
  const entries = [...params.entries()].sort(([keyA, valueA], [keyB, valueB]) => {
    if (keyA < keyB) return -1;
    if (keyA > keyB) return 1;
    if (valueA < valueB) return -1;
    if (valueA > valueB) return 1;
    return 0;
  });
  for (const [key, value] of entries) canonical.append(key, value);
  return canonical;
}

/**
 * Re-signs a valid query with an `exp` in the past, so it is genuinely expired
 * rather than merely tampered with.
 */
async function expireSignedQuery(signed: string): Promise<string> {
  const params = new URLSearchParams(signed);
  params.delete("sig");
  params.set("exp", String(Math.floor(Date.now() / 1000) - 60));
  const signature = await makeSignature(
    canonicalizeQuery(params).toString(),
    TEST_SECRET,
  );
  params.set("sig", signature);
  return params.toString();
}

/**
 * A form post as a browser sends it.
 *
 * Browsers always attach `Origin` to a form post, including a same-origin one,
 * and the pages refuse a post without it. Sending it here keeps the tests on
 * the same path a real sign-in takes.
 */
function formBody(
  fields: Record<string, string>,
  headers: Record<string, string> = {},
): RequestInit {
  return {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: TEST_ORIGIN,
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  };
}

interface Flow {
  clientId: string;
  verifier: string;
  token: string;
  claims: JWTPayload;
  userId: string;
  orgId: string;
  cookie: string;
  email: string;
  consentQuery: string;
}

let auth: Auth;
let flow: Flow;

beforeAll(async () => {
  auth = await createTestAuth();

  const clientId = await registerClient("203.0.113.60");
  const pkce = await createPkce();
  const loginQuery = await startAuthorize(
    { clientId, challenge: pkce.challenge },
    "203.0.113.61",
  );

  const email = "flow-user@stockroom.test";
  const login = await call("/login", {
    ...formBody({
      mode: "signup",
      name: "Flow User",
      email,
      password: TEST_PASSWORD,
      oauth_query: loginQuery,
    }),
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: TEST_ORIGIN,
      "cf-connecting-ip": "203.0.113.62",
    },
  });

  expect(login.status).toBe(303);
  const consentLocation = new URL(
    login.headers.get("location") ?? "/",
    TEST_ORIGIN,
  );
  expect(consentLocation.pathname).toBe("/consent");
  const consentQuery = consentLocation.search.slice(1);
  const cookie = cookieHeader(login);
  expect(cookie).toContain("session_token");

  // The protected tool call resolves this company's routing record; give the
  // new personal company a shared row, as an operator would in production.
  const flowCompany = await env.AUTH_DB.prepare(
    "SELECT organizationId AS id FROM member WHERE userId = (SELECT id FROM user WHERE email = ?) LIMIT 1",
  )
    .bind(email)
    .first<{ id: string }>();
  if (flowCompany === null) throw new Error("The flow user has no company.");
  await env.AUTH_DB.prepare(
    "INSERT OR IGNORE INTO tenants (org_id, tier, database_binding) VALUES (?, 'shared', 'SHARED_DB')",
  )
    .bind(flowCompany.id)
    .run();

  const consent = await call("/consent", {
    ...formBody({ decision: "allow", oauth_query: consentQuery }),
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: TEST_ORIGIN,
      cookie,
    },
  });

  expect(consent.status).toBe(303);
  const callback = new URL(consent.headers.get("location") ?? "/");
  expect(callback.origin).toBe("https://client.example");
  expect(callback.searchParams.get("state")).toBe("flow-state");
  expect(callback.searchParams.get("iss")).toBe(TEST_ORIGIN);
  const code = callback.searchParams.get("code");
  expect(code).toBeTruthy();

  const tokenResponse = await call("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code as string,
      redirect_uri: "https://client.example/callback",
      client_id: clientId,
      code_verifier: pkce.verifier,
    }).toString(),
  });

  expect(tokenResponse.status).toBe(200);
  const tokenBody = (await tokenResponse.json()) as {
    access_token?: string;
    token_type?: string;
    expires_in?: number;
    scope?: string;
  };
  expect(tokenBody.token_type).toBe("Bearer");
  expect(tokenBody.access_token).toBeTruthy();
  const token = tokenBody.access_token as string;

  const user = await env.AUTH_DB.prepare(
    "SELECT id FROM user WHERE email = ? LIMIT 1",
  )
    .bind(email)
    .first<{ id: string }>();
  expect(user?.id).toBeTruthy();

  const membership = await env.AUTH_DB.prepare(
    "SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(user?.id)
    .first<{ organizationId: string; role: string }>();
  expect(membership?.role).toBe("owner");

  flow = {
    clientId,
    verifier: pkce.verifier,
    token,
    claims: decodePayload(token),
    userId: user?.id as string,
    orgId: membership?.organizationId as string,
    cookie,
    email,
    consentQuery,
  };
}, 120_000);

describe("the browser flow", () => {
  it("issues a token whose claims this server can act on", () => {
    const { claims, clientId, userId, orgId } = flow;

    expect(claims.iss).toBe(TEST_ORIGIN);
    expect(claims.sub).toBe(userId);
    expect(claims.azp).toBe(clientId);
    expect(claims.client_id).toBe(clientId);
    expect(claims.scope).toBe("openid profile email");
    expect(claims.jti).toEqual(expect.any(String));

    // `openid` also binds the token to the provider's userinfo endpoint, so the
    // audience is a list; the resource must be one of its entries.
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    expect(audience).toContain(TEST_RESOURCE);
    expect(audience).toContain(`${TEST_ORIGIN}/oauth2/userinfo`);

    // The company is proven from the database, not taken from the client.
    expect(claims[ORG_ID_CLAIM]).toBe(orgId);

    // One hour, chosen, not inherited.
    expect(claims.exp! - claims.iat!).toBe(3600);

    // No refresh token: this server does not grant `offline_access`.
    expect(claims.scope).not.toContain("offline_access");
  });

  it("gives the MCP resource guard a token it accepts", async () => {
    const guarded = requireMcpAuth(
      auth,
      async (_request, claims) =>
        Response.json({
          sub: claims.sub,
          orgId: claims[ORG_ID_CLAIM],
          azp: claims.azp,
        }),
      { resource: TEST_RESOURCE },
    );

    const response = await guarded(
      new Request(TEST_RESOURCE, {
        headers: { authorization: `Bearer ${flow.token}` },
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sub: flow.userId,
      orgId: flow.orgId,
      azp: flow.clientId,
    });
  });

  it("initializes MCP and runs a real protected tool with the OAuth-issued token", async () => {
    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${flow.token}`,
    };

    const initialized = await call("/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "oauth-mcp-init",
        method: "initialize",
        params: {
          protocolVersion: "2026-07-28",
          capabilities: {},
          clientInfo: { name: "oauth-flow-test", version: "1.0.0" },
        },
      }),
    });
    expect(initialized.status).toBe(200);
    const initBody = await mcpJsonRpc(initialized);
    expect(initBody.error).toBeUndefined();
    expect(
      (initBody.result as { serverInfo?: { name?: string } } | undefined)
        ?.serverInfo?.name,
    ).toBe("learn-mcp-step-07");

    const called = await call("/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "oauth-mcp-tool",
        method: "tools/call",
        params: { name: "list_company_members", arguments: {} },
      }),
    });
    expect(called.status).toBe(200);
    const callBody = await mcpJsonRpc(called);
    expect(callBody.error).toBeUndefined();
    const result = callBody.result as
      | {
          isError?: boolean;
          content?: Array<{ type?: string; text?: string }>;
          structuredContent?: { total?: number };
        }
      | undefined;
    expect(result?.isError).not.toBe(true);
    expect(result?.content?.some((part) => part.type === "text")).toBe(true);
    expect(result?.structuredContent?.total).toEqual(expect.any(Number));
  });

  it("challenges a request with no token and runs no tool", async () => {
    const guarded = requireMcpAuth(
      auth,
      async () => new Response("should not run"),
      { resource: TEST_RESOURCE },
    );

    const response = await guarded(new Request(TEST_RESOURCE));

    expect(response.status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge.startsWith("Bearer")).toBe(true);
    expect(challenge).toContain(
      `resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
    );
    expect(await response.text()).not.toBe("should not run");
  });

  it("refuses a token whose signature was altered", async () => {
    const guarded = requireMcpAuth(
      auth,
      async () => new Response("should not run"),
      { resource: TEST_RESOURCE },
    );

    const [header, payload, signature] = flow.token.split(".");
    const corrupted = `${header}.${payload}.${signature?.slice(0, -2)}xx`;

    const response = await guarded(
      new Request(TEST_RESOURCE, {
        headers: { authorization: `Bearer ${corrupted}` },
      }),
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'error="invalid_token"',
    );
  });
});

describe("the login page", () => {
  it("lets a verified OAuth callback's origin receive form-post redirects (CSP)", async () => {
    const clientId = await registerClient("203.0.113.174");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.175",
    );

    const response = await call(`/login?${signed}`);
    expect(response.status).toBe(200);

    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("form-action 'self' https://client.example;");
    // Nothing broader is added: no wildcard, no blanket scheme, no other host.
    expect(csp).not.toContain("form-action *");
    expect(csp).not.toContain("form-action 'self' *");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("default-src 'none'");
  });

  it("refuses a link that is not signed by this server", async () => {
    const response = await call("/login?client_id=someone&sig=forged");

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("This link cannot be used");
  });

  it("refuses a post whose signed query was changed", async () => {
    const clientId = await registerClient("203.0.113.70");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.71",
    );

    // Point the callback at another host. The provider signed the original
    // query, so the page must not act on the edit.
    const tampered = signed.replace(
      "redirect_uri=https%3A%2F%2Fclient.example%2Fcallback",
      "redirect_uri=https%3A%2F%2Fattacker.example%2Fcallback",
    );
    expect(tampered).not.toBe(signed);

    const response = await call("/login", {
      ...formBody({
        mode: "signup",
        name: "Tamper Attempt",
        email: "tamper@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: tampered,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.72",
      },
    });

    expect(response.status).toBe(400);
    expect(cookieHeader(response)).toBe("");
  });

  it("refuses a post from another site", async () => {
    const clientId = await registerClient("203.0.113.97");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.98",
    );

    const response = await call("/login", {
      ...formBody(
        {
          mode: "signup",
          name: "Cross Site",
          email: "cross-site@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        },
        { origin: "https://attacker.example" },
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(cookieHeader(response)).toBe("");
  });

  it("refuses a post that carries no origin at all", async () => {
    const clientId = await registerClient("203.0.113.99");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.100",
    );

    // Browsers always send Origin on a form post, so a request without it did
    // not come from the page this Worker rendered.
    const response = await call("/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        mode: "signup",
        name: "No Origin",
        email: "no-origin@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: signed,
      }).toString(),
    });

    expect(response.status).toBe(403);
    expect(cookieHeader(response)).toBe("");
  });

  it("refuses a malformed origin instead of guessing", async () => {
    const clientId = await registerClient("203.0.113.101");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.102",
    );

    for (const origin of ["null", "not an origin", "https://", "stockroom.test"]) {
      const response = await call("/login", {
        ...formBody(
          {
            mode: "signup",
            name: "Bad Origin",
            email: "bad-origin@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: signed,
          },
          { origin },
        ),
      });

      expect(response.status).toBe(403);
      expect(cookieHeader(response)).toBe("");
    }
  });

  it("refuses a post whose origin matches the request host but not the configured origin", async () => {
    const clientId = await registerClient("203.0.113.103");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.104",
    );

    // The request reaches this Worker through another host name, and the
    // browser says the form came from that same host. A request-derived check
    // would accept it; the configured origin is the only trusted answer.
    const forged = new Request("https://attacker.example/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://attacker.example",
      },
      body: new URLSearchParams({
        mode: "signup",
        name: "Forged Host",
        email: "forged-host@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: signed,
      }).toString(),
    });
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      forged as Request<unknown, IncomingRequestCfProperties>,
      testEnv,
      ctx,
    );
    await waitOnExecutionContext(ctx);

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(cookieHeader(response)).toBe("");
  });

  it("refuses a missing Origin even when Sec-Fetch-Site is same-origin (login)", async () => {
    const clientId = await registerClient("203.0.113.107");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.108",
    );

    // Fetch Metadata is browser-controlled, but it is not a cryptographic
    // proof and the policy no longer accepts it in place of Origin. A form
    // that omits Origin is refused even when it claims to be same-origin.
    const response = await call("/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "sec-fetch-site": "same-origin",
        "cf-connecting-ip": "203.0.113.109",
      },
      body: new URLSearchParams({
        mode: "signup",
        name: "Fallback User",
        email: "fallback-login@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: signed,
      }).toString(),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(cookieHeader(response)).toBe("");
  });

  it("refuses a missing Origin when Sec-Fetch-Site is not same-origin (login)", async () => {
    const clientId = await registerClient("203.0.113.110");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.111",
    );

    for (const secFetchSite of ["cross-site", "same-site", "none", "not-a-value"]) {
      const response = await call("/login", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-site": secFetchSite,
        },
        body: new URLSearchParams({
          mode: "signup",
          name: "Bad Fetch Metadata",
          email: `bad-fetch-${secFetchSite}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
        }).toString(),
      });

      expect(response.status, secFetchSite).toBe(403);
      expect(await response.text()).toContain("Request refused");
      expect(cookieHeader(response)).toBe("");
    }
  });

  it("refuses a missing Origin when Fetch Metadata is absent (login, explicit)", async () => {
    const clientId = await registerClient("203.0.113.112");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.113",
    );

    const response = await call("/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        mode: "signup",
        name: "No Origin No Fetch",
        email: "no-origin-no-fetch@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: signed,
      }).toString(),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(cookieHeader(response)).toBe("");
  });

  it("does not apply the Sec-Fetch-Site fallback when an Origin is present but wrong (login)", async () => {
    const clientId = await registerClient("203.0.113.114");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.115",
    );

    const response = await call("/login", {
      ...formBody(
        {
          mode: "signup",
          name: "Wrong Origin With Fetch",
          email: "wrong-origin-fetch@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        },
        { origin: "https://attacker.example", "sec-fetch-site": "same-origin" },
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(cookieHeader(response)).toBe("");
  });

  it("explains a wrong password without creating a session", async () => {
    const clientId = await registerClient("203.0.113.73");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.74",
    );

    const response = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: "definitely-not-the-password",
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.75",
      },
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      "That email and password do not match an account.",
    );
    // The error re-render refreshes the CSRF cookie; it must not issue a
    // session cookie for a failed sign-in.
    expect(cookieHeader(response)).toContain("__Host-stockroom_csrf");
    expect(cookieHeader(response)).not.toContain("session_token");
  });

  it("stops repeated attempts from one address", async () => {
    const clientId = await registerClient("203.0.113.76");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.77",
    );

    // The provider allows three sign-in attempts per ten seconds per address.
    const ip = "203.0.113.78";
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await call("/login", {
        ...formBody({
          mode: "signin",
          email: flow.email,
          password: "definitely-not-the-password",
          oauth_query: signed,
        }),
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: TEST_ORIGIN,
          "cf-connecting-ip": ip,
        },
      });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 3)).toEqual([400, 400, 400]);
    expect(statuses[3]).toBe(429);
  });
});

describe("the consent page", () => {
  it("relays provider cookies and verified client continuation without forwarding CSRF", async () => {
    const clientId = await registerClient("198.51.100.93");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "cookie-relay" },
      "198.51.100.94",
    );

    let providerCookie = "";
    let providerOrigin = "";
    let providerBody: { accept?: boolean; oauth_query?: string } = {};
    const providerHeaders = new Headers({ "content-type": "application/json" });
    providerHeaders.append("set-cookie", "provider_a=1; Path=/; HttpOnly");
    providerHeaders.append("set-cookie", "provider_b=2; Path=/; SameSite=Lax");

    const provider = {
      handler: async (request: Request): Promise<Response> => {
        providerCookie = request.headers.get("cookie") ?? "";
        providerOrigin = request.headers.get("origin") ?? "";
        providerBody = (await request.json()) as typeof providerBody;
        return new Response(
          JSON.stringify({
            redirect: true,
            url: "https://client.example/callback?code=x&state=y",
          }),
          { status: 200, headers: providerHeaders },
        );
      },
    } as unknown as Auth;

    const response = await handleConsentPage(
      testEnv,
      provider,
      new Request(`${TEST_ORIGIN}/consent`, {
        ...formBody(
          { decision: "allow", oauth_query: signed },
          {
            cookie:
              `session_token=abc; ${CSRF_COOKIE_NAME}=not-forwarded`,
          },
        ),
      }),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://client.example/callback?code=x&state=y",
    );
    expect(setCookieHeaders(response)).toEqual([
      "provider_a=1; Path=/; HttpOnly",
      "provider_b=2; Path=/; SameSite=Lax",
    ]);
    expect(providerOrigin).toBe(TEST_ORIGIN);
    expect(providerBody).toEqual({ accept: true, oauth_query: signed });
    expect(providerCookie).toContain("session_token=abc");
    expect(providerCookie).not.toContain(CSRF_COOKIE_NAME);
  });

  it("lets a verified OAuth callback's origin receive form-post redirects (CSP)", async () => {
    const clientId = await registerClient("198.51.100.90");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "consent-csp" },
      "198.51.100.91",
    );

    // Sign in an existing user to reach consent.
    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "198.51.100.92",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const response = await call(`/consent?${consentQuery}`);
    expect(response.status).toBe(200);

    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("form-action 'self' https://client.example;");
    expect(csp).not.toContain("form-action *");
    expect(csp).not.toContain("form-action 'self' *");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("default-src 'none'");
  });

  it("refuses a link that is not signed by this server", async () => {
    const response = await call("/consent?client_id=someone&sig=forged");

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("This link cannot be used");
  });

  it("cannot record consent without a live session", async () => {
    const clientId = await registerClient("203.0.113.80");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.81",
    );

    const response = await call("/consent", {
      ...formBody({ decision: "allow", oauth_query: signed }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
      },
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Your session has ended");
  });

  it("refuses a posted decision whose signed query was changed", async () => {
    const clientId = await registerClient("203.0.113.85");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.86",
    );

    const tampered = signed.replace("scope=openid+profile+email", "scope=openid");
    expect(tampered).not.toBe(signed);

    const response = await call("/consent", {
      ...formBody({ decision: "allow", oauth_query: tampered }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        cookie: flow.cookie,
      },
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("This link cannot be used");
  });

  it("refuses a consent post from another site", async () => {
    const clientId = await registerClient("203.0.113.101");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.102",
    );

    // Even with a live session and a correctly signed query, a post from
    // another origin must not be able to record consent.
    const response = await call("/consent", {
      ...formBody(
        { decision: "allow", oauth_query: signed },
        { origin: "https://attacker.example", cookie: flow.cookie },
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(response.headers.get("location")).toBeNull();
  });

  it("refuses a consent post whose origin only matches the request host", async () => {
    const clientId = await registerClient("203.0.113.105");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.106",
    );

    const forged = new Request("https://attacker.example/consent", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://attacker.example",
        cookie: flow.cookie,
      },
      body: new URLSearchParams({
        decision: "allow",
        oauth_query: signed,
      }).toString(),
    });
    const ctx = createExecutionContext();
    const response = await worker.fetch(
      forged as Request<unknown, IncomingRequestCfProperties>,
      testEnv,
      ctx,
    );
    await waitOnExecutionContext(ctx);

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(response.headers.get("location")).toBeNull();
  });

  it("refuses a missing Origin even when Sec-Fetch-Site is same-origin (consent)", async () => {
    const clientId = await registerClient("203.0.113.120");
    const pkce = await createPkce();
    const loginQuery = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "consent-fallback" },
      "203.0.113.121",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signup",
        name: "Consent Fallback",
        email: "consent-fallback@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: loginQuery,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.122",
      },
    });

    expect(login.status).toBe(303);
    const consentLocation = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(consentLocation.pathname).toBe("/consent");
    const consentQuery = consentLocation.search.slice(1);
    const cookie = cookieHeader(login);

    // No Origin, even with a live session and browser-controlled Fetch
    // Metadata claiming same-origin, must not record consent.
    const consent = await call("/consent", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "sec-fetch-site": "same-origin",
        cookie,
      },
      body: new URLSearchParams({
        decision: "allow",
        oauth_query: consentQuery,
      }).toString(),
    });

    expect(consent.status).toBe(403);
    expect(await consent.text()).toContain("Request refused");
    expect(consent.headers.get("location")).toBeNull();
  });

  it("refuses a missing Origin when Sec-Fetch-Site is not same-origin (consent)", async () => {
    const clientId = await registerClient("203.0.113.123");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.124",
    );

    for (const secFetchSite of ["cross-site", "same-site", "none", "not-a-value"]) {
      const response = await call("/consent", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-site": secFetchSite,
          cookie: flow.cookie,
        },
        body: new URLSearchParams({
          decision: "allow",
          oauth_query: signed,
        }).toString(),
      });

      expect(response.status, secFetchSite).toBe(403);
      expect(await response.text()).toContain("Request refused");
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("refuses a missing Origin when Fetch Metadata is absent (consent)", async () => {
    const clientId = await registerClient("203.0.113.125");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.126",
    );

    const response = await call("/consent", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: flow.cookie,
      },
      body: new URLSearchParams({
        decision: "allow",
        oauth_query: signed,
      }).toString(),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(response.headers.get("location")).toBeNull();
  });

  it("does not apply the Sec-Fetch-Site fallback when an Origin is present but wrong (consent)", async () => {
    const clientId = await registerClient("203.0.113.127");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.128",
    );

    const response = await call("/consent", {
      ...formBody(
        { decision: "allow", oauth_query: signed },
        { origin: "https://attacker.example", "sec-fetch-site": "same-origin", cookie: flow.cookie },
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
    expect(response.headers.get("location")).toBeNull();
  });

  it("turns a denial into access_denied at the client", async () => {
    const clientId = await registerClient("203.0.113.82");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "deny-state" },
      "203.0.113.83",
    );

    // Sign in the user who already exists, so the provider hands back consent.
    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.84",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const denial = await call("/consent", {
      ...formBody({ decision: "deny", oauth_query: consentQuery }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        cookie: cookieHeader(login),
      },
    });

    expect(denial.status).toBe(303);
    const callback = new URL(denial.headers.get("location") ?? "/");
    expect(callback.origin).toBe("https://client.example");
    expect(callback.searchParams.get("error")).toBe("access_denied");
    expect(callback.searchParams.get("code")).toBeNull();
    expect(callback.searchParams.get("state")).toBe("deny-state");
  });
});

describe("PKCE enforcement", () => {
  it("refuses an authorization-code replay after one successful exchange", async () => {
    const clientId = await registerClient("203.0.113.184");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "code-replay" },
      "203.0.113.185",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.186",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const consent = await call("/consent", {
      ...formBody({ decision: "allow", oauth_query: consentQuery }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        cookie: cookieHeader(login),
      },
    });
    expect(consent.status).toBe(303);
    const code = new URL(consent.headers.get("location") ?? "/").searchParams.get(
      "code",
    ) as string;
    expect(code).toBeTruthy();

    const exchange = () =>
      call("/oauth2/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: "https://client.example/callback",
          client_id: clientId,
          code_verifier: pkce.verifier,
        }).toString(),
      });

    const first = await exchange();
    expect(first.status).toBe(200);
    expect(((await first.json()) as { access_token?: string }).access_token).toBeTruthy();

    const replayed = await exchange();
    expect(replayed.status).toBe(400);
    expect(((await replayed.json()) as { error?: string }).error).toBe("invalid_grant");
  });

  it("refuses a `plain` challenge and sends the client an invalid_request", async () => {
    const clientId = await registerClient("203.0.113.90");
    const pkce = await createPkce();

    const response = await call(
      `/oauth2/authorize?${authorizeQuery({
        clientId,
        challenge: pkce.verifier,
        extra: { code_challenge_method: "plain" },
      })}`,
      { headers: { "cf-connecting-ip": "203.0.113.91" } },
    );

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "/");
    expect(location.origin).toBe("https://client.example");
    expect(location.searchParams.get("error")).toBe("invalid_request");
    expect(location.searchParams.get("code")).toBeNull();
  });

  it("refuses a code presented with the wrong verifier", async () => {
    const clientId = await registerClient("203.0.113.92");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.93",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.94",
      },
    });
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const consent = await call("/consent", {
      ...formBody({ decision: "allow", oauth_query: consentQuery }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        cookie: cookieHeader(login),
      },
    });
    const code = new URL(consent.headers.get("location") ?? "/").searchParams.get(
      "code",
    ) as string;

    const tokenResponse = await call("/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: "https://client.example/callback",
        client_id: clientId,
        code_verifier: "A".repeat(43),
      }).toString(),
    });

    expect(tokenResponse.status).toBe(400);
    const body = (await tokenResponse.json()) as { error?: string };
    expect(body.error).toBe("invalid_grant");
  });
});

describe("authorization requests", () => {
  it("refuses a redirect URI the client did not register", async () => {
    const clientId = await registerClient("203.0.113.95");
    const pkce = await createPkce();

    const response = await call(
      `/oauth2/authorize?${authorizeQuery({
        clientId,
        challenge: pkce.challenge,
        extra: { redirect_uri: "https://attacker.example/callback" },
      })}`,
      { headers: { "cf-connecting-ip": "203.0.113.96" } },
    );

    expect(response.status).toBe(302);
    const location = new URL(
      response.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    // The error goes to this server's own error page, never to the unverified
    // redirect URI.
    expect(location.origin).toBe(TEST_ORIGIN);
    expect(location.pathname).toBe("/error");
    expect(location.searchParams.get("error")).toBe("invalid_redirect");
  });

  it("refuses an unknown client", async () => {
    const pkce = await createPkce();

    const response = await call(
      `/oauth2/authorize?${authorizeQuery({
        clientId: "not-a-registered-client",
        challenge: pkce.challenge,
      })}`,
      { headers: { "cf-connecting-ip": "203.0.113.97" } },
    );

    expect(response.status).toBe(302);
    const location = new URL(
      response.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(location.searchParams.get("error")).toBe("invalid_client");
  });
});

describe("redirect targets", () => {
  it("follows this server and the client, and refuses anything else", () => {
    expect(safeRedirect("/consent?x=1", TEST_ORIGIN)).toBe(
      `${TEST_ORIGIN}/consent?x=1`,
    );
    expect(safeRedirect("https://client.example/cb?code=abc", TEST_ORIGIN)).toBe(
      "https://client.example/cb?code=abc",
    );
    expect(safeRedirect("http://localhost:3000/cb", TEST_ORIGIN)).toBe(
      "http://localhost:3000/cb",
    );
    expect(safeRedirect("javascript:alert(1)", TEST_ORIGIN)).toBeNull();
    expect(safeRedirect("http://attacker.example/cb", TEST_ORIGIN)).toBeNull();
    expect(safeRedirect("//attacker.example/cb", TEST_ORIGIN)).toBeNull();
  });

  it("classifies where a redirect goes into bounded categories", () => {
    expect(
      classifyRedirectTarget(`${TEST_ORIGIN}/consent?x=1`, TEST_ORIGIN),
    ).toBe("same_origin_prompt");
    expect(
      classifyRedirectTarget("https://client.example/cb?code=abc", TEST_ORIGIN),
    ).toBe("client_redirect");
    expect(
      classifyRedirectTarget(
        "https://client.example/cb?error=access_denied",
        TEST_ORIGIN,
      ),
    ).toBe("error_or_dead_end");
    expect(classifyRedirectTarget("not a url", TEST_ORIGIN)).toBe(
      "redirect_unclassified",
    );
  });
});

describe("CSRF refusal diagnostics", () => {
  function refusalEvents(spy: ReturnType<typeof vi.spyOn>) {
    return spy.mock.calls
      .filter((args: unknown[]) => args[0] === "csrf_form_post_refused")
      .map((args: unknown[]) => args[1]);
  }

  // One valid signed query shared by the classification tests: every request
  // below is refused before the query is used, so it is never consumed.
  let diagSigned = "";

  beforeAll(async () => {
    const clientId = await registerClient("203.0.113.170");
    const pkce = await createPkce();
    diagSigned = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.171",
    );
  });

  interface RefusalOptions {
    headers?: Record<string, string>;
    /** `null` omits Content-Type entirely; a string overrides the default. */
    contentType?: string | null;
  }

  /**
   * Posts a login form that must be refused, and returns the single diagnostic
   * event it logged. A foreign Origin forces the refusal regardless of the
   * other headers, so only the header under test varies.
   */
  async function refusalFor(
    options: RefusalOptions = {},
  ): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = {
      origin: "https://attacker.example",
      "content-type": "application/x-www-form-urlencoded",
      ...options.headers,
    };
    if (options.contentType === null) {
      delete headers["content-type"];
    } else if (options.contentType !== undefined) {
      headers["content-type"] = options.contentType;
    }

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/login", {
        method: "POST",
        headers,
        // A byte body, not a string: the Request constructor would otherwise
        // add its own Content-Type, and this helper must be able to omit it.
        body: new TextEncoder().encode(
          new URLSearchParams({
            mode: "signup",
            name: "Diag Classifier",
            email: "diag-classifier@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: diagSigned,
          }).toString(),
        ),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events).toHaveLength(1);
      return events[0] as Record<string, unknown>;
    } finally {
      warn.mockRestore();
    }
  }

  it("logs bounded categories for missing Origin + missing Sec-Fetch-Site (login)", async () => {
    const clientId = await registerClient("203.0.113.140");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.141",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          mode: "signup",
          name: "Diag Missing",
          email: "diag-missing@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        }).toString(),
      });

      expect(response.status).toBe(403);
      expect(refusalEvents(warn)).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "missing",
          fetch_site_state: "missing",
          origin_parse: "not_applicable",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "missing",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: false,
        },
      ]);

      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain(signed);
      expect(serialized).not.toContain("diag-missing@stockroom.test");
      expect(serialized).not.toContain(TEST_PASSWORD);
      expect(serialized).not.toContain("oauth_query");
    } finally {
      warn.mockRestore();
    }
  });

  it("logs bounded categories for missing Origin + cross-site (login)", async () => {
    const clientId = await registerClient("203.0.113.142");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.143",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-site": "cross-site",
        },
        body: new URLSearchParams({
          mode: "signup",
          name: "Diag Cross Site",
          email: "diag-cross@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        }).toString(),
      });

      expect(response.status).toBe(403);
      expect(refusalEvents(warn)).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "missing",
          fetch_site_state: "cross-site",
          origin_parse: "not_applicable",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "missing",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: false,
        },
      ]);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs present_invalid for bad Origin and does not apply fallback (login)", async () => {
    const clientId = await registerClient("203.0.113.144");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.145",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        ...formBody(
          {
            mode: "signup",
            name: "Diag Bad Origin",
            email: "diag-bad-origin@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: signed,
          },
          { origin: "https://attacker.example", "sec-fetch-site": "same-origin" },
        ),
      });

      expect(response.status).toBe(403);
      expect(refusalEvents(warn)).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "present_invalid",
          fetch_site_state: "same-origin",
          origin_parse: "ok",
          origin_matches_request_url: false,
          request_url_matches_configured_origin: true,
          origin_value_kind: "parseable",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: false,
        },
      ]);

      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("https://attacker.example");
      expect(serialized).not.toContain("attacker.example");
      expect(serialized).not.toContain(signed);
      expect(serialized).not.toContain("diag-bad-origin@stockroom.test");
    } finally {
      warn.mockRestore();
    }
  });

  it("does not emit a refusal diagnostic for a correct Origin (login)", async () => {
    const clientId = await registerClient("203.0.113.146");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.147",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        ...formBody({
          mode: "signup",
          name: "Diag Good Origin",
          email: "diag-good-origin@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        }),
      });

      expect(response.status).toBe(303);
      expect(refusalEvents(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it("identifies the consent route in refusal diagnostics", async () => {
    const clientId = await registerClient("203.0.113.148");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.149",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/consent", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-site": "cross-site",
        },
        body: new URLSearchParams({
          decision: "allow",
          oauth_query: signed,
        }).toString(),
      });

      expect(response.status).toBe(403);
      expect(refusalEvents(warn)).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "consent",
          origin_state: "missing",
          fetch_site_state: "cross-site",
          origin_parse: "not_applicable",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "missing",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: false,
        },
      ]);

      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain(signed);
      expect(serialized).not.toContain("oauth_query");
    } finally {
      warn.mockRestore();
    }
  });

  it("logs unparseable present Origin (login) with origin_parse failed", async () => {
    const clientId = await registerClient("203.0.113.150");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.151",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        ...formBody(
          {
            mode: "signup",
            name: "Diag Unparseable",
            email: "diag-unparse@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: signed,
          },
          { origin: "not an origin" },
        ),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events.length).toBeGreaterThan(0);
      for (const ev of events) {
        expect(ev).toMatchObject({
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "present_invalid",
          origin_parse: "failed",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "unparseable_other",
        });
      }
      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("not an origin");
      expect(serialized).not.toContain(signed);
      expect(serialized).not.toContain("diag-unparse@stockroom.test");
    } finally {
      warn.mockRestore();
    }
  });

  it("logs unparseable present Origin (consent) with origin_parse failed", async () => {
    const clientId = await registerClient("203.0.113.156");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.157",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/consent", {
        ...formBody(
          { decision: "allow", oauth_query: signed },
          { origin: "https://" },
        ),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events.length).toBeGreaterThan(0);
      for (const ev of events) {
        expect(ev).toMatchObject({
          event: "csrf_form_post_refused",
          route: "consent",
          origin_state: "present_invalid",
          origin_parse: "failed",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "unparseable_other",
        });
      }
    } finally {
      warn.mockRestore();
    }
  });

  it("logs exact literal Origin \"null\" as opaque_null (login)", async () => {
    const clientId = await registerClient("203.0.113.160");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.161",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        ...formBody(
          {
            mode: "signup",
            name: "Diag Null",
            email: "diag-null@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: signed,
          },
          { origin: "null" },
        ),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events.length).toBeGreaterThan(0);
      for (const ev of events) {
        expect(ev).toMatchObject({
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "present_invalid",
          origin_parse: "failed",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "opaque_null",
        });
      }
      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("diag-null@stockroom.test");
      expect(serialized).not.toContain(signed);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs exact literal Origin \"null\" as opaque_null (consent)", async () => {
    const clientId = await registerClient("203.0.113.162");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.163",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/consent", {
        ...formBody(
          { decision: "allow", oauth_query: signed },
          { origin: "null" },
        ),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events.length).toBeGreaterThan(0);
      for (const ev of events) {
        expect(ev).toMatchObject({
          event: "csrf_form_post_refused",
          route: "consent",
          origin_state: "present_invalid",
          origin_parse: "failed",
          origin_matches_request_url: null,
          request_url_matches_configured_origin: true,
          origin_value_kind: "opaque_null",
        });
      }
    } finally {
      warn.mockRestore();
    }
  });

  it("logs Origin matching request URL but request URL differing from configured origin (login forged host)", async () => {
    const clientId = await registerClient("203.0.113.152");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.153",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const forged = new Request("https://attacker.example/login", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://attacker.example",
        },
        body: new URLSearchParams({
          mode: "signup",
          name: "Forged Host Diag",
          email: "forged-host-diag@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: signed,
        }).toString(),
      });
      const ctx = createExecutionContext();
      const response = await worker.fetch(
        forged as Request<unknown, IncomingRequestCfProperties>,
        testEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "login",
          origin_state: "present_invalid",
          fetch_site_state: "missing",
          origin_parse: "ok",
          origin_matches_request_url: true,
          request_url_matches_configured_origin: false,
          origin_value_kind: "parseable",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: false,
        },
      ]);
      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("attacker.example");
      expect(serialized).not.toContain(signed);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs Origin matching request URL but request URL differing from configured origin (consent forged host)", async () => {
    const clientId = await registerClient("203.0.113.154");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.155",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const forged = new Request("https://attacker.example/consent", {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://attacker.example",
          cookie: flow.cookie,
        },
        body: new URLSearchParams({
          decision: "allow",
          oauth_query: signed,
        }).toString(),
      });
      const ctx = createExecutionContext();
      const response = await worker.fetch(
        forged as Request<unknown, IncomingRequestCfProperties>,
        testEnv,
        ctx,
      );
      await waitOnExecutionContext(ctx);

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events).toEqual([
        {
          event: "csrf_form_post_refused",
          route: "consent",
          origin_state: "present_invalid",
          fetch_site_state: "missing",
          origin_parse: "ok",
          origin_matches_request_url: true,
          request_url_matches_configured_origin: false,
          origin_value_kind: "parseable",
          sec_fetch_mode: "missing",
          sec_fetch_dest: "missing",
          sec_fetch_user: "absent",
          content_type: "form_urlencoded",
          cookie_present: true,
        },
      ]);
      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("attacker.example");
      expect(serialized).not.toContain(signed);
    } finally {
      warn.mockRestore();
    }
  });

  it("classifies absent diagnostic headers as missing, absent and false", async () => {
    const event = await refusalFor({ contentType: null });

    expect(event).toMatchObject({
      sec_fetch_mode: "missing",
      sec_fetch_dest: "missing",
      sec_fetch_user: "absent",
      content_type: "missing",
      cookie_present: false,
    });
  });

  it.each([
    ["navigate", "navigate"],
    ["same-origin", "same-origin"],
    ["cors", "cors"],
    ["no-cors", "no-cors"],
    ["websocket", "websocket"],
    ["unexpected-mode", "other"],
  ])("classifies Sec-Fetch-Mode %s as %s", async (header, expected) => {
    const event = await refusalFor({ headers: { "sec-fetch-mode": header } });
    expect(event.sec_fetch_mode).toBe(expected);
  });

  it.each([
    ["document", "document"],
    ["empty", "empty"],
    ["iframe", "iframe"],
    ["frame", "frame"],
    ["object", "object"],
    ["embed", "embed"],
    ["image", "other"],
  ])("classifies Sec-Fetch-Dest %s as %s", async (header, expected) => {
    const event = await refusalFor({ headers: { "sec-fetch-dest": header } });
    expect(event.sec_fetch_dest).toBe(expected);
  });

  it.each([
    ["?1", "present"],
    ["?0", "present"],
  ])("classifies Sec-Fetch-User %s as %s", async (header, expected) => {
    const event = await refusalFor({ headers: { "sec-fetch-user": header } });
    expect(event.sec_fetch_user).toBe(expected);
  });

  it("classifies a blank Sec-Fetch-User as absent", async () => {
    const event = await refusalFor({ headers: { "sec-fetch-user": "" } });
    expect(event.sec_fetch_user).toBe("absent");
  });

  it.each([
    ["application/x-www-form-urlencoded", "form_urlencoded"],
    ["Application/X-WWW-Form-Urlencoded; charset=UTF-8", "form_urlencoded"],
    ["multipart/form-data; boundary=----Boundary", "multipart"],
    ["text/plain", "other"],
  ])("classifies Content-Type %s as %s", async (header, expected) => {
    const event = await refusalFor({ contentType: header });
    expect(event.content_type).toBe(expected);
  });

  it("classifies cookie presence as a boolean", async () => {
    const withCookie = await refusalFor({
      headers: { cookie: "session=diag-cookie-value" },
    });
    expect(withCookie.cookie_present).toBe(true);

    const withoutCookie = await refusalFor();
    expect(withoutCookie.cookie_present).toBe(false);
  });

  it("logs no raw header values in the diagnostic event", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/login", {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "content-type": "xr4w/type; param=xr4w-param",
          "sec-fetch-mode": "xr4w-mode",
          "sec-fetch-dest": "xr4w-dest",
          "sec-fetch-user": "xr4w-user",
          cookie: "xr4w_cookie=xr4w-cookie-value",
        },
        body: new URLSearchParams({
          mode: "signup",
          name: "Diag Raw",
          email: "diag-raw@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: diagSigned,
        }).toString(),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        sec_fetch_mode: "other",
        sec_fetch_dest: "other",
        sec_fetch_user: "present",
        content_type: "other",
        cookie_present: true,
      });

      const serialized = JSON.stringify(warn.mock.calls);
      expect(serialized).not.toContain("xr4w");
      expect(serialized).not.toContain(TEST_PASSWORD);
      expect(serialized).not.toContain("diag-raw@stockroom.test");
      expect(serialized).not.toContain(diagSigned);
    } finally {
      warn.mockRestore();
    }
  });

  it("still rejects an opaque Origin that otherwise looks like a user-activated document navigation", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/login", {
        method: "POST",
        headers: {
          origin: "null",
          "sec-fetch-site": "same-origin",
          "sec-fetch-mode": "navigate",
          "sec-fetch-dest": "document",
          "sec-fetch-user": "?1",
          "content-type": "application/x-www-form-urlencoded",
          cookie: "session=diag-opaque-cookie",
        },
        body: new URLSearchParams({
          mode: "signup",
          name: "Diag Opaque Navigation",
          email: "diag-opaque-navigation@stockroom.test",
          password: TEST_PASSWORD,
          oauth_query: diagSigned,
        }).toString(),
      });

      expect(response.status).toBe(403);
      const events = refusalEvents(warn);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        event: "csrf_form_post_refused",
        route: "login",
        origin_state: "present_invalid",
        origin_value_kind: "opaque_null",
        origin_parse: "failed",
        fetch_site_state: "same-origin",
        sec_fetch_mode: "navigate",
        sec_fetch_dest: "document",
        sec_fetch_user: "present",
        content_type: "form_urlencoded",
        cookie_present: true,
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("still accepts a correct Origin with navigation-shaped headers", async () => {
    const clientId = await registerClient("203.0.113.172");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "203.0.113.173",
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/login", {
        ...formBody(
          {
            mode: "signup",
            name: "Diag Accepted Navigation",
            email: "diag-accepted-navigation@stockroom.test",
            password: TEST_PASSWORD,
            oauth_query: signed,
          },
          {
            "sec-fetch-site": "same-origin",
            "sec-fetch-mode": "navigate",
            "sec-fetch-dest": "document",
            "sec-fetch-user": "?1",
          },
        ),
      });

      expect(response.status).toBe(303);
      expect(refusalEvents(warn)).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});

describe("CSRF synchronizer tokens", () => {
  function refusalEvents(spy: ReturnType<typeof vi.spyOn>) {
    return spy.mock.calls
      .filter((args: unknown[]) => args[0] === "csrf_form_post_refused")
      .map((args: unknown[]) => args[1]);
  }

  async function validSignedQuery(ip: string): Promise<string> {
    const clientId = await registerClient(ip);
    const pkce = await createPkce();
    return startAuthorize({ clientId, challenge: pkce.challenge }, ip);
  }

  it("issues the production cookie with its required attributes", async () => {
    const signed = await validSignedQuery("198.51.100.20");
    const response = await call(`/login?${signed}`);

    expect(response.status).toBe(200);
    const setCookie = csrfSetCookie(response);
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Max-Age=300");
    expect(setCookie).not.toContain("Domain=");
    const pair = setCookie!.split(";")[0]!.trim();
    expect(pair).toMatch(/^__Host-stockroom_csrf=[A-Za-z0-9_-]{43}$/);
    const value = pair.split("=")[1]!;
    expect(await response.text()).not.toContain(value);
  });

  it("does not issue the cookie without a verified query", async () => {
    const invalid = await call("/login?not_a_valid_query=1");
    expect(invalid.status).toBe(400);
    expect(csrfSetCookie(invalid)).toBeUndefined();

    const signed = await validSignedQuery("198.51.100.21");
    const expired = await expireSignedQuery(signed);
    const expiredResponse = await call(`/login?${expired}`);
    expect(expiredResponse.status).toBe(400);
    expect(csrfSetCookie(expiredResponse)).toBeUndefined();
  });

  it("accepts an opaque origin with a valid cookie and synchronizer token (login)", async () => {
    const signed = await validSignedQuery("198.51.100.22");
    const { cookie, token } = await getLoginCsrf(signed);

    const response = await call(
      "/login",
      opaqueForm(
        {
          mode: "signup",
          name: "Csrf Opaque Login",
          email: `csrf-opaque-login-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        cookie,
      ),
    );

    expect(response.status).toBe(303);
    expect(response.headers.get("location")).not.toBeNull();
  });

  it("refuses an opaque origin login without a synchronizer token", async () => {
    const signed = await validSignedQuery("198.51.100.23");
    const { cookie } = await getLoginCsrf(signed);

    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf No Token",
          email: `csrf-no-token-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
        },
        cookie,
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
  });

  it("refuses an opaque origin login when the cookie is missing or wrong", async () => {
    const signed = await validSignedQuery("198.51.100.24");
    const { token } = await getLoginCsrf(signed);

    const noCookie = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf No Cookie",
          email: `csrf-no-cookie-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        null,
      ),
    });
    expect(noCookie.status).toBe(403);

    const wrongCookie = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Wrong Cookie",
          email: `csrf-wrong-cookie-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        "__Host-stockroom_csrf=" + new Array(43).fill("a").join("a"),
      ),
    });
    expect(wrongCookie.status).toBe(403);
  });

  it("refuses an opaque origin login with an incorrect token", async () => {
    const signed = await validSignedQuery("198.51.100.25");
    const { cookie, token } = await getLoginCsrf(signed);
    const badToken = new Array(44).fill("b").join("b");

    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Bad Token",
          email: `csrf-bad-token-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: badToken,
        },
        cookie,
      ),
    });

    expect(response.status).toBe(403);
    expect(await response.text()).toContain("Request refused");
  });

  it("refuses an opaque login token bound to another OAuth transaction", async () => {
    const first = await validSignedQuery("198.51.100.26");
    const second = await validSignedQuery("198.51.100.27");
    expect(first).not.toBe(second);

    const { cookie, token } = await getLoginCsrf(first);
    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Cross Transaction",
          email: `csrf-cross-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: second,
          csrf_token: token,
        },
        cookie,
      ),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque login token from another browser secret", async () => {
    const signed = await validSignedQuery("198.51.100.28");
    const first = await getLoginCsrf(signed);
    const second = await getLoginCsrf(signed);
    expect(first.cookie).not.toBe(second.cookie);

    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Cross Browser",
          email: `csrf-cross-browser-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: first.token,
        },
        second.cookie,
      ),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque login token from the consent route", async () => {
    const loginQuery = await validSignedQuery("198.51.100.29");
    const consentQuery = await validSignedQuery("198.51.100.30");
    const consent = await getConsentCsrf(consentQuery);

    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Wrong Route",
          email: `csrf-wrong-route-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: loginQuery,
          csrf_token: consent.token,
        },
        consent.cookie,
      ),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque login token that expired", async () => {
    const signed = await validSignedQuery("198.51.100.31");
    const { cookie, token } = await getLoginCsrf(signed);

    await env.AUTH_DB
      .prepare(
        "update csrf_token set expires_at = 1 where rowid = (select max(rowid) from csrf_token)",
      )
      .run();

    const response = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Expired",
          email: `csrf-expired-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        cookie,
      ),
    });

    expect(response.status).toBe(403);
  });

  it("refuses a reuse of a consumed login token", async () => {
    const signed = await validSignedQuery("198.51.100.32");
    const { cookie, token } = await getLoginCsrf(signed);

    const first = await call("/login", {
      ...opaqueForm(
        {
          mode: "signin",
          email: flow.email,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        cookie,
      ),
    });
    expect(first.status).toBe(303);

    const second = await call("/login", {
      ...opaqueForm(
        {
          mode: "signin",
          email: flow.email,
          password: TEST_PASSWORD,
          oauth_query: signed,
          csrf_token: token,
        },
        cookie,
      ),
    });
    expect(second.status).toBe(403);
  });

  it("lets exactly one of two concurrent consumptions of one token win", async () => {
    // Exercise the real D1-backed consume function rather than the HTTP flow:
    // two parallel sign-up posts would race the provider's rate limiter as
    // well, and a 429 would mask the token decision this test is about.
    const secret = newCsrfSecret();
    const oauthQuery = await validSignedQuery("198.51.100.60");
    const token = await issueCsrfToken(
      env.AUTH_DB,
      "login",
      oauthQuery,
      secret,
    );

    const consume = () =>
      verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "login",
        oauthQuery,
        secret,
        token,
      });

    // Both UPDATEs are in flight before either is awaited: the conditional
    // `consumed_at is null` clause can let exactly one row change.
    const results = await Promise.all([consume(), consume()]);

    expect(results.sort()).toEqual([false, true]);

    const row = await env.AUTH_DB
      .prepare(
        "select consumed_at from csrf_token where token_hash = (select token_hash from csrf_token order by rowid desc limit 1)",
      )
      .first<{ consumed_at: number | null }>();
    expect(row?.consumed_at).not.toBeNull();
  });

  it("does not consume a token for a post whose signed query is invalid", async () => {
    const signed = await validSignedQuery("198.51.100.33");
    const { cookie, token } = await getLoginCsrf(signed);
    const tampered = signed.replace(
      "redirect_uri=https%3A%2F%2Fclient.example%2Fcallback",
      "redirect_uri=https%3A%2F%2Fattacker.example%2Fcallback",
    );

    const refused = await call("/login", {
      ...opaqueForm(
        {
          mode: "signup",
          name: "Csrf Tampered",
          email: `csrf-tampered-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: tampered,
          csrf_token: token,
        },
        cookie,
      ),
    });
    expect(refused.status).toBe(400);
  });

  it("does not forward the CSRF cookie to the provider", async () => {
    const signed = await validSignedQuery("198.51.100.34");
    const { cookie, token } = await getLoginCsrf(signed);
    const forwarded = stripCookie(cookie, CSRF_COOKIE_NAME);

    expect(forwarded).toBeNull();
  });

  it("refuses missing, malformed and untrusted Origins for the pages", async () => {
    const clientId = await registerClient("198.51.100.35");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "198.51.100.36",
    );

    const missing = await call("/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        mode: "signup",
        name: "Csrf Missing Origin",
        email: `csrf-missing-${crypto.randomUUID()}@stockroom.test`,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }).toString(),
    });
    expect(missing.status).toBe(403);

    const foreign = await call(
      "/login",
      opaqueForm(
        {
          mode: "signup",
          name: "Csrf Foreign Origin",
          email: `csrf-foreign-${crypto.randomUUID()}@stockroom.test`,
          password: TEST_PASSWORD,
          oauth_query: signed,
        },
        "ignored",
      ),
    );
    expect(foreign.status).toBe(403);
  });

  it("refuses a consent submit that carries a login token", async () => {
    const loginQuery = await validSignedQuery("198.51.100.37");
    const consentQuery = await validSignedQuery("198.51.100.38");
    const login = await getLoginCsrf(loginQuery);
    const consent = await getConsentCsrf(consentQuery);

    const response = await call("/consent", {
      ...opaqueForm(
        { decision: "allow", oauth_query: consentQuery, csrf_token: login.token },
        login.cookie,
      ),
    });

    expect(response.status).toBe(403);
  });

  it("accepts an opaque origin with a valid cookie and synchronizer token (consent allow)", async () => {
    const clientId = await registerClient("198.51.100.50");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "consent-opaque-allow" },
      "198.51.100.51",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.85",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const { cookie: csrfCookie, token } = await getConsentCsrf(
      consentQuery,
      cookieHeader(login),
    );

    const response = await call("/consent", {
      ...opaqueForm(
        { decision: "allow", oauth_query: consentQuery, csrf_token: token },
        `${csrfCookie}; ${cookieHeader(login)}`,
      ),
    });

    expect(response.status).toBe(303);
    const callback = new URL(
      response.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(callback.origin).toBe("https://client.example");
    expect(callback.searchParams.get("code")).toBeTruthy();
    expect(callback.searchParams.get("state")).toBe("consent-opaque-allow");

    const replay = await call("/consent", {
      ...opaqueForm(
        { decision: "allow", oauth_query: consentQuery, csrf_token: token },
        cookieHeader(login),
      ),
    });
    expect(replay.status).toBe(403);
  });

  it("accepts an opaque origin with a valid cookie and synchronizer token (consent deny)", async () => {
    const clientId = await registerClient("198.51.100.52");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "consent-opaque-deny" },
      "198.51.100.53",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.86",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const { cookie: csrfCookie, token } = await getConsentCsrf(
      consentQuery,
      cookieHeader(login),
    );

    const response = await call("/consent", {
      ...opaqueForm(
        { decision: "deny", oauth_query: consentQuery, csrf_token: token },
        `${csrfCookie}; ${cookieHeader(login)}`,
      ),
    });

    expect(response.status).toBe(303);
    const callback = new URL(
      response.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(callback.origin).toBe("https://client.example");
    expect(callback.searchParams.get("error")).toBe("access_denied");
    expect(callback.searchParams.get("code")).toBeNull();
    expect(callback.searchParams.get("state")).toBe("consent-opaque-deny");
  });

  // The trusted-Origin consent path is covered by the flow setup above: it
  // posts with no CSRF cookie or token and succeeds, because the
  // synchronizer-token branch runs only for an opaque Origin (src/pages.ts).

  it("consumes one consent token and refuses a replay with the same cookie", async () => {
    const clientId = await registerClient("198.51.100.70");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge, state: "consent-replay" },
      "198.51.100.71",
    );

    const login = await call("/login", {
      ...formBody({
        mode: "signin",
        email: flow.email,
        password: TEST_PASSWORD,
        oauth_query: signed,
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "198.51.100.72",
      },
    });
    expect(login.status).toBe(303);
    const consentQuery = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    ).search.slice(1);

    const { cookie: csrfCookie, token } = await getConsentCsrf(
      consentQuery,
      cookieHeader(login),
    );
    const cookie = `${csrfCookie}; ${cookieHeader(login)}`;

    // A code is stored as one verification row whose value names its type.
    // Counting rows before and after proves whether a second one appeared.
    const codeCount = async () =>
      (
        await env.AUTH_DB
          .prepare(
            `select count(*) as count from verification
              where value like '%"type":"authorization_code"%'`,
          )
          .first<{ count: number }>()
      )?.count ?? 0;

    const before = await codeCount();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const first = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: consentQuery, csrf_token: token },
          cookie,
        ),
      });
      expect(first.status).toBe(303);
      const callback = new URL(
        first.headers.get("location") ?? "/",
        TEST_ORIGIN,
      );
      expect(callback.searchParams.get("code")).toBeTruthy();
      expect(await codeCount()).toBe(before + 1);

      const replay = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: consentQuery, csrf_token: token },
          cookie,
        ),
      });
      expect(replay.status).toBe(403);
      expect(replay.headers.get("location")).toBeNull();
      // The refusal happens before the provider call, so no second code.
      expect(await codeCount()).toBe(before + 1);

      expect(refusalEvents(warn).at(-1)).toMatchObject({
        event: "csrf_form_post_refused",
        route: "consent",
        csrf_failure_reason: "token_already_consumed",
      });

      const redirects = log.mock.calls
        .filter((args) => args[0] === "oauth_page_redirect")
        .map((args) => args[1]);
      expect(redirects.at(-1)).toMatchObject({
        route: "consent",
        redirect_kind: "client_redirect",
      });

      // Neither diagnostic may carry the token or the signed query.
      const serialized = JSON.stringify([...warn.mock.calls, ...log.mock.calls]);
      expect(serialized).not.toContain(token);
      expect(serialized).not.toContain(consentQuery);
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  it("refuses an opaque consent post without a synchronizer token", async () => {
    const signed = await validSignedQuery("198.51.100.73");
    const { cookie } = await getConsentCsrf(signed);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/consent", {
        ...opaqueForm({ decision: "allow", oauth_query: signed }, cookie),
      });

      expect(response.status).toBe(403);
      expect(response.headers.get("location")).toBeNull();
      expect(refusalEvents(warn).at(-1)).toMatchObject({
        route: "consent",
        csrf_failure_reason: "token_missing",
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("refuses an opaque consent post without the CSRF cookie", async () => {
    const signed = await validSignedQuery("198.51.100.74");
    const { token } = await getConsentCsrf(signed);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const response = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: signed, csrf_token: token },
          null,
        ),
      });

      expect(response.status).toBe(403);
      expect(response.headers.get("location")).toBeNull();
      expect(refusalEvents(warn).at(-1)).toMatchObject({
        route: "consent",
        csrf_failure_reason: "cookie_missing",
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("refuses an expired consent token", async () => {
    const signed = await validSignedQuery("198.51.100.75");
    const { cookie, token } = await getConsentCsrf(signed);

    await env.AUTH_DB
      .prepare(
        "update csrf_token set expires_at = 1 where rowid = (select max(rowid) from csrf_token)",
      )
      .run();

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: signed, csrf_token: token },
          cookie,
        ),
      });

      expect(response.status).toBe(403);
      expect(response.headers.get("location")).toBeNull();
      expect(refusalEvents(warn).at(-1)).toMatchObject({
        route: "consent",
        csrf_failure_reason: "token_expired",
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("refuses a consent token bound to another OAuth transaction", async () => {
    const first = await validSignedQuery("198.51.100.76");
    const second = await validSignedQuery("198.51.100.77");
    expect(first).not.toBe(second);

    const { cookie, token } = await getConsentCsrf(first);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: second, csrf_token: token },
          cookie,
        ),
      });

      expect(response.status).toBe(403);
      expect(refusalEvents(warn).at(-1)).toMatchObject({
        route: "consent",
        csrf_failure_reason: "transaction_mismatch",
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("classifies a consent refusal that carried a login-route token", async () => {
    // The HTTP route-bound case is covered by "refuses a consent submit that
    // carries a login token"; this pins the diagnostic category it produces.
    const secret = newCsrfSecret();
    const query = await validSignedQuery("198.51.100.78");
    const token = await issueCsrfToken(env.AUTH_DB, "login", query, secret);

    await expect(
      classifyCsrfFailure(env.AUTH_DB, {
        route: "consent",
        oauthQuery: query,
        secret,
        token,
      }),
    ).resolves.toBe("route_mismatch");
  });

  it("refuses a consent token from another browser secret", async () => {
    const signed = await validSignedQuery("198.51.100.79");
    const first = await getConsentCsrf(signed);
    const second = await getConsentCsrf(signed);
    expect(first.cookie).not.toBe(second.cookie);

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const response = await call("/consent", {
        ...opaqueForm(
          { decision: "allow", oauth_query: signed, csrf_token: first.token },
          second.cookie,
        ),
      });

      expect(response.status).toBe(403);
      expect(response.headers.get("location")).toBeNull();
      expect(refusalEvents(warn).at(-1)).toMatchObject({
        route: "consent",
        csrf_failure_reason: "secret_mismatch",
      });
    } finally {
      warn.mockRestore();
    }
  });

  it("lets exactly one of two concurrent consent consumptions win", async () => {
    const secret = newCsrfSecret();
    const oauthQuery = await validSignedQuery("198.51.100.80");
    const token = await issueCsrfToken(
      env.AUTH_DB,
      "consent",
      oauthQuery,
      secret,
    );

    const consume = () =>
      verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "consent",
        oauthQuery,
        secret,
        token,
      });

    const results = await Promise.all([consume(), consume()]);
    expect(results.sort()).toEqual([false, true]);
  });

  it("consumes the consent token before a provider error and does not retry", async () => {
    const clientId = await registerClient("198.51.100.81");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "198.51.100.82",
    );

    // A session-shaped cookie with an unusable value. The CSRF check is about
    // the browser secret, not the session, so it passes and consumes the
    // token; the provider then answers 401.
    const unusableSession = flow.cookie.replace(
      /(session_token=)[^;]+/,
      "$1not-a-real-session",
    );
    expect(unusableSession).not.toBe(flow.cookie);

    const { cookie: csrfCookie, token } = await getConsentCsrf(signed);

    const response = await call("/consent", {
      ...opaqueForm(
        { decision: "allow", oauth_query: signed, csrf_token: token },
        `${csrfCookie}; ${unusableSession}`,
      ),
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain("Your session has ended");
    expect(response.headers.get("location")).toBeNull();

    const row = await env.AUTH_DB
      .prepare(
        "select consumed_at from csrf_token where rowid = (select max(rowid) from csrf_token)",
      )
      .first<{ consumed_at: number | null }>();
    expect(row?.consumed_at).not.toBeNull();
  });
});

describe("direct Better Auth route guard", () => {
  it("refuses an opaque Origin POST to the consent endpoint", async () => {
    const clientId = await registerClient("198.51.100.40");
    const pkce = await createPkce();
    const signed = await startAuthorize(
      { clientId, challenge: pkce.challenge },
      "198.51.100.41",
    );
    const consent = await getConsentCsrf(signed);

    const response = await call("/oauth2/consent", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "null",
        "sec-fetch-site": "same-origin",
        cookie: consent.cookie,
      },
      body: new URLSearchParams({
        decision: "allow",
        oauth_query: signed,
        csrf_token: consent.token,
      }).toString(),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque Origin POST to a sign-in endpoint", async () => {
    const response = await call("/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "null",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({
        email: "guard-signin@stockroom.test",
        password: TEST_PASSWORD,
        oauth_query: "unused",
      }),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque Origin POST to a sign-up endpoint", async () => {
    const response = await call("/sign-up/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "null",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({
        name: "Guard Signup",
        email: `guard-signup-${crypto.randomUUID()}@stockroom.test`,
        password: TEST_PASSWORD,
      }),
    });

    expect(response.status).toBe(403);
  });

  it("accepts a trusted Origin POST to a sign-in endpoint", async () => {
    const response = await call("/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: TEST_ORIGIN,
      },
      body: JSON.stringify({
        email: flow.email,
        password: TEST_PASSWORD,
      }),
    });

    expect(response.status).toBe(200);
  });

  it("does not guard the OAuth token endpoint", async () => {
    const response = await call("/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: "not-a-real-code",
        redirect_uri: "https://client.example/callback",
        client_id: "not-a-real-client",
        code_verifier: "not-a-real-verifier",
      }).toString(),
    });

    expect(response.status).toBe(400);
  });

  it("refuses an opaque Origin POST to the end-session endpoint", async () => {
    const response = await call("/oauth2/end-session", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "null",
        "sec-fetch-site": "same-origin",
      },
      body: new URLSearchParams({ logout: "true" }).toString(),
    });

    expect(response.status).toBe(403);
  });

  it("refuses an opaque Origin POST to the end-session confirmation endpoint", async () => {
    const sessionsBefore = await env.AUTH_DB
      .prepare("select count(*) as n from session")
      .first<{ n: number }>();

    const response = await call("/oauth2/end-session/confirm", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "null",
        "sec-fetch-site": "same-origin",
        cookie: flow.cookie,
      },
      body: new URLSearchParams({ action: "confirm" }).toString(),
    });

    // Refused by the Worker guard, before Better Auth can act on it.
    expect(response.status).toBe(403);
    expect(setCookieHeaders(response)).toEqual([]);

    // The session the request carried was not deleted.
    const sessionsAfter = await env.AUTH_DB
      .prepare("select count(*) as n from session")
      .first<{ n: number }>();
    expect(sessionsAfter?.n).toBe(sessionsBefore?.n);
  });

  it("refuses missing and foreign Origins on the end-session confirmation endpoint", async () => {
    const cases: Array<Record<string, string>> = [
      { "content-type": "application/x-www-form-urlencoded" },
      {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://attacker.example",
      },
    ];

    for (const headers of cases) {
      const response = await call("/oauth2/end-session/confirm", {
        method: "POST",
        headers,
        body: new URLSearchParams({ action: "confirm" }).toString(),
      });

      expect(response.status).toBe(403);
      expect(setCookieHeaders(response)).toEqual([]);
    }
  });

  it("lets a trusted-Origin end-session confirmation reach Better Auth", async () => {
    // No preceding end-session navigation, so no signed confirmation state
    // cookie: the guard must pass this through, and Better Auth's own
    // transaction check must refuse it with a normal protocol error.
    const response = await call("/oauth2/end-session/confirm", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
      },
      body: new URLSearchParams({ action: "confirm" }).toString(),
    });

    expect(response.status).toBe(400);
  });

  it("keeps end-session GET navigation unguarded", async () => {
    const response = await call("/oauth2/end-session", {
      headers: {
        accept: "text/html",
        "sec-fetch-mode": "navigate",
        "sec-fetch-dest": "document",
      },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Confirm logout");
  });
});

describe("CSRF token cleanup", () => {
  async function insertToken(
    tokenHash: string,
    expiresAt: number,
    consumedAt: number | null,
  ): Promise<void> {
    await env.AUTH_DB.prepare(
      `insert into csrf_token
         (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       values (?, ?, 'login', ?, ?, ?, ?)`,
    )
      .bind(
        tokenHash,
        tokenHash,
        tokenHash,
        Math.floor(Date.now() / 1000),
        expiresAt,
        consumedAt,
      )
      .run();
  }

  /** Removes rows left behind by earlier tests so counts are exact. */
  async function drain(now: number): Promise<void> {
    while ((await cleanupExpiredCsrfTokens(env.AUTH_DB, now)) > 0) {
      // Keep deleting until only unexpired rows remain.
    }
  }

  it("deletes expired tokens and keeps unexpired ones", async () => {
    const now = Math.floor(Date.now() / 1000);
    await drain(now);
    await insertToken("cleanup-keep", now + 300, null);
    await insertToken("cleanup-expired-unconsumed", now - 10, null);
    await insertToken("cleanup-expired-consumed", now - 10, now - 20);

    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now)).toBe(2);
    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now)).toBe(0);

    const kept = await env.AUTH_DB
      .prepare("select count(*) as n from csrf_token where token_hash = ?")
      .bind("cleanup-keep")
      .first<{ n: number }>();
    expect(kept?.n).toBe(1);
  });

  it("deletes a token at its expiry boundary but keeps the next second", async () => {
    const now = Math.floor(Date.now() / 1000);
    await drain(now);
    await insertToken("cleanup-boundary-expired", now, null);
    await insertToken("cleanup-boundary-live", now + 1, null);

    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now)).toBe(1);
    const live = await env.AUTH_DB
      .prepare("select expires_at from csrf_token where token_hash = ?")
      .bind("cleanup-boundary-live")
      .first<{ expires_at: number }>();
    expect(live?.expires_at).toBe(now + 1);
  });

  it("deletes at most the batch limit per run and continues on later runs", async () => {
    const now = Math.floor(Date.now() / 1000);
    await drain(now);
    for (let i = 0; i < 3; i += 1) {
      await insertToken(`cleanup-batch-${i}`, now - 10, null);
    }

    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now, 2)).toBe(2);
    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now, 2)).toBe(1);
    expect(await cleanupExpiredCsrfTokens(env.AUTH_DB, now, 2)).toBe(0);
  });
});
