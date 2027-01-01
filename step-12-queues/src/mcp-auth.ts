/**
 * The protected MCP endpoint: verify the token, prove the tenant, then serve.
 *
 * Order matters. The request guard verifies the token's signature, issuer,
 * audience and expiry and hands over the verified claims. This module then
 * validates the claims it needs (`sub`, `azp`, the company claim), reads the
 * caller's current membership and role from D1, and only then calls the MCP
 * handler with that tenant attached for this one request.
 *
 * Nothing here reads identity from a header, a query string, a cookie or a
 * tool argument. The only inputs are the verified claims and D1.
 */

import { requireMcpAuth } from "@better-auth/mcp";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createAuth, type Auth, type AuthBindings } from "./auth";
import { resolveAuthUrls } from "./auth-config";
import {
  IdentityError,
  identityFromClaims,
  resolveTenant,
  withTenant,
  type VerifiedIdentity,
} from "./identity";
import { fetchMcp } from "./mcp";
import { readTenantRoutingRecord } from "./tenant-router";

export type McpAuthEnv = AuthBindings;

/** The bearer value the guard already verified. */
function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? "";
}

/**
 * Builds the SDK auth info for this request from verified data only.
 *
 * `token` is the verified bearer value; `clientId` and `scopes` come from the
 * claims; `expiresAt` is the token's own expiry. The tenant is attached later,
 * after `resolveTenant`.
 */
export function authInfoFromClaims(
  request: Request,
  claims: Record<string, unknown>,
  identity: VerifiedIdentity,
  resource: string,
): AuthInfo {
  return {
    token: bearerToken(request),
    clientId: identity.clientId,
    scopes: [...identity.scopes],
    ...(typeof claims.exp === "number" ? { expiresAt: claims.exp } : {}),
    resource: new URL(resource),
  };
}

/** The RFC 9728 metadata URL for the configured resource. */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname}`;
}

function jsonRpcError(
  status: number,
  message: string,
  options: { reason?: string; headers?: Headers } = {},
): Response {
  const headers = options.headers ?? new Headers();
  headers.set("cache-control", "no-store");

  return Response.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message,
        ...(options.reason === undefined ? {} : { data: { reason: options.reason } }),
      },
      id: null,
    },
    { status, headers },
  );
}

/**
 * Turns an identity refusal into a small JSON-RPC response.
 *
 * Only the stable reason code is returned. The token, the claims, SQL text and
 * stack traces stay in the log, never in the response.
 */
export function identityErrorResponse(
  error: IdentityError,
  env: { MCP_RESOURCE_URL: string },
): Response {
  const headers = new Headers();

  if (error.status === 401) {
    headers.set(
      "www-authenticate",
      `Bearer error="invalid_token", resource_metadata="${resourceMetadataUrl(env.MCP_RESOURCE_URL)}"`,
    );
  }
  if (error.status === 503) headers.set("retry-after", "5");

  const message =
    error.status === 401
      ? "This access token cannot be used."
      : error.status === 403
        ? "This connection cannot act for that company."
        : "The server cannot verify company membership right now.";

  return jsonRpcError(error.status, message, {
    reason: error.reason,
    headers,
  });
}

function internalErrorResponse(): Response {
  return jsonRpcError(500, "The server could not complete the request.");
}

/**
 * Runs one request through token verification and tenant resolution.
 *
 * The `auth` instance is built per request because the test and local origins
 * are derived from the request URL. It is cheap: no network call is made while
 * the authorization server and the resource server share this Worker.
 */
export async function handleMcpRequest(
  request: Request,
  env: McpAuthEnv,
): Promise<Response> {
  // `resolveAuthUrls` throws for a missing or unsafe configuration, so the
  // resource identifier used for verification is the same one the
  // authorization server advertises and mints tokens for.
  const { resource } = resolveAuthUrls(env, request.url);
  const auth: Auth = createAuth(env, request.url);

  const guarded = requireMcpAuth(
    auth,
    async (verifiedRequest, claims) => {
      try {
        const identity = identityFromClaims(claims as Record<string, unknown>);
        // Tier and symbolic binding come from this company's trusted routing
        // row, read fresh on every request with a plain D1 query (never a
        // session, so it runs on the primary).
        const tenant = await resolveTenant(env.AUTH_DB, identity, (orgId) =>
          readTenantRoutingRecord(env.AUTH_DB, orgId),
        );
        const authInfo = withTenant(
          authInfoFromClaims(verifiedRequest, claims, identity, resource),
          tenant,
        );

        return fetchMcp(verifiedRequest, authInfo);
      } catch (error) {
        if (error instanceof IdentityError) {
          console.error(
            `MCP request refused (${error.reason}): ${error.message}`,
          );
          return identityErrorResponse(error, { MCP_RESOURCE_URL: resource });
        }

        console.error("MCP request could not be authorised", error);
        return internalErrorResponse();
      }
    },
    // Tokens are audience-bound to this resource (RFC 8707 / RFC 9728). The
    // guard also checks issuer and expiry against the live JWKS.
    { resource },
  );

  return guarded(request);
}
