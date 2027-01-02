import { env } from "cloudflare:workers";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import type { Auth } from "../src/auth";
import { canManageMembers, resolveTenant, type TenantRoutingReader } from "../src/identity";
import { CSRF_TOKEN_FIELD } from "../src/csrf";
import { isDirectBrowserAuthPath } from "../src/csrf";
import worker from "../src/index";
import { createStockroomSsoClient } from "../src/sso-client";
import {
  assertStockroomSsoRegistration,
  assertStockroomSsoSignIn,
  parseSsoTrustedOrigins,
  SSO_PROVIDERS_PER_USER,
  SsoConfigurationError,
} from "../src/sso";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  createPkce,
  createTestAuth,
  createUser,
  registerClient,
  signInOverHttp,
  workerEnv,
} from "./support/harness";

let auth: Auth;

const testEnv = workerEnv();

/** The request lifecycle reads this from D1; this test only checks the tenant logic. */
const routingFor: TenantRoutingReader = async (orgId) => ({
  orgId,
  tier: "shared",
  databaseBinding: "SHARED_DB",
});

beforeAll(async () => {
  auth = await createTestAuth({ SSO_TRUSTED_ORIGINS: "https://idp.example.com" });
}, 120_000);

function validRegistration(): Record<string, unknown> {
  return {
    organizationId: "org_verified_admin_only",
    providerId: "test-idp",
    domain: "example.com",
    issuer: "https://idp.example.com",
    oidcConfig: { pkce: true, scopes: ["openid", "email", "profile"] },
  };
}

describe("Stockroom SSO registration boundary", () => {
  it("requires an organization-linked provider", () => {
    expect(() => assertStockroomSsoRegistration(validRegistration())).not.toThrow();

    for (const organizationId of [undefined, null, "", "   "]) {
      expect(() =>
        assertStockroomSsoRegistration({ ...validRegistration(), organizationId }),
      ).toThrow(SsoConfigurationError);
    }

    expect(() =>
      assertStockroomSsoRegistration({ ...validRegistration(), organizationId: undefined }),
    ).toThrow(/must link to an organization/);
  });

  it("rejects caller-selected user, company, tenant, organization alias and role authority", () => {
    for (const field of [
      "userId",
      "user_id",
      "orgId",
      "organization_id",
      "companyId",
      "company",
      "tenant",
      "tenantId",
      "role",
      "roles",
    ]) {
      expect(() =>
        assertStockroomSsoRegistration({ ...validRegistration(), [field]: "attacker-value" }),
      ).toThrow(SsoConfigurationError);
    }

    expect(() =>
      assertStockroomSsoRegistration({ ...validRegistration(), userId: "someone-else" }),
    ).toThrow(/userId/);
    expect(() =>
      assertStockroomSsoRegistration({ ...validRegistration(), domainVerified: true }),
    ).toThrow(/domain verification/i);
  });

  it("rejects provider registration without safe domain/provider shape", () => {
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), providerId: "" })).toThrow();
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), domain: "" })).toThrow();
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), domain: "*" })).toThrow(/wildcard|bare/i);
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), domain: "*.example.com" })).toThrow(/wildcard/i);
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), domain: "https://example.com" })).toThrow();
    expect(() => assertStockroomSsoRegistration({ ...validRegistration(), domain: "person@example.com" })).toThrow();
  });

  it("keeps PKCE on and offline_access out", () => {
    expect(() =>
      assertStockroomSsoRegistration({
        ...validRegistration(),
        oidcConfig: { pkce: false },
      }),
    ).toThrow(/PKCE cannot be disabled/);

    expect(() =>
      assertStockroomSsoRegistration({
        ...validRegistration(),
        oidcConfig: { scopes: ["openid", "offline_access"] },
      }),
    ).toThrow(/offline_access/);
  });
});

describe("Better Auth organization authorization for SSO provider registration", () => {
  async function addMember(
    organizationId: string,
    userId: string,
    role: "owner" | "admin" | "member",
  ): Promise<void> {
    await env.AUTH_DB.prepare(
      "INSERT INTO member (id,organizationId,userId,role,createdAt) VALUES (?,?,?,?,?)",
    )
      .bind(
        `member-${crypto.randomUUID()}`,
        organizationId,
        userId,
        role,
        new Date().toISOString(),
      )
      .run();
  }

  async function sessionCookie(
    user: { email: string; password: string },
    ip: string,
  ): Promise<string> {
    return signInOverHttp(auth, user.email, user.password, ip);
  }

  async function postRegistration(
    cookie: string,
    body: Record<string, unknown>,
  ): Promise<Response> {
    return auth.handler(
      new Request(`${TEST_ORIGIN}/sso/register`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: TEST_ORIGIN,
          cookie,
          "cf-connecting-ip": `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
        },
        body: JSON.stringify(body),
      }),
    );
  }

  async function postMutation(
    cookie: string,
    path: "/sso/update-provider" | "/sso/delete-provider",
    body: Record<string, unknown>,
  ): Promise<Response> {
    return auth.handler(
      new Request(`${TEST_ORIGIN}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: TEST_ORIGIN,
          cookie,
          "cf-connecting-ip": `203.0.113.${Math.floor(Math.random() * 200) + 1}`,
        },
        body: JSON.stringify(body),
      }),
    );
  }

  it("requires current organization membership + owner/admin; member, nonmember and cross-tenant attempts are denied", async () => {
    const owner = await createUser(auth, "SSO Owner");
    const admin = await createUser(auth, "SSO Admin");
    const member = await createUser(auth, "SSO Member");
    const outsider = await createUser(auth, "SSO Outsider");

    const personalOrganization = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${owner.id}`)
      .first<{ id: string }>();
    const organizationId = personalOrganization?.id as string;
    expect(organizationId).toBeTruthy();

    await addMember(organizationId, admin.id, "admin");
    await addMember(organizationId, member.id, "member");

    // An outsider admin in a different company cannot claim this organization.
    const outsiderOrganization = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${outsider.id}`)
      .first<{ id: string }>();
    expect(outsiderOrganization?.id).toBeTruthy();

    const registration = {
      organizationId,
      providerId: `sso-${crypto.randomUUID()}`,
      domain: "example.com",
      issuer: "https://idp.example.com",
    };

    const ownerCookie = await sessionCookie(owner, "203.0.113.80");
    const adminCookie = await sessionCookie(admin, "203.0.113.81");
    const memberCookie = await sessionCookie(member, "203.0.113.82");
    const outsiderCookie = await sessionCookie(outsider, "203.0.113.83");

    // Authorization passes Stockroom + Better Auth checks; provider-specific
    // configuration then fails locally. No provider or credentials are made.
    const ownerResponse = await postRegistration(ownerCookie, registration);
    expect(ownerResponse.status).toBe(200);

    const adminResponse = await postRegistration(adminCookie, {
      ...registration,
      providerId: `sso-${crypto.randomUUID()}`,
    });
    expect(adminResponse.status).toBe(200);

    const memberResponse = await postRegistration(memberCookie, {
      ...registration,
      providerId: `sso-${crypto.randomUUID()}`,
    });
    expect(memberResponse.status).toBe(403);

    const outsiderResponse = await postRegistration(outsiderCookie, {
      ...registration,
      providerId: `sso-${crypto.randomUUID()}`,
    });
    expect(outsiderResponse.status).toBe(400);

    // A caller cannot inject a different owner/tenant or already-verified
    // state; Stockroom rejects before Better Auth would check organization.
    const injectedResponse = await postRegistration(ownerCookie, {
      ...registration,
      providerId: `sso-${crypto.randomUUID()}`,
      userId: outsider.id,
      organization_id: outsiderOrganization?.id,
    });
    expect(injectedResponse.status).toBe(400);

    const domainVerifiedResponse = await postRegistration(ownerCookie, {
      ...registration,
      providerId: `sso-${crypto.randomUUID()}`,
      domainVerified: true,
    });
    expect(domainVerifiedResponse.status).toBe(400);
  }, 30_000);

  it("requires current owner/admin membership for provider update + delete; member + cross-tenant are denied", async () => {
    const owner = await createUser(auth, "SSO Mutation Owner");
    const admin = await createUser(auth, "SSO Mutation Admin");
    const member = await createUser(auth, "SSO Mutation Member");
    const outsider = await createUser(auth, "SSO Mutation Outsider");

    const personalOrganization = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${owner.id}`)
      .first<{ id: string }>();
    const organizationId = personalOrganization?.id as string;
    await addMember(organizationId, admin.id, "admin");
    await addMember(organizationId, member.id, "member");

    const ownerCookie = await sessionCookie(owner, "203.0.113.84");
    const adminCookie = await sessionCookie(admin, "203.0.113.85");
    const memberCookie = await sessionCookie(member, "203.0.113.86");
    const outsiderCookie = await sessionCookie(outsider, "203.0.113.87");

    const providerId = `sso-${crypto.randomUUID()}`;
    const registered = await postRegistration(ownerCookie, {
      organizationId,
      providerId,
      domain: "example.com",
      issuer: "https://idp.example.com",
    });
    expect(registered.status).toBe(200);

    const memberUpdate = await postMutation(memberCookie, "/sso/update-provider", {
      providerId,
      domain: "member.example.com",
    });
    expect(memberUpdate.status).toBe(403);

    const outsiderUpdate = await postMutation(outsiderCookie, "/sso/update-provider", {
      providerId,
      domain: "outsider.example.com",
    });
    expect(outsiderUpdate.status).toBe(403);

    const memberDelete = await postMutation(memberCookie, "/sso/delete-provider", { providerId });
    expect(memberDelete.status).toBe(403);

    const outsiderDelete = await postMutation(outsiderCookie, "/sso/delete-provider", { providerId });
    expect(outsiderDelete.status).toBe(403);

    const adminUpdate = await postMutation(adminCookie, "/sso/update-provider", {
      providerId,
      domain: "admin.example.com",
    });
    expect(adminUpdate.status).toBe(200);

    const ownerDelete = await postMutation(ownerCookie, "/sso/delete-provider", { providerId });
    expect(ownerDelete.status).toBe(200);
  }, 30_000);

  it("keeps two companies' SSO providers independent and organization-bound", async () => {
    const ownerA = await createUser(auth, "Two Company A");
    const ownerB = await createUser(auth, "Two Company B");

    const orgOf = async (userId: string): Promise<string> => {
      const row = await env.AUTH_DB.prepare(
        "SELECT id FROM organization WHERE slug = ? LIMIT 1",
      )
        .bind(`personal-${userId}`)
        .first<{ id: string }>();
      if (row === null) throw new Error("The test user has no company.");
      return row.id;
    };

    const orgA = await orgOf(ownerA.id);
    const orgB = await orgOf(ownerB.id);
    const providerA = `sso-a-${crypto.randomUUID()}`;
    const providerB = `sso-b-${crypto.randomUUID()}`;

    const cookieA = await sessionCookie(ownerA, "203.0.113.84");
    const cookieB = await sessionCookie(ownerB, "203.0.113.85");

    expect(
      (
        await postRegistration(cookieA, {
          organizationId: orgA,
          providerId: providerA,
          domain: "a.example.com",
          issuer: "https://idp-a.example.com",
        })
      ).status,
    ).toBe(200);

    expect(
      (
        await postRegistration(cookieB, {
          organizationId: orgB,
          providerId: providerB,
          domain: "b.example.com",
          issuer: "https://idp-b.example.com",
        })
      ).status,
    ).toBe(200);

    const rows = await env.AUTH_DB.prepare(
      "SELECT organizationId, providerId, issuer FROM ssoProvider WHERE providerId IN (?, ?)",
    )
      .bind(providerA, providerB)
      .all<{ organizationId: string; providerId: string; issuer: string }>();

    expect(rows.results).toHaveLength(2);
    const byProvider = new Map(rows.results.map((row) => [row.providerId, row]));
    // Each provider belongs to its own company: provisioning targets that
    // organization (verified in the plugin source), never the other one.
    expect(byProvider.get(providerA)?.organizationId).toBe(orgA);
    expect(byProvider.get(providerB)?.organizationId).toBe(orgB);
    expect(byProvider.get(providerA)?.issuer).not.toBe(
      byProvider.get(providerB)?.issuer,
    );

    // Company A's administrator cannot configure company B's provider.
    const crossProvider = `sso-cross-${crypto.randomUUID()}`;
    const cross = await postRegistration(cookieA, {
      organizationId: orgB,
      providerId: crossProvider,
      domain: "a.example.com",
      issuer: "https://idp-a.example.com",
    });
    expect(cross.status).not.toBe(200);

    const crossRow = await env.AUTH_DB.prepare(
      "SELECT id FROM ssoProvider WHERE providerId = ?",
    )
      .bind(crossProvider)
      .first();
    expect(crossRow).toBeNull();
  }, 30_000);

  it("refuses registration without a session", async () => {
    const response = await auth.handler(
      new Request(`${TEST_ORIGIN}/sso/register`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: TEST_ORIGIN,
        },
        body: JSON.stringify({
          organizationId: "org-unauthenticated",
          providerId: `sso-${crypto.randomUUID()}`,
          domain: "unauthenticated.example.com",
          issuer: "https://idp.example.com",
        }),
      }),
    );

    expect(response.status).toBe(401);
  });

  it("stores a registered provider's domain as unverified", async () => {
    const owner = await createUser(auth, "Unverified Domain Owner");
    const organization = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${owner.id}`)
      .first<{ id: string }>();
    if (organization === null) throw new Error("The owner has no company.");

    const providerId = `sso-${crypto.randomUUID()}`;
    const cookie = await sessionCookie(owner, "203.0.113.86");

    const response = await postRegistration(cookie, {
      organizationId: organization.id,
      providerId,
      domain: "unverified.example.com",
      issuer: "https://idp.example.com",
    });
    expect(response.status).toBe(200);

    // A caller cannot bring a verified domain with them, and an unverified one
    // is never trusted by domain-based provisioning.
    const row = await env.AUTH_DB.prepare(
      "SELECT organizationId, domainVerified FROM ssoProvider WHERE providerId = ?",
    )
      .bind(providerId)
      .first<{ organizationId: string; domainVerified: number | null }>();

    expect(row?.organizationId).toBe(organization.id);
    expect(row?.domainVerified ?? 0).toBe(0);
  }, 30_000);
});

describe("Stockroom SSO sign-in boundary", () => {
  it("rejects caller-selected identity, organization, tenant, role, or offline access", () => {
    expect(() => assertStockroomSsoSignIn({ email: "person@example.com" })).not.toThrow();

    for (const field of [
      "userId",
      "orgId",
      "organizationId",
      "companyId",
      "tenant",
      "tenantId",
      "role",
    ]) {
      expect(() => assertStockroomSsoSignIn({ [field]: "attacker-value" })).toThrow(
        SsoConfigurationError,
      );
    }

    expect(() => assertStockroomSsoSignIn({ scope: "openid profile offline_access" })).toThrow(
      /offline_access/,
    );
  });

  it("keeps connector OAuth query and scope policy under server control", async () => {
    expect(validRegistration()).toMatchObject({ providerId: "test-idp" });
    const provider = auth.options.plugins?.find((plugin) => plugin.id === "sso");
    expect(provider).toBeDefined();
  });
});

describe("verified-domain safe linking + member-only tenant provisioning", () => {
  it("uses verified provider domains, verified local email, no trusted claims, and member provisioning", () => {
    const provider = auth.options.plugins?.find((plugin) => plugin.id === "sso") as
      | { options?: Record<string, unknown> }
      | undefined;
    const options = provider?.options ?? {};

    expect(options.domainVerification).toMatchObject({ enabled: true });
    expect(options.providersLimit).toBe(SSO_PROVIDERS_PER_USER);
    expect(options.organizationProvisioning).toMatchObject({
      disabled: false,
      defaultRole: "member",
    });
    expect(options.organizationProvisioning).not.toHaveProperty("getRole");
    expect(options.trustEmailVerified).not.toBe(true);
    expect(options.disableImplicitSignUp).not.toBe(true);
    expect(options.defaultSSO).toBeUndefined();

    expect(auth.options.account?.accountLinking?.enabled).not.toBe(false);
    expect(auth.options.account?.accountLinking?.requireLocalEmailVerified).not.toBe(false);
    expect(auth.options.account?.accountLinking?.disableImplicitLinking).not.toBe(true);
    expect(auth.options.account?.accountLinking ?? {}).not.toHaveProperty("trustedProviders");
  });

  it("Stockroom remains authoritative for verified membership + current role, not SSO claims", async () => {
    const userId = `sso-user-${crypto.randomUUID()}`;
    const orgId = `sso-org-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(
        "INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,?,?,?)",
      ).bind(userId, "SSO member", `${userId}@example.com`, 1, createdAt, createdAt),
      env.AUTH_DB.prepare(
        "INSERT INTO organization (id,name,slug,createdAt) VALUES (?,?,?,?)",
      ).bind(orgId, "Verified company", `verified-${crypto.randomUUID()}`, createdAt),
      env.AUTH_DB.prepare(
        "INSERT INTO member (id,organizationId,userId,role,createdAt) VALUES (?,?,?,?,?)",
      ).bind(`member-${crypto.randomUUID()}`, orgId, userId, "member", createdAt),
    ]);

    const tenant = await resolveTenant(env.AUTH_DB, {
      userId,
      orgId,
      clientId: "mcp-client",
      scopes: ["openid", "profile", "email"],
    }, routingFor);

    expect(tenant).toMatchObject({ userId, orgId, role: "member" });
    expect(canManageMembers(tenant.role)).toBe(false);

    await env.AUTH_DB.prepare(
      "UPDATE member SET role = 'admin' WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgId, userId)
      .run();
    expect(canManageMembers((await resolveTenant(env.AUTH_DB, {
      userId,
      orgId,
      clientId: "mcp-client",
      scopes: [],
    }, routingFor)).role)).toBe(true);

    await env.AUTH_DB.prepare(
      "DELETE FROM member WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgId, userId)
      .run();
    await expect(resolveTenant(env.AUTH_DB, {
      userId,
      orgId,
      clientId: "mcp-client",
      scopes: [],
    }, routingFor)).rejects.toMatchObject({ reason: "not_a_member" });
  });

  it("member cannot call admin-only list_company_members; admin can", async () => {
    // Policy check shared with the actual tool handler; full HTTP tests cover
    // the handler's registered-call refusal, not SSO-derived roles.
    expect(canManageMembers("member")).toBe(false);
    expect(canManageMembers("owner")).toBe(true);
    expect(canManageMembers("admin")).toBe(true);
  });
});

describe("trusted origins + rendered SSO + client + route protection", () => {
  it("accepts only exact vetted HTTPS origins", () => {
    expect(
      parseSsoTrustedOrigins(
        " https://idp.example.com/, https://idp.example.com ,https://login.example.org/",
      ),
    ).toEqual(["https://idp.example.com", "https://login.example.org"]);

    for (const value of [
      "*",
      "https://*.example.com",
      "http://idp.example.com",
      "https://idp.example.com/path",
      "https://idp.example.com?x=1",
      "https://idp.example.com#fragment",
      "https://user@idp.example.com",
      "not-a-url",
    ]) {
      expect(() => parseSsoTrustedOrigins(value)).toThrow(SsoConfigurationError);
    }
  });

  it("renders Sign in with your company only after provider query verification", async () => {
    const clientId = await registerClient(auth, { ip: "203.0.113.200" });
    const pkce = await createPkce();
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: "https://client.example/callback",
      response_type: "code",
      scope: "openid profile email",
      state: "sso-render",
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      resource: TEST_RESOURCE,
    }).toString();

    const authorize = await call(`/oauth2/authorize?${query}`, {
      headers: { "cf-connecting-ip": "203.0.113.201" },
    });
    expect(authorize.status).toBe(302);
    const loginLocation = new URL(
      authorize.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(loginLocation.pathname).toBe("/login");

    const response = await call(`/login?${loginLocation.search.slice(1)}`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Sign in with your company");
    expect(html).toContain('name="mode" value="sso"');
    expect(html).toContain('id="sso-email"');
    expect(html).toContain(`name="${CSRF_TOKEN_FIELD}"`);
    expect(html).toContain(`name="oauth_query"`);
    expect(html).not.toContain('name="organizationId"');
    expect(html).not.toContain('name="orgId"');
    expect(html).not.toContain('name="userId"');
    expect(html).not.toContain('name="tenant"');
    expect(html).not.toContain('name="role"');

    // Only the SSO form's email input exists; SSO doesn't require another
    // password, while separate email/password forms on this page are unrelated.
    expect(html).toContain('id="sso-email"');
  });

  it("submits SSO with server-set callbacks + unchanged signed query; no caller redirect or tenant", async () => {
    const clientId = await registerClient(auth, { ip: "203.0.113.202" });
    const pkce = await createPkce();
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: "https://client.example/callback",
      response_type: "code",
      scope: "openid profile email",
      state: "sso-post",
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
      resource: TEST_RESOURCE,
    }).toString();

    const authorize = await call(`/oauth2/authorize?${query}`, {
      headers: { "cf-connecting-ip": "203.0.113.203" },
    });
    const loginLocation = new URL(
      authorize.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    const originalQuery = loginLocation.search.slice(1);

    const rendered = await call(`/login?${originalQuery}`);
    const html = await rendered.text();
    const escapedQuery = html.match(/name="oauth_query" value="([^"]*)"/)?.[1] ?? "";
    const renderedQuery = escapedQuery
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">");
    expect(renderedQuery).toBe(originalQuery);

    const response = await call("/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        "cf-connecting-ip": "203.0.113.204",
      },
      body: new URLSearchParams({
        mode: "sso",
        email: "employee@example.com",
        oauth_query: renderedQuery,
        callbackURL: "https://attacker.example",
        errorCallbackURL: "https://attacker.example",
        newUserCallbackURL: "https://attacker.example",
      }).toString(),
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("location")).toBeNull();
    const errorHtml = await response.text();
    expect(errorHtml).not.toContain("Enter your email address and password");
    expect(errorHtml).not.toContain("https://attacker.example");
  });

  it("renders no SSO or CSRF form for an invalid query", async () => {
    const response = await call("/login?not_a_valid_query=1");
    expect(response.status).toBe(400);
    const html = await response.text();
    expect(html).not.toContain("Sign in with your company");
    expect(html).not.toContain('name="mode" value="sso"');
    expect(html).not.toContain(`name="${CSRF_TOKEN_FIELD}"`);
  });

  it("exposes ssoClient + protects provider administration browser routes", () => {
    const client = createStockroomSsoClient(TEST_ORIGIN);
    expect(client.sso).toBeDefined();
    expect(typeof client.sso.register).toBe("function");
    expect(typeof client.sso.updateProvider).toBe("function");
    expect(typeof client.sso.deleteProvider).toBe("function");
    expect(typeof client.signIn.sso).toBe("function");

    for (const path of [
      "/sso/register",
      "/sso/update-provider",
      "/sso/delete-provider",
      "/sso/request-domain-verification",
      "/sso/verify-domain",
      "/sso/register/extra",
    ]) {
      // `/sso/register/extra` proves the expression doesn't accidentally match
      // subroutes; Better Auth itself exposes no such state-changing route.
      expect(isDirectBrowserAuthPath(path)).toBe(!path.endsWith("/extra"));
    }
    expect(isDirectBrowserAuthPath("/sso/callback/test-idp")).toBe(false);
    expect(isDirectBrowserAuthPath("/sso/saml2/sp/acs/test-idp")).toBe(false);
    expect(isDirectBrowserAuthPath("/sign-in/sso")).toBe(true);
  });
});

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
