import { env } from "cloudflare:test";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { beforeAll, describe, expect, it } from "vitest";
import type { Auth } from "../src/auth";
import { OAUTH_SCOPES, fetchClientMetadataResource } from "../src/auth";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  TEST_SECRET,
  authRequest,
  createTestAuth,
  registerClient,
  registrationBody,
} from "./support/harness";

/**
 * What an MCP client discovers before it ever authenticates: the resource
 * metadata, the authorization-server metadata, and whether it may register
 * itself. These documents decide where the client connects and what it asks
 * for, so their exact contents are part of the security boundary.
 */

let auth: Auth;

interface AuthServerMetadata {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  registration_endpoint?: string;
  jwks_uri?: string;
  scopes_supported?: string[];
  grant_types_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  code_challenge_methods_supported?: string[];
  userinfo_endpoint?: string;
  claims_supported?: string[];
  client_id_metadata_document_supported?: boolean;
}

beforeAll(async () => {
  auth = await createTestAuth();
}, 120_000);

describe("the authorization-server metadata", () => {
  it("is served at the standard root path", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("names this Worker as the issuer and advertises its own endpoints", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    expect(metadata.issuer).toBe(TEST_ORIGIN);
    expect(metadata.authorization_endpoint).toBe(`${TEST_ORIGIN}/oauth2/authorize`);
    expect(metadata.token_endpoint).toBe(`${TEST_ORIGIN}/oauth2/token`);
    expect(metadata.jwks_uri).toBe(`${TEST_ORIGIN}/jwks`);
    expect(metadata.userinfo_endpoint).toBe(`${TEST_ORIGIN}/oauth2/userinfo`);
  });

  it("advertises exactly the identity scopes this server grants", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    expect(metadata.scopes_supported).toEqual([...OAUTH_SCOPES]);
    expect(metadata.scopes_supported).not.toContain("offline_access");
  });

  it("advertises only the grants a user-facing flow needs", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    // No `client_credentials`: that grant mints a token with no user and
    // therefore no company. No `refresh_token` either, because this server
    // does not grant `offline_access`.
    expect(metadata.grant_types_supported).toEqual(["authorization_code"]);
  });

  it("advertises PKCE with S256 as the only method", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    expect(metadata.code_challenge_methods_supported).toEqual(["S256"]);
  });

  it("advertises public clients and dynamic registration", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    expect(metadata.registration_endpoint).toBe(`${TEST_ORIGIN}/oauth2/register`);
    expect(metadata.token_endpoint_auth_methods_supported).toContain("none");
  });

  it("advertises Client ID Metadata Documents as unsupported while the transport is closed", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const metadata = (await response.json()) as AuthServerMetadata;

    // The server's CIMD transport never fetches (see
    // `fetchClientMetadataResource`), so advertising support would send
    // clients down a path that always fails. Absence would also mean
    // unsupported; this server states it explicitly.
    expect(metadata.client_id_metadata_document_supported).not.toBe(true);
    expect(metadata.client_id_metadata_document_supported).toBe(false);
  });

  it("also answers the OpenID configuration path", async () => {
    const response = await authRequest(auth, "/.well-known/openid-configuration");

    expect(response.status).toBe(200);
    const metadata = (await response.json()) as AuthServerMetadata;
    expect(metadata.issuer).toBe(TEST_ORIGIN);
    expect(metadata.claims_supported).toContain("sub");
  });

  it("refuses a write to a metadata document", async () => {
    const response = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
      { method: "POST" },
    );

    expect(response.status).toBe(405);
  });
});

describe("cross-origin access", () => {
  it("adds no Access-Control-Allow-Origin header to discovery or registration responses", async () => {
    const discovery = await authRequest(
      auth,
      "/.well-known/oauth-authorization-server",
    );
    const openid = await authRequest(auth, "/.well-known/openid-configuration");
    const registration = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.51",
      },
      body: JSON.stringify(registrationBody()),
    });

    expect(discovery.status).toBe(200);
    expect(openid.status).toBe(200);
    expect(registration.status).toBe(201);

    // This server serves no cross-origin browser client, so it must not opt
    // any OAuth response into sharing with another origin.
    for (const response of [discovery, openid, registration]) {
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
    }
  });
});

describe("dynamic client registration", () => {
  it("registers a public client and narrows it to the allowed scopes", async () => {
    const response = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.31",
      },
      body: JSON.stringify(registrationBody()),
    });

    expect(response.status).toBe(201);
    const client = (await response.json()) as {
      client_id?: string;
      client_secret?: string;
      scope?: string;
      token_endpoint_auth_method?: string;
      redirect_uris?: string[];
      require_pkce?: boolean;
    };

    expect(client.client_id).toBeTruthy();
    // A public client gets no secret, so nothing can be leaked from a browser.
    expect(client.client_secret).toBeUndefined();
    expect(client.token_endpoint_auth_method).toBe("none");
    expect(client.scope).toBe("openid profile email");
    expect(client.redirect_uris).toEqual(["https://client.example/callback"]);
    // `require_pkce` is server-owned: absent means "required", and it is never
    // reported as off.
    expect(client.require_pkce).not.toBe(false);
  });

  it("refuses a scope this server does not grant", async () => {
    const response = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.32",
      },
      body: JSON.stringify(
        registrationBody({ scope: "openid profile email offline_access" }),
      ),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error?: string;
      error_description?: string;
    };
    expect(body.error).toBe("invalid_scope");
    expect(body.error_description).toContain("offline_access");
  });

  it("refuses a resource this server does not host", async () => {
    const response = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.33",
      },
      body: JSON.stringify(
        registrationBody({ resources: ["https://attacker.example/mcp"] }),
      ),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toBe("invalid_target");
  });

  it("cannot be registered with PKCE switched off", async () => {
    const response = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.34",
      },
      body: JSON.stringify(registrationBody({ require_pkce: false })),
    });

    // `require_pkce` is not a registration field, so the server ignores the
    // attempt instead of honouring it, and never reports PKCE as off.
    expect(response.status).toBe(201);
    const client = (await response.json()) as { require_pkce?: boolean };
    expect(client.require_pkce).not.toBe(false);
  });

  it("refuses a redirect URI that is not https or loopback", async () => {
    const response = await authRequest(auth, "/oauth2/register", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": "203.0.113.35",
      },
      body: JSON.stringify(
        registrationBody({ redirect_uris: ["http://attacker.example/cb"] }),
      ),
    });

    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toBe("invalid_redirect_uri");
  });

  it("limits how often one caller can register a client", async () => {
    // The provider's built-in rule is five registrations per minute per IP.
    const ip = "203.0.113.36";
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await authRequest(auth, "/oauth2/register", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-connecting-ip": ip,
        },
        body: JSON.stringify(registrationBody()),
      });
      statuses.push(response.status);
      if (response.status === 429) {
        expect(Number(response.headers.get("x-retry-after"))).toBeGreaterThan(0);
      }
    }

    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });
});

describe("Client ID Metadata Documents", () => {
  it("keeps the metadata transport closed and makes no request", async () => {
    const response = await fetchClientMetadataResource();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { error?: string };
    expect(body.error).toBe("temporarily_unavailable");
  });

  it("never fetches the client's URL while the transport is closed", async () => {
    const query = new URLSearchParams({
      client_id: "https://client.example/metadata.json",
      redirect_uri: "https://client.example/callback",
      response_type: "code",
      scope: "openid profile email",
      state: "cimd-state",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      resource: TEST_RESOURCE,
    });

    const response = await authRequest(auth, `/oauth2/authorize?${query}`, {
      headers: { "cf-connecting-ip": "203.0.113.40" },
    });

    // The registered CIMD discovery turns any non-200 from its transport into
    // an `invalid_client` rejection, so the observable result here is a
    // refusal whose description names the 503 our closed transport answered
    // with. Nothing was fetched over the network.
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error?: string;
      error_description?: string;
    };
    expect(body.error).toBe("invalid_client");
    expect(body.error_description).toContain("HTTP 503");
  });
});

describe("a client registered by this server", () => {
  it("is usable in an authorization request", async () => {
    const clientId = await registerClient(auth, { ip: "203.0.113.50" });
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: "https://client.example/callback",
      response_type: "code",
      scope: "openid profile email",
      state: "registered-state",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      resource: TEST_RESOURCE,
    });

    const response = await authRequest(auth, `/oauth2/authorize?${query}`, {
      headers: { "cf-connecting-ip": "203.0.113.51" },
    });

    // No session yet, so the provider sends the browser to the login page.
    expect(response.status).toBe(302);
    const location = new URL(
      response.headers.get("location") ?? "/",
      TEST_ORIGIN,
    );
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("client_id")).toBe(clientId);
  });
});

describe("registration can be closed", () => {
  it("refuses every registration when the option is off", async () => {
    // The same server with one option flipped, to show what the flag in
    // `src/auth.ts` is holding open. Nothing else about the instance differs.
    const closed = betterAuth({
      appName: "Stockroom",
      baseURL: TEST_ORIGIN,
      basePath: "/",
      secret: TEST_SECRET,
      database: env.AUTH_DB,
      emailAndPassword: { enabled: true },
      plugins: [
        jwt({ disableSettingJwtHeader: true }),
        mcp({
          resource: TEST_RESOURCE,
          loginPage: "/login",
          consentPage: "/consent",
          allowDynamicClientRegistration: false,
        }),
      ],
    });

    const response = await closed.handler(
      new Request(`${TEST_ORIGIN}/oauth2/register`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-connecting-ip": "203.0.113.52",
        },
        body: JSON.stringify(registrationBody()),
      }),
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toBe("access_denied");
  });
});
