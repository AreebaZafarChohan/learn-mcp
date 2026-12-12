/**
 * Auth URL policy for Step 06.
 *
 * The same Worker is both the OAuth authorization server (`BETTER_AUTH_URL`)
 * and the MCP resource server (`MCP_RESOURCE_URL`). Those two URLs decide
 * where sign-in redirects and which audience a token is minted for, so a
 * misconfigured value is a security problem, not just a broken link. This
 * module resolves both URLs once, from explicit configuration, and fails
 * closed on anything it cannot prove safe.
 *
 * Local development over plain http on a loopback host is the one exception.
 * It requires `AUTH_ALLOW_LOOPBACK_URLS === "true"` *and* a request that
 * actually arrived on loopback *and* a configured host that is loopback. That
 * flag must never be set in production.
 */

/** Loopback hosts, in the exact form the WHATWG URL parser keeps them. */
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/i;

/** Explicit configuration the resolver reads. All values are optional so the
 *  same `Env` object can be passed once the Worker declares these variables. */
export type AuthEnv = {
  BETTER_AUTH_URL?: string;
  MCP_RESOURCE_URL?: string;
  AUTH_ALLOW_LOOPBACK_URLS?: string;
};

/** A configuration problem the operator must fix. Never a request error. */
export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigError";
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK.test(hostname);
}

/** Treat `undefined` and whitespace-only strings as "not configured", so a
 *  blank variable cannot silently stand in for a real URL. */
function configured(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value.trim() === "" ? undefined : value;
}

function parseRequestUrl(requestUrl: string | URL): URL {
  let url: URL;
  try {
    url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl);
  } catch {
    throw new AuthConfigError(
      "The incoming request URL is not a valid absolute URL.",
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuthConfigError(
      "The incoming request URL must use http or https.",
    );
  }

  return url;
}

function parseTrustedUrl(raw: string, name: string): URL {
  // Check the literal delimiters before parsing: `new URL("https://h/?")`
  // drops an empty query from `.search`, so only the raw text proves the
  // delimiter was there.
  if (raw.includes("?") || raw.includes("#")) {
    throw new AuthConfigError(
      `${name} must not include a query string or fragment.`,
    );
  }

  if (raw.includes("@")) {
    throw new AuthConfigError(`${name} must not include credentials.`);
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AuthConfigError(`${name} is not a valid absolute URL: ${raw}`);
  }

  // Belt and braces: the parser can expose userinfo even if the raw check
  // above somehow missed it.
  if (url.username !== "" || url.password !== "") {
    throw new AuthConfigError(`${name} must not include credentials.`);
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AuthConfigError(
      `${name} must use https, or http on loopback in local development.`,
    );
  }

  return url;
}

function assertAuthPath(url: URL, name: string): void {
  // The auth server serves its routes from the root of the Worker.
  if (url.pathname !== "/") {
    throw new AuthConfigError(
      `${name} must point at the server root, not "${url.pathname}".`,
    );
  }
}

function assertResourcePath(url: URL, name: string): void {
  // The MCP resource identifier is the streamable HTTP endpoint exactly.
  if (url.pathname !== "/mcp") {
    throw new AuthConfigError(
      `${name} must point at "/mcp", not "${url.pathname}".`,
    );
  }
}

/**
 * Enforce the transport rules for one configured URL.
 *
 * - https is always allowed.
 * - http is allowed only with the loopback flag, a loopback request and a
 *   loopback configured host.
 * - A loopback configured host is rejected unless the request itself arrived
 *   on loopback, because no other machine can reach it.
 */
function assertTransport(
  url: URL,
  name: string,
  requestIsLoopback: boolean,
  allowLoopback: boolean,
): void {
  const configuredIsLoopback = isLoopbackHostname(url.hostname);

  if (configuredIsLoopback && !requestIsLoopback) {
    throw new AuthConfigError(
      `${name} points at a loopback host (${url.hostname}) but the request ` +
        "did not arrive on loopback.",
    );
  }

  if (url.protocol === "http:") {
    if (!allowLoopback || !requestIsLoopback || !configuredIsLoopback) {
      throw new AuthConfigError(
        `${name} uses http. https is required unless ` +
          'AUTH_ALLOW_LOOPBACK_URLS is "true", the request arrived on ' +
          "loopback and the configured host is loopback.",
      );
    }
  }
}

/**
 * Resolve the auth server origin and MCP resource URL for one request.
 *
 * Both explicit URLs must be present together, or neither is (local
 * development fallback). Every URL is validated on its own before the two are
 * compared, so an error names the value that is wrong.
 */
export function resolveAuthUrls(
  env: AuthEnv,
  requestUrl: string | URL,
): { origin: string; resource: string } {
  const request = parseRequestUrl(requestUrl);
  const requestIsLoopback = isLoopbackHostname(request.hostname);
  const allowLoopback = env.AUTH_ALLOW_LOOPBACK_URLS === "true";

  const authRaw = configured(env.BETTER_AUTH_URL);
  const resourceRaw = configured(env.MCP_RESOURCE_URL);

  if (authRaw === undefined && resourceRaw === undefined) {
    if (!allowLoopback || !requestIsLoopback) {
      throw new AuthConfigError(
        "BETTER_AUTH_URL and MCP_RESOURCE_URL are required outside local " +
          "development. Set both, or develop locally with " +
          'AUTH_ALLOW_LOOPBACK_URLS="true" and a loopback request.',
      );
    }

    // The request already arrived on loopback, so it is the only origin that
    // can work; derive both values from it.
    return {
      origin: request.origin,
      resource: `${request.origin}/mcp`,
    };
  }

  if (authRaw === undefined || resourceRaw === undefined) {
    throw new AuthConfigError(
      "Set both BETTER_AUTH_URL and MCP_RESOURCE_URL, or neither for the " +
        "local development fallback.",
    );
  }

  const authUrl = parseTrustedUrl(authRaw, "BETTER_AUTH_URL");
  const resourceUrl = parseTrustedUrl(resourceRaw, "MCP_RESOURCE_URL");

  assertAuthPath(authUrl, "BETTER_AUTH_URL");
  assertResourcePath(resourceUrl, "MCP_RESOURCE_URL");

  assertTransport(authUrl, "BETTER_AUTH_URL", requestIsLoopback, allowLoopback);
  assertTransport(
    resourceUrl,
    "MCP_RESOURCE_URL",
    requestIsLoopback,
    allowLoopback,
  );

  if (authUrl.origin !== resourceUrl.origin) {
    throw new AuthConfigError(
      "BETTER_AUTH_URL and MCP_RESOURCE_URL must share one origin; got " +
        `"${authUrl.origin}" and "${resourceUrl.origin}".`,
    );
  }

  return {
    origin: authUrl.origin,
    resource: `${resourceUrl.origin}/mcp`,
  };
}
