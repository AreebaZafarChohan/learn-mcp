import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, beforeAll } from "vitest";
import type { JWTPayload } from "jose";
import { ORG_ID_CLAIM, type Auth } from "../src/auth";
import { CSRF_COOKIE_NAME, CSRF_TOKEN_FIELD } from "../src/csrf";
import worker from "../src/index";
import { fetchMcp } from "../src/mcp";
import { TEST_ORIGIN, TEST_PASSWORD, TEST_RESOURCE, createTestAuth, workerEnv } from "./support/harness";

const testEnv = workerEnv();

async function call(path: string, init?: RequestInit): Promise<Response> {
  const request = new Request(`${TEST_ORIGIN}${path}`, init);
  const ctx = createExecutionContext();
  const response = await worker.fetch(request as Request<unknown, IncomingRequestCfProperties>, testEnv, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}
function setCookieHeaders(response: Response): string[] {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  return headers.getSetCookie?.() ?? [];
}
function cookiePair(setCookie: string): string { return setCookie.split(";")[0]?.trim() ?? ""; }
function cookieHeader(response: Response): string {
  return setCookieHeaders(response).map(cookiePair).filter(Boolean).join("; ");
}
function csrfSetCookie(response: Response): string | undefined {
  return setCookieHeaders(response).find((c) => c.startsWith(`${CSRF_COOKIE_NAME}=`));
}
function hiddenCsrfToken(html: string): string {
  const m = html.match(new RegExp(`name="${CSRF_TOKEN_FIELD}" value="([^"]+)"`));
  expect(m).not.toBeNull();
  return m![1];
}
function formBody(fields: Record<string, string>) {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN },
    body: new URLSearchParams(fields).toString(),
  };
}
async function getCsrf(route: "login" | "consent" | "select-company", signed: string, cookie?: string) {
  const res = await call(`/${route}?${signed}`, cookie ? { headers: { cookie } } : undefined);
  expect(res.status).toBe(200);
  const html = await res.text();
  const sc = csrfSetCookie(res);
  expect(sc).toBeDefined();
  return { cookie: cookiePair(sc!), token: hiddenCsrfToken(html), html };
}
async function followJsonRedirect(response: Response) {
  if (response.status === 302 || response.status === 303) {
    return new URL(response.headers.get("location") ?? "/", TEST_ORIGIN);
  }
  expect(response.status).toBe(200);
  const body = (await response.json()) as { url?: string; redirect?: boolean };
  expect(body.redirect).toBe(true);
  return new URL(body.url as string, TEST_ORIGIN);
}
function b64url(bytes: Uint8Array): string {
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function createPkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}
async function decodeJwtPayload(token: string): Promise<JWTPayload> {
  const part = token.split(".")[1];
  const bytes = Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as JWTPayload;
}
function rowId() { return crypto.randomUUID().replace(/-/g, "").slice(0, 32); }

let ipCounter = 10;
function nextIp() {
  ipCounter = (ipCounter % 200) + 10;
  return `203.0.113.${ipCounter}`;
}

async function registerClient() {
  const res = await call("/oauth2/register", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": nextIp() },
    body: JSON.stringify({
      client_name: "Test MCP",
      redirect_uris: ["https://client.example/callback"],
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
}
async function startAuthorize(clientId: string, challenge: string) {
  const url = new URL(`${TEST_ORIGIN}/oauth2/authorize`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", "https://client.example/callback");
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("state", "state-" + Math.random());
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", TEST_RESOURCE);
  const res = await call(url.pathname + url.search, { headers: { "cf-connecting-ip": nextIp() } });
  expect(res.status).toBe(302);
  return new URL(res.headers.get("location") ?? "/", TEST_ORIGIN);
}
let sharedClientId = "";
async function getClientId() {
  if (!sharedClientId) sharedClientId = await registerClient();
  return sharedClientId;
}

async function signUp(email: string, name: string) {
  const clientId = await getClientId();
  const pkce = await createPkce();
  const authz = await startAuthorize(clientId, pkce.challenge);
  expect(authz.pathname).toBe("/login");
  const loginQuery = authz.search.slice(1);
  const csrf = await getCsrf("login", loginQuery);
  const login = await call("/login", {
    ...formBody({ mode: "signup", name, email, password: TEST_PASSWORD, oauth_query: loginQuery, [CSRF_TOKEN_FIELD]: csrf.token }),
    headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": nextIp(), cookie: csrf.cookie },
  });
  expect(login.status).toBe(303);
  return { location: new URL(login.headers.get("location") ?? "/", TEST_ORIGIN), sessionCookie: cookieHeader(login) };
}
async function signIn(email: string) {
  const clientId = await getClientId();
  const pkce = await createPkce();
  const authz = await startAuthorize(clientId, pkce.challenge);
  expect(authz.pathname).toBe("/login");
  const loginQuery = authz.search.slice(1);
  const csrf = await getCsrf("login", loginQuery);
  const login = await call("/login", {
    ...formBody({ mode: "signin", email, password: TEST_PASSWORD, oauth_query: loginQuery, [CSRF_TOKEN_FIELD]: csrf.token }),
    headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": nextIp(), cookie: csrf.cookie },
  });
  expect(login.status).toBe(303);
  return { location: new URL(login.headers.get("location") ?? "/", TEST_ORIGIN), sessionCookie: cookieHeader(login), clientId, pkce };
}
async function exchangeCode(consentLocation: URL, sessionCookie: string, clientId: string, pkce: { verifier: string; challenge: string }) {
  expect(consentLocation.pathname).toBe("/consent");
  const consentQuery = consentLocation.search.slice(1);
  const csrf = await getCsrf("consent", consentQuery, sessionCookie);
  const consent = await call("/consent", {
    ...formBody({ decision: "allow", oauth_query: consentQuery, [CSRF_TOKEN_FIELD]: csrf.token }),
    headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": nextIp(), cookie: sessionCookie },
  });
  if (consent.status !== 200 && consent.status !== 302 && consent.status !== 303) {
    const t = await consent.text();
    const msg = t.match(/<p class="muted">([^<]+)<\/p>/)?.[1] ?? t.slice(0, 300);
    throw new Error(`consent POST failed: ${consent.status} msg=${msg}`);
  }
  const target = await followJsonRedirect(consent);
  expect(target.origin).toBe("https://client.example");
  const code = target.searchParams.get("code");
  expect(code).toBeTruthy();
  const tokenRes = await call("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "203.0.113.123" },
    body: new URLSearchParams({
      grant_type: "authorization_code", code: code as string, redirect_uri: "https://client.example/callback",
      client_id: clientId, code_verifier: pkce.verifier, resource: TEST_RESOURCE,
    }).toString(),
  });
  expect(tokenRes.status).toBe(200);
  const tokenBody = (await tokenRes.json()) as { access_token: string };
  return { token: tokenBody.access_token, claims: await decodeJwtPayload(tokenBody.access_token) };
}
async function exchangeCodeFromCallback(target: URL, clientId: string, pkce: { verifier: string; challenge: string }) {
  expect(target.origin).toBe("https://client.example");
  const code = target.searchParams.get("code");
  expect(code).toBeTruthy();
  const tokenRes = await call("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": nextIp() },
    body: new URLSearchParams({
      grant_type: "authorization_code", code: code as string, redirect_uri: "https://client.example/callback",
      client_id: clientId, code_verifier: pkce.verifier, resource: TEST_RESOURCE,
    }).toString(),
  });
  expect(tokenRes.status).toBe(200);
  const tokenBody = (await tokenRes.json()) as { access_token: string };
  return { token: tokenBody.access_token, claims: await decodeJwtPayload(tokenBody.access_token) };
}

async function selectCompanyAndFinish(selectLocation: URL, sessionCookie: string, organizationId: string, clientId: string, pkce: { verifier: string; challenge: string }) {
  expect(selectLocation.pathname).toBe("/select-company");
  const query = selectLocation.search.slice(1);
  const csrf = await getCsrf("select-company", query, sessionCookie);
  const res = await call("/select-company", {
    ...formBody({ oauth_query: query, organization_id: organizationId, [CSRF_TOKEN_FIELD]: csrf.token }),
    headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": nextIp(), cookie: sessionCookie },
  });
  if (res.status !== 200 && res.status !== 302 && res.status !== 303) {
    const text = await res.text();
    throw new Error(`select-company POST failed: ${res.status} ${text.slice(0, 500)}`);
  }
  const target = await followJsonRedirect(res);
  if (target.pathname === "/consent") {
    return exchangeCode(target, sessionCookie, clientId, pkce);
  }
  if (target.origin === "https://client.example" && target.searchParams.get("code")) {
    return exchangeCodeFromCallback(target, clientId, pkce);
  }
  throw new Error(`unexpected redirect: ${target.pathname}${target.search}`);
}

async function insertOrg(name: string, slug: string) {
  const db = testEnv.AUTH_DB;
  const id = rowId(); const now = new Date().toISOString();
  await db.prepare("INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)").bind(id, name, slug, now).run();
  return id;
}
async function insertMember(orgId: string, userId: string, role: string) {
  const db = testEnv.AUTH_DB;
  const id = rowId(); const now = new Date().toISOString();
  await db.prepare("INSERT INTO member (id, organizationId, userId, role, createdAt) VALUES (?, ?, ?, ?, ?)").bind(id, orgId, userId, role, now).run();
}
async function getUserIdByEmail(email: string) {
  const row = await testEnv.AUTH_DB.prepare("SELECT id FROM user WHERE email = ?").bind(email).first<{ id: string }>();
  expect(row).not.toBeNull();
  return row!.id;
}
async function getOrgIdBySlug(slug: string) {
  const row = await testEnv.AUTH_DB.prepare("SELECT id FROM organization WHERE slug = ?").bind(slug).first<{ id: string }>();
  expect(row).not.toBeNull();
  return row!.id;
}

let sara: { email: string; userId: string; orgId: string };
let zafar: { email: string; userId: string; personalOrgId: string; password: string };

describe("OAuth company selection", () => {
  beforeAll(async () => {
    await createTestAuth();
    // Create Sara (single company owner) via real signup
    const saraEmail = "sara715@example.com";
    const saraSignup = await signUp(saraEmail, "Sara Chohan");
    expect(saraSignup.location.pathname).toBe("/consent"); // single membership
    sara = { email: saraEmail, userId: await getUserIdByEmail(saraEmail), orgId: await getOrgIdBySlug(`personal-${await getUserIdByEmail(saraEmail)}`) };

    // Create Zafar (personal company owner) via real signup
    const zafarEmail = "zafar_ahmed777@example.com";
    const zafarSignup = await signUp(zafarEmail, "zafar_ahmed");
    expect(zafarSignup.location.pathname).toBe("/consent"); // single membership initially
    const zafarUserId = await getUserIdByEmail(zafarEmail);
    const zafarPersonalOrgId = await getOrgIdBySlug(`personal-${zafarUserId}`);
    zafar = { email: zafarEmail, userId: zafarUserId, personalOrgId: zafarPersonalOrgId, password: TEST_PASSWORD };

    // Add Zafar as member of Sara's company
    await insertMember(sara.orgId, zafar.userId, "member");
  });

  it("single-membership user goes straight to consent (no selector)", async () => {
    const { location } = await signIn(sara.email);
    expect(location.pathname).toBe("/consent");
  });

  it("multi-membership user is shown the company selector", async () => {
    const { location, sessionCookie } = await signIn(zafar.email);
    expect(location.pathname).toBe("/select-company");
    const page = await call(`/select-company${location.search}`, { headers: { cookie: sessionCookie } });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Choose a company");
    expect(html).toContain("Sara Chohan&#39;s company");
    expect(html).toContain("zafar_ahmed&#39;s company");
    expect(html).toContain("Owner");
    expect(html).toContain("Member");
  });

  it("Zafar selects personal company -> token bound to personal org", async () => {
    const { location, sessionCookie, clientId, pkce } = await signIn(zafar.email);
    expect(location.pathname).toBe("/select-company");
    const { claims } = await selectCompanyAndFinish(location, sessionCookie, zafar.personalOrgId, clientId, pkce);
    expect(claims[ORG_ID_CLAIM]).toBe(zafar.personalOrgId);
    expect(claims.sub).toBe(zafar.userId);
  });

  it("Zafar selects Sara's company -> token bound to Sara org, identity remains Zafar", async () => {
    const { location, sessionCookie, clientId, pkce } = await signIn(zafar.email);
    expect(location.pathname).toBe("/select-company");
    const { claims } = await selectCompanyAndFinish(location, sessionCookie, sara.orgId, clientId, pkce);
    expect(claims[ORG_ID_CLAIM]).toBe(sara.orgId);
    expect(claims.sub).toBe(zafar.userId);
  });

  it("rejects selecting a company the user is not a member of", async () => {
    const outsiderOrg = await insertOrg("Outsider Co", `outsider-${rowId()}`);
    const { location, sessionCookie } = await signIn(zafar.email);
    const query = location.search.slice(1);
    const csrf = await getCsrf("select-company", query, sessionCookie);
    const res = await call("/select-company", {
      ...formBody({ oauth_query: query, organization_id: outsiderOrg, [CSRF_TOKEN_FIELD]: csrf.token }),
      headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": "203.0.113.125", cookie: sessionCookie },
    });
    // Should re-render with error (400) or refuse
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("Choose one of the companies shown on this page");
  });

  it("rejects tampered/invalid oauth query on select-company POST", async () => {
    const { location, sessionCookie } = await signIn(zafar.email);
    const csrf = await getCsrf("select-company", location.search.slice(1), sessionCookie);
    const res = await call("/select-company", {
      ...formBody({ oauth_query: "tampered=1&sig=bad", organization_id: sara.orgId, [CSRF_TOKEN_FIELD]: csrf.token }),
      headers: { "content-type": "application/x-www-form-urlencoded", origin: TEST_ORIGIN, "cf-connecting-ip": "203.0.113.126", cookie: sessionCookie },
    });
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain("This company selection link is not valid");
  });

  it("rejects expired/invalid oauth state on GET", async () => {
    const res = await call("/select-company?bad=1&sig=nope", { headers: { cookie: "better-auth.session_token=nope" } });
    expect(res.status).toBe(400);
  });

  it("Zafar remains member in Sara's company and Sara remains owner (roles unchanged)", async () => {
    const zafarMember = await testEnv.AUTH_DB
      .prepare("SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1")
      .bind(sara.orgId, zafar.userId)
      .first<{ role: string }>();
    expect(zafarMember?.role).toBe("member");

    const saraOwner = await testEnv.AUTH_DB
      .prepare("SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1")
      .bind(sara.orgId, sara.userId)
      .first<{ role: string }>();
    expect(saraOwner?.role).toBe("owner");
  });

  it("selecting Sara's company yields a token scoped to Sara org (not Zafar's personal org) for Zafar identity", async () => {
    const { location, sessionCookie, clientId, pkce } = await signIn(zafar.email);
    const { claims } = await selectCompanyAndFinish(location, sessionCookie, sara.orgId, clientId, pkce);
    expect(claims[ORG_ID_CLAIM]).toBe(sara.orgId);
    expect(claims[ORG_ID_CLAIM]).not.toBe(zafar.personalOrgId);
    expect(claims.sub).toBe(zafar.userId);
  });
});


describe("OAuth company selection - revocation/expiry", () => {
  beforeAll(async () => {
    await createTestAuth();
  });

  it("revoked membership is not offered / cannot be selected", async () => {
    const email = "revoked@example.com";
    const signup = await signUp(email, "Revoked User");
    expect(signup.location.pathname).toBe("/consent");
    const userId = await getUserIdByEmail(email);
    const otherOrg = await insertOrg("Other Co Rev", `other-rev-${rowId()}`);
    await insertMember(otherOrg, userId, "member");

    const { location, sessionCookie } = await signIn(email);
    expect(location.pathname).toBe("/select-company");

    // Revoke the other org membership before loading/submitting selection.
    await testEnv.AUTH_DB.prepare("DELETE FROM member WHERE organizationId = ? AND userId = ?")
      .bind(otherOrg, userId).run();

    // GET now sees only 1 membership and auto-continues (no selector offering revoked org).
    const page = await call(`/select-company${location.search}`, { headers: { cookie: sessionCookie } });
    expect(page.status).toBe(303);
  });

  it("rejects a selection row that has expired (helper-level)", async () => {
    const { readCompanySelection, isSelectionExpired, saveCompanySelection } = await import("../src/oauth-company-selection");
    const db = testEnv.AUTH_DB;
    await saveCompanySelection(db, {
      sessionId: "sess-expired",
      userId: "user-expired",
      organizationId: "org-expired",
      oauthQueryHash: "hash",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    const row = await readCompanySelection(db, "sess-expired");
    expect(row).not.toBeNull();
    expect(isSelectionExpired(row!)).toBe(true);
  });

  it("selection is bound to session id (no cross-session read)", async () => {
    const { readCompanySelection, saveCompanySelection } = await import("../src/oauth-company-selection");
    const db = testEnv.AUTH_DB;
    await saveCompanySelection(db, {
      sessionId: "sess-a",
      userId: "user-a",
      organizationId: "org-a",
      oauthQueryHash: "hash-a",
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    });
    const own = await readCompanySelection(db, "sess-a");
    const other = await readCompanySelection(db, "sess-b");
    expect(own?.userId).toBe("user-a");
    expect(other).toBeNull();
  });
});
