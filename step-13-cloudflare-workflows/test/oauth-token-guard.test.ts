import {
  createMcpProtectedRequestHandler,
  type McpProtectedRequestHandlerOptions,
} from "@better-auth/mcp";
import { beforeAll, describe, expect, it } from "vitest";
import { TEST_ORIGIN, TEST_RESOURCE } from "./support/harness";

/**
 * The resource guard's token rules, one claim per test.
 *
 * Every case is signed with a key this file controls, so each test names the
 * one reason its token is refused. A token that failed for two reasons would
 * prove nothing about either.
 *
 * The file does not import a JWT library: signing with WebCrypto keeps the
 * tests on the same platform primitives the Worker uses, and adds no
 * dependency.
 */

const KEY_ID = "test-key";
const OTHER_KEY_ID = "other-key";
const ALGORITHM = "ES256";

let signingKey: CryptoKey;
let publishedJwk: Record<string, unknown>;
let otherSigningKey: CryptoKey;

function encodeText(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function newKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as Promise<CryptoKeyPair>;
}

/** Signs one token with the test key. */
async function sign(
  payload: Record<string, unknown>,
  options: { kid?: string; key?: CryptoKey } = {},
): Promise<string> {
  const header = base64Url(
    encodeText(JSON.stringify({ alg: ALGORITHM, typ: "JWT", kid: options.kid ?? KEY_ID })),
  );
  const body = base64Url(encodeText(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    options.key ?? signingKey,
    encodeText(`${header}.${body}`),
  );

  return `${header}.${body}.${base64Url(new Uint8Array(signature))}`;
}

/** The claims a valid token carries, before a test breaks one of them. */
function validClaims(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: TEST_ORIGIN,
    aud: TEST_RESOURCE,
    sub: "user-under-test",
    azp: "client-under-test",
    client_id: "client-under-test",
    scope: "openid profile email",
    iat: now,
    exp: now + 3600,
    jti: crypto.randomUUID(),
    ...overrides,
  };
}

/**
 * Wraps a handler with the same verification options the deployed guard uses,
 * except that the key set is this file's.
 *
 * `jwksFetch` is read by the implementation but is not part of the published
 * option type, so the object is asserted into that type here rather than
 * reaching the network.
 */
function guard() {
  const options = {
    issuer: TEST_ORIGIN,
    audience: TEST_RESOURCE,
    jwksFetch: async () => ({
      keys: [{ ...publishedJwk, kid: KEY_ID, alg: ALGORITHM, use: "sig" }],
    }),
    jwtVerifyOptions: { requiredClaims: ["azp"] },
  };

  return createMcpProtectedRequestHandler(
    options as unknown as McpProtectedRequestHandlerOptions,
    async (_request, claims) => Response.json({ sub: claims.sub }),
  );
}

function requestWith(token: string): Request {
  return new Request(TEST_RESOURCE, {
    headers: { authorization: `Bearer ${token}` },
  });
}

async function expectRefused(response: Response): Promise<void> {
  expect(response.status).toBe(401);
  const challenge = response.headers.get("www-authenticate") ?? "";
  expect(challenge.startsWith("Bearer")).toBe(true);
  // RFC 9728 §3.1 puts the resource's path after the well-known segment.
  expect(challenge).toContain(
    `resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
  );

  const body = (await response.json()) as {
    jsonrpc?: string;
    id?: unknown;
    result?: unknown;
    error?: { code?: number; message?: string };
  };
  expect(body.jsonrpc).toBe("2.0");
  expect(body.id).toBeNull();
  expect(body.result).toBeUndefined();
  expect(body.error?.code).toBe(-32000);
}

beforeAll(async () => {
  const pair = await newKeyPair();
  signingKey = pair.privateKey;
  publishedJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as unknown as Record<
    string,
    unknown
  >;
  otherSigningKey = (await newKeyPair()).privateKey;
}, 30_000);

describe("the MCP token guard", () => {
  it("accepts a token that meets every rule", async () => {
    const response = await guard()(requestWith(await sign(validClaims())));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sub: "user-under-test" });
  });

  it("refuses a token with no `azp` claim", async () => {
    const claims = validClaims();
    delete claims.azp;

    await expectRefused(await guard()(requestWith(await sign(claims))));
  });

  it("refuses an expired token", async () => {
    const now = Math.floor(Date.now() / 1000);
    const claims = validClaims({ iat: now - 7200, exp: now - 3600 });

    await expectRefused(await guard()(requestWith(await sign(claims))));
  });

  it("refuses a token minted for another audience", async () => {
    const claims = validClaims({ aud: "https://other-resource.example/mcp" });

    await expectRefused(await guard()(requestWith(await sign(claims))));
  });

  it("refuses a token from another issuer", async () => {
    const claims = validClaims({ iss: "https://someone-else.example" });

    await expectRefused(await guard()(requestWith(await sign(claims))));
  });

  it("refuses a token whose key id is not in the key set", async () => {
    const token = await sign(validClaims(), { kid: OTHER_KEY_ID });

    await expectRefused(await guard()(requestWith(token)));
  });

  it("refuses a token signed with a key that is not the published one", async () => {
    const token = await sign(validClaims(), { key: otherSigningKey });

    await expectRefused(await guard()(requestWith(token)));
  });

  it("refuses a string that is not a JWT", async () => {
    await expectRefused(await guard()(requestWith("not-a-jwt")));
  });

  it("refuses a token whose payload was rewritten after signing", async () => {
    const [header, , signature] = (await sign(validClaims())).split(".");
    const forgedPayload = base64Url(
      encodeText(JSON.stringify(validClaims({ sub: "someone-else" }))),
    );

    await expectRefused(
      await guard()(requestWith(`${header}.${forgedPayload}.${signature}`)),
    );
  });

  it("refuses any scheme other than a bearer token", async () => {
    const response = await guard()(
      new Request(TEST_RESOURCE, {
        headers: { authorization: "Basic dXNlcjpwYXNz" },
      }),
    );

    await expectRefused(response);
  });
});
