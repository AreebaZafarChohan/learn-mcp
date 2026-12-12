import "./zod-preload";
import { createAuth } from "./auth";
import { resolveAuthUrls } from "./auth-config";
import { cleanupExpiredCsrfTokens, hasTrustedOrigin, isDirectBrowserAuthPath } from "./csrf";
import { handleMcpRequest } from "./mcp-auth";
import { handleConsentPage, handleLoginPage } from "./pages";
import { routeFor } from "./routing";

/** Methods that can change state and therefore need the direct-route guard. */
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** A refusal that reveals nothing about the request it refused. */
function directRouteRefused(): Response {
  return new Response("Forbidden", {
    status: 403,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

/**
 * The core MCP entry point (no token verification) lives in `./mcp`. It is
 * re-exported here so callers have one entry point, and the protected wrapper
 * is exported for the tests that exercise the real token-to-tenant path.
 */
export { fetchMcp } from "./mcp";
export { handleMcpRequest };

export default {
  async fetch(request, env, _ctx) {
    const { pathname } = new URL(request.url);

    const route = routeFor(pathname);
    if (route.kind === "mcp") {
      // The MCP endpoint is live: the protected handler verifies the bearer
      // token, proves the tenant, and only then serves the MCP server, so an
      // unauthenticated caller never reaches a tool.
      return handleMcpRequest(request, env);
    }

    // The authorization server instance is built per request because local
    // development derives its public URLs from the request's loopback origin.
    // The two pages need it too: they post the user's answer to the provider
    // through the same handler.
    const auth = createAuth(env, request.url);

    switch (route.kind) {
      case "login":
        return handleLoginPage(env, auth, request);
      case "consent":
        return handleConsentPage(env, auth, request);
      case "auth": {
        // The pages forward to the provider with a trusted Origin, so a
        // browser must not be able to skip them and post straight to the
        // state-changing Better Auth routes. Better Auth itself infers a
        // trusted origin from `Origin: null` + `Sec-Fetch-Site: same-origin`,
        // so this narrow guard requires a real, exact trusted Origin.
        if (
          STATE_CHANGING_METHODS.has(request.method.toUpperCase()) &&
          isDirectBrowserAuthPath(pathname)
        ) {
          const { origin } = resolveAuthUrls(env, request.url);
          if (!hasTrustedOrigin(request, origin)) {
            return directRouteRefused();
          }
        }
        return auth.handler(request);
      }
    }
  },

  /**
   * Periodic cleanup of expired CSRF synchronizer tokens. Bounded to a batch
   * of rows per run; the next scheduled run picks the rest up. Only touches
   * the `csrf_token` table; never Better Auth, KV or user data.
   */
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const deleted = await cleanupExpiredCsrfTokens(env.AUTH_DB);
    if (deleted > 0) {
      console.log("csrf_token_cleanup", { deleted });
    }
  },
} satisfies ExportedHandler<Env>;
