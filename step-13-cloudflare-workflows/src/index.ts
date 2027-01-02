import "./zod-preload";
import { createAuth } from "./auth";
import { resolveAuthUrls } from "./auth-config";
import { cleanupExpiredCsrfTokens, hasTrustedOrigin, isDirectBrowserAuthPath } from "./csrf";
import { cancelExpiredInvitations } from "./invitations";
import {
  consumeImportDeadLetterBatch,
  consumeOrderImportBatch,
  type ImportConsumerDeps,
} from "./import-consumer";
import { handleMcpRequest } from "./mcp-auth";
import { ORDER_IMPORT_DLQ_NAME, ORDER_IMPORT_QUEUE_NAME } from "./queue-names";
import { forTenant } from "./tenant-db";
import {
  handleConsentPage,
  handleInvitationPage,
  handleLoginPage,
  handleSelectCompanyPage,
} from "./pages";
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
// The UserState Durable Object class is exported so the config's exports
// entry (exports.durableObject) can find it in this entrypoint.
export { UserState } from "./user-state";
// Step 13's Workflow class is exported so the config's exports entry
// (exports.workflow) can find it in this entrypoint.
export { SalesReportWorkflow } from "./sales-report-workflow";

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
      case "invitation":
        return handleInvitationPage(env, auth, request);
      case "select-company":
        return handleSelectCompanyPage(env, auth, request);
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
   * Periodic housekeeping, reusing this Worker's existing daily cron.
   *
   * 1. Deletes expired CSRF synchronizer tokens (bounded per run).
   * 2. Marks expired pending invitations `canceled`, never deleted, so an
   *    expired row cannot block a replacement once pending invitations have a
   *    unique index. It is idempotent: a second run changes nothing.
   *
   * Each step has its own try/catch: one failure is logged and never stops
   * the other. The messages are fixed and name no row, email, token or SQL.
   * Both touch only the sign-in database, and the next run retries.
   */
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    try {
      const deleted = await cleanupExpiredCsrfTokens(env.AUTH_DB);
      if (deleted > 0) {
        console.log("csrf_token_cleanup", { deleted });
      }
    } catch {
      console.error("csrf_token_cleanup_failed");
    }

    try {
      const canceled = await cancelExpiredInvitations(env.AUTH_DB);
      if (canceled > 0) {
        console.log("expired_invitation_cleanup", { canceled });
      }
    } catch {
      console.error("expired_invitation_cleanup_failed");
    }
  },

  /**
   * Queue consumers for Step 12's order imports.
   *
   * Both queues are handled by this Worker's `queue()` handler because a
   * Worker can be the consumer for more than one queue; the batch's queue name
   * chooses which consumer logic runs. The tenant always comes from the
   * message's envelope and is re-checked against D1 inside the consumer.
   */
  async queue(
    batch: MessageBatch<unknown>,
    env: Env,
    _ctx: ExecutionContext,
  ): Promise<void> {
    const deps: ImportConsumerDeps = {
      authDb: env.AUTH_DB,
      forTenant: (ctx, run, options) =>
        forTenant(ctx, run, { ...options, bindings: env }),
    };

    if (batch.queue === ORDER_IMPORT_QUEUE_NAME) {
      await consumeOrderImportBatch(batch.messages, deps);
      return;
    }

    if (batch.queue === ORDER_IMPORT_DLQ_NAME) {
      await consumeImportDeadLetterBatch(batch.messages, deps);
      return;
    }

    // A queue this Worker does not consume should not reach it. Retry rather
    // than silently drop the messages.
    console.error("queue_unexpected_name", { queue: batch.queue });
    batch.retryAll({ delaySeconds: 60 });
  },
} satisfies ExportedHandler<Env>;
