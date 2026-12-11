import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler, type StatelessMcpHandler } from "agents/mcp/server";
import { IdentityError, tenantFromAuthInfo, tenantKey } from "./identity";
import { bindHandlerFactory, tenantHandler } from "./notifications";
import { MCP_PATH } from "./routing";
import { createServer } from "./server";

/**
 * The MCP server, one handler per verified tenant.
 *
 * A handler is safe to share between requests because it keeps no per-request
 * state: for every request it calls `createServer`, which builds a fresh MCP
 * server, reads the tenant from that request's verified `authInfo`, and
 * registers the tools again.
 *
 * It is *not* safe to share between tenants. Each handler owns the
 * `subscriptions/listen` bus for the streams it serves, so a shared handler
 * would let one company's notification reach another company's open stream.
 * The registry in `notifications.ts` therefore builds one handler per company
 * and user and keys it with the proven tenant.
 *
 * `fetchMcp` is the only way in. It reads the tenant from `authInfo` (which
 * `mcp-auth.ts` attaches only after the token and membership were verified),
 * so a request without that context is refused before a handler is chosen and
 * can never inherit a previous request's tenant.
 *
 * The deployed Worker never routes to this module from `fetch` while `/mcp` is
 * closed, so exporting it does not widen the network surface.
 */

bindHandlerFactory(() =>
  createMcpHandler((ctx) => createServer(ctx), { route: MCP_PATH }),
);

/** Serves one request as the tenant proven in `authInfo`. */
export function fetchMcp(
  request: Request,
  authInfo: AuthInfo | undefined,
): Promise<Response> {
  if (authInfo === undefined) {
    throw new IdentityError(
      "missing_identity",
      "No verified tenant context was attached to this request.",
    );
  }

  const tenant = tenantFromAuthInfo(authInfo);
  const handler: StatelessMcpHandler = tenantHandler(tenantKey(tenant));
  return handler.fetch(request, { authInfo });
}
