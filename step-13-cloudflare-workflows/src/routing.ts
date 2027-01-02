/**
 * The Worker's route table.
 *
 * One Worker serves two different things: the MCP resource endpoint and the
 * OAuth authorization server. Keeping the paths in one place makes it obvious
 * which requests reach which handler, and lets the MCP endpoint be closed
 * without touching the authorization server.
 *
 * Step 04 added authorization, and step 05 keeps it. The MCP path is served by
 * the protected handler in `./mcp-auth`, which verifies the bearer token and
 * proves the tenant before any MCP server is built, so an unauthenticated
 * caller cannot reach a tool.
 */

/** The MCP resource identifier. `MCP_RESOURCE_URL` must point here exactly. */
export const MCP_PATH = "/mcp";

/** The pages this Worker renders itself, outside Better Auth's router. */
export const LOGIN_PATH = "/login";
export const CONSENT_PATH = "/consent";
export const INVITATION_PATH = "/invitation";
export const SELECT_COMPANY_PATH = "/select-company";

/** What the Worker should do with one request path. */
export type Route =
  /** Served by the protected MCP handler in `./mcp-auth`. */
  | { kind: "mcp" }
  /** The sign-in page this Worker renders itself. */
  | { kind: "login" }
  /** The consent page this Worker renders itself. */
  | { kind: "consent" }
  /** The company-invitation acceptance page this Worker renders itself. */
  | { kind: "invitation" }
  /** The post-login company selection page this Worker renders itself. */
  | { kind: "select-company" }
  /** Better Auth's own routes, including OAuth and discovery. */
  | { kind: "auth" };

/**
 * Decides which handler owns a request path.
 *
 * The two pages are listed because they are ours to render: the provider only
 * redirects to them. Everything else that is not the MCP endpoint belongs to
 * the authorization server: its OAuth endpoints, its metadata documents and its
 * session endpoints all live on the same Worker. Matching on the MCP path alone
 * (rather than listing every auth path) means a route added by a Better Auth
 * plugin is reachable without editing this table, and nothing can silently fall
 * outside every handler.
 */
export function routeFor(pathname: string): Route {
  if (pathname === MCP_PATH) return { kind: "mcp" };
  if (pathname === LOGIN_PATH) return { kind: "login" };
  if (pathname === CONSENT_PATH) return { kind: "consent" };
  if (pathname === INVITATION_PATH) return { kind: "invitation" };
  if (pathname === SELECT_COMPANY_PATH) return { kind: "select-company" };
  return { kind: "auth" };
}
