import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG_ID_CLAIM } from "../src/auth";
import { CSRF_COOKIE_NAME, CSRF_TOKEN_FIELD } from "../src/csrf";
import worker from "../src/index";
import {
  TEST_ORIGIN,
  TEST_PASSWORD,
  TEST_RESOURCE,
  createTestAuth,
  createPkce,
  workerEnv,
} from "./support/harness";

const testEnv = workerEnv();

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

function setCookies(response: Response): string[] {
  return (
    (response.headers as Headers & { getSetCookie?: () => string[] })
      .getSetCookie?.() ?? []
  );
}

function cookiePair(setCookie: string): string {
  return setCookie.split(";")[0]?.trim() ?? "";
}

function cookieHeader(response: Response): string {
  return setCookies(response).map(cookiePair).filter(Boolean).join("; ");
}

function mergeCookieHeaders(...headers: Array<string | null | undefined>): string {
  const cookies = new Map<string, string>();
  for (const header of headers) {
    if (!header) continue;
    for (const part of header.split(";")) {
      const trimmed = part.trim();
      if (trimmed === "") continue;
      const equals = trimmed.indexOf("=");
      if (equals <= 0) continue;
      cookies.set(trimmed.slice(0, equals), trimmed.slice(equals + 1));
    }
  }
  return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
}

function csrfCookie(response: Response): string {
  const value = setCookies(response).find((cookie) =>
    cookie.startsWith(`${CSRF_COOKIE_NAME}=`),
  );
  expect(value).toBeDefined();
  return cookiePair(value as string);
}

function hiddenCsrfToken(html: string): string {
  const match = html.match(
    new RegExp(`name="${CSRF_TOKEN_FIELD}" value="([^"]+)"`),
  );
  expect(match).not.toBeNull();
  return match?.[1] as string;
}

function opaqueForm(fields: Record<string, string>, cookie: string): RequestInit {
  return {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: "null",
      "sec-fetch-site": "same-origin",
      "sec-fetch-mode": "navigate",
      "sec-fetch-dest": "document",
      "sec-fetch-user": "?1",
      "cf-connecting-ip": `198.51.100.${Math.floor(Math.random() * 200) + 1}`,
      cookie,
    },
    body: new URLSearchParams(fields).toString(),
  };
}

async function registerClient(ip: string): Promise<string> {
  const response = await call("/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": ip },
    body: JSON.stringify({
      client_name: "Fresh signup regression",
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

async function mcpJsonRpc(response: Response): Promise<{
  result?: Record<string, unknown>;
  error?: unknown;
}> {
  const text = await response.text();
  if ((response.headers.get("content-type") ?? "").includes("application/json")) {
    return JSON.parse(text);
  }
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trim())
    .at(-1);
  if (data === undefined) throw new Error("MCP response contained no data event.");
  return JSON.parse(data);
}

beforeAll(async () => {
  await createTestAuth();
}, 120_000);

describe("a brand-new Stockroom account from an opaque-origin client", () => {
  it("keeps session and CSRF cookies through consent, mints a verified tenant token, and runs a protected tool", async () => {
    const clientId = await registerClient("203.0.113.220");
    const pkce = await createPkce();
    const authorizeQuery = new URLSearchParams({
      client_id: clientId,
      redirect_uri: "https://client.example/callback",
      response_type: "code",
      scope: "openid profile email",
      state: `fresh-${crypto.randomUUID()}`,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      resource: TEST_RESOURCE,
    }).toString();

    const authorize = await call(`/oauth2/authorize?${authorizeQuery}`, {
      headers: { "cf-connecting-ip": "203.0.113.221" },
    });
    expect(authorize.status).toBe(302);
    const loginLocation = new URL(
      authorize.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(loginLocation.pathname).toBe("/login");
    const loginQuery = loginLocation.search.slice(1);

    const loginRendered = await call(`/login?${loginQuery}`);
    expect(loginRendered.status).toBe(200);
    const loginHtml = await loginRendered.text();
    const loginToken = hiddenCsrfToken(loginHtml);
    let cookies = mergeCookieHeaders(csrfCookie(loginRendered));

    const email = `fresh-opaque-${crypto.randomUUID()}@stockroom.test`;
    const login = await call(
      "/login",
      opaqueForm(
        {
          mode: "signup",
          name: "Fresh Opaque",
          email,
          password: TEST_PASSWORD,
          oauth_query: loginQuery,
          [CSRF_TOKEN_FIELD]: loginToken,
        },
        cookies,
      ),
    );
    expect(login.status).toBe(303);

    const loginSetCookies = setCookies(login);
    const sessionCookie = loginSetCookies.find((cookie) =>
      cookiePair(cookie).includes("session_token="),
    );
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    expect(sessionCookie).toContain("Secure");
    expect(sessionCookie).toContain("SameSite=Lax");
    expect(sessionCookie).toContain("Path=/");
    expect(sessionCookie).not.toContain("Domain=");
    cookies = mergeCookieHeaders(cookies, cookieHeader(login));
    expect(cookies).toContain("session_token");
    expect(cookies).toContain(`${CSRF_COOKIE_NAME}=`);

    const consentLocation = new URL(
      login.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(consentLocation.origin).toBe(TEST_ORIGIN);
    expect(consentLocation.pathname).toBe("/consent");
    const consentQuery = consentLocation.search.slice(1);

    const consentRendered = await call(`/consent?${consentQuery}`, {
      headers: { cookie: cookies },
    });
    expect(consentRendered.status).toBe(200);
    const consentHtml = await consentRendered.text();
    expect(consentHtml).toContain("Authorize access");
    const consentToken = hiddenCsrfToken(consentHtml);
    cookies = mergeCookieHeaders(cookies, csrfCookie(consentRendered));

    const user = await env.AUTH_DB.prepare(
      "SELECT id FROM user WHERE email = ? LIMIT 1",
    )
      .bind(email)
      .first<{ id: string }>();
    expect(user?.id).toBeTruthy();

    const personalOrganization = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${user?.id}`)
      .first<{ id: string }>();
    expect(personalOrganization?.id).toBeTruthy();

    // The protected tool call below resolves this company's routing record;
    // give the new personal company a shared row, as an operator would.
    const companyId = personalOrganization?.id;
    if (companyId === undefined) {
      throw new Error("The new user has no personal company.");
    }
    await env.AUTH_DB.prepare(
      "INSERT OR IGNORE INTO tenants (org_id, tier, database_binding) VALUES (?, 'shared', 'SHARED_DB')",
    )
      .bind(companyId)
      .run();

    const membership = await env.AUTH_DB.prepare(
      "SELECT organizationId, role FROM member WHERE userId = ? AND organizationId = ? LIMIT 1",
    )
      .bind(user?.id, personalOrganization?.id)
      .first<{ organizationId: string; role: string }>();
    expect(membership).toEqual({
      organizationId: personalOrganization?.id,
      role: "owner",
    });

    const session = await env.AUTH_DB.prepare(
      "SELECT id FROM session WHERE userId = ? ORDER BY createdAt DESC LIMIT 1",
    )
      .bind(user?.id)
      .first<{ id: string }>();
    expect(session?.id).toBeTruthy();

    const consent = await call(
      "/consent",
      opaqueForm(
        {
          decision: "allow",
          oauth_query: consentQuery,
          [CSRF_TOKEN_FIELD]: consentToken,
        },
        cookies,
      ),
    );
    expect(consent.status).toBe(303);

    const callback = new URL(consent.headers.get("location") ?? "");
    expect(callback.origin).toBe("https://client.example");
    expect(callback.pathname).toBe("/callback");
    expect(callback.searchParams.get("code")).toBeTruthy();
    expect(callback.searchParams.get("error")).toBeNull();

    const tokenResponse = await call("/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: callback.searchParams.get("code") ?? "",
        redirect_uri: "https://client.example/callback",
        client_id: clientId,
        code_verifier: pkce.verifier,
      }).toString(),
    });
    expect(tokenResponse.status).toBe(200);
    const tokenBody = (await tokenResponse.json()) as {
      access_token?: string;
      refresh_token?: string;
      scope?: string;
    };
    expect(tokenBody.access_token).toBeTruthy();
    expect(tokenBody.refresh_token).toBeUndefined();
    expect(tokenBody.scope?.split(/\s+/).sort()).toEqual([
      "email",
      "openid",
      "profile",
    ]);

    const claims = JSON.parse(
      atob(
        (tokenBody.access_token ?? "").split(".")[1]?.replace(/-/g, "+").replace(/_/g, "/") ?? "",
      ),
    ) as Record<string, unknown>;
    expect(claims.sub).toBe(user?.id);
    expect(claims[ORG_ID_CLAIM]).toBe(personalOrganization?.id);
    expect(claims.azp).toBe(clientId);
    expect(claims.iss).toBe(TEST_ORIGIN);
    expect(typeof claims.exp).toBe("number");
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    expect(audience).toContain(TEST_RESOURCE);

    const headers = {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${tokenBody.access_token ?? ""}`,
    };
    const initialized = await call("/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "fresh-opaque-init",
        method: "initialize",
        params: {
          protocolVersion: "2026-07-28",
          capabilities: {},
          clientInfo: { name: "fresh-opaque-regression", version: "1.0.0" },
        },
      }),
    });
    expect(initialized.status).toBe(200);
    expect((await mcpJsonRpc(initialized)).error).toBeUndefined();

    const called = await call("/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "fresh-opaque-tool",
        method: "tools/call",
        params: { name: "list_company_members", arguments: {} },
      }),
    });
    expect(called.status).toBe(200);
    const calledBody = await mcpJsonRpc(called);
    expect(calledBody.error).toBeUndefined();
    expect(calledBody.result?.isError).not.toBe(true);
    expect(calledBody.result?.structuredContent).toMatchObject({
      total: 1,
      limit: 20,
      offset: 0,
    });
  }, 120_000);
});
