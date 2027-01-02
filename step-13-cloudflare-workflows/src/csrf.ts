/**
 * CSRF synchronizer tokens for the two pages this Worker renders itself.
 *
 * The OAuth provider redirects the browser to our `/login` and `/consent`
 * pages. Those pages post the user's answer back, and the Worker forwards it to
 * the provider with the trusted `Origin` header. That makes the pages the one
 * place where a cross-site post could borrow the provider's trust, so the pages
 * need a CSRF defence of their own.
 *
 * The defence has two halves:
 *
 *   1. A browser-held secret in a `__Host-` cookie. Only the browser that
 *      loaded the page holds it, and no other site can set a `__Host-` cookie
 *      for this host.
 *   2. A single-use token, bound to that secret, the route and the signed OAuth
 *      query. The raw token is rendered only as a hidden form field; D1 stores
 *      only its hash.
 *
 * A hidden token alone is a bearer value: an attacker can request one for their
 * own transaction. The cookie secret is what proves the submission came from
 * the browser the page was rendered to. The D1 row is what makes it single-use
 * under concurrency.
 *
 * Nothing here accepts an `Origin: null` request on its own. The pages call
 * this module only after the origin policy has classified the request, and a
 * failed check is always a refusal: no provider call is made.
 */

/** The production browser-held secret cookie. Set over HTTPS only. */
export const CSRF_COOKIE_NAME = "__Host-stockroom_csrf";

/** The hidden form field that carries the raw single-use token. */
export const CSRF_TOKEN_FIELD = "csrf_token";

/**
 * How long a token (and a freshly issued cookie) stays valid. Short enough that
 * a leaked token is not useful for long, and no longer than the signed OAuth
 * query's own default lifetime (600 seconds).
 */
export const CSRF_TTL_SECONDS = 300;

const SECRET_BYTES = 32;
const TOKEN_BYTES = 32;

/** 32 random bytes, base64url encoded without padding, is exactly 43 chars. */
const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;

export type CsrfRoute = "login" | "consent" | "invitation" | "select-company";

/**
 * D1 schema for local tests and for reference.
 *
 * The production copy lives in `migrations/0002_csrf_tokens.sql`. Keep the two
 * in step. Only hashes and metadata are stored; a database dump cannot be
 * replayed as a token.
 */
export const CSRF_TABLE_SQL = `create table if not exists csrf_token (
  token_hash text not null primary key,
  secret_hash text not null,
  route text not null check (route in ('login', 'consent', 'invitation', 'select-company')),
  query_hash text not null,
  created_at integer not null,
  expires_at integer not null,
  consumed_at integer
)`;

export const CSRF_INDEX_SQL = `create index if not exists csrf_token_expires_at_idx on csrf_token (expires_at)`;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomBase64Url(size: number): string {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** SHA-256, base64url encoded. Used for token, secret and query bindings. */
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return toBase64Url(new Uint8Array(digest));
}

/** Splits a Cookie header into name/value pairs without decoding anything. */
function cookiePairs(header: string): Array<{ name: string; value: string }> {
  const pairs: Array<{ name: string; value: string }> = [];

  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (trimmed === "") continue;
    const equals = trimmed.indexOf("=");
    if (equals <= 0) continue;
    pairs.push({
      name: trimmed.slice(0, equals).trim(),
      value: trimmed.slice(equals + 1),
    });
  }

  return pairs;
}

/** One named cookie from the request, or null. The value is not decoded. */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (header === null) return null;
  return cookiePairs(header).find((pair) => pair.name === name)?.value ?? null;
}

/**
 * Removes one cookie from a Cookie header and leaves the rest untouched.
 * The CSRF cookie is ours, not the provider's, so it must not be forwarded.
 */
export function stripCookie(header: string | null, name: string): string | null {
  if (header === null) return null;

  const pairs = cookiePairs(header);
  if (!pairs.some((pair) => pair.name === name)) return header;

  const kept = pairs.filter((pair) => pair.name !== name);
  return kept.length === 0
    ? null
    : kept.map((pair) => `${pair.name}=${pair.value}`).join("; ");
}

/** The browser-held secret, only if it is exactly the shape we issue. */
export function readCsrfSecret(request: Request): string | null {
  const value = readCookie(request, CSRF_COOKIE_NAME);
  return value !== null && BASE64URL_43.test(value) ? value : null;
}

/** A fresh 256-bit browser-held secret. */
export function newCsrfSecret(): string {
  return randomBase64Url(SECRET_BYTES);
}

/**
 * The `Set-Cookie` value for the browser-held secret.
 *
 * `__Host-` requires `Secure`, `Path=/` and no `Domain`, so a sibling subdomain
 * cannot plant it. `HttpOnly` keeps it away from scripts; there are none on the
 * pages, and the server is the only reader.
 */
export function csrfCookie(secret: string): string {
  return (
    `${CSRF_COOKIE_NAME}=${secret}; Path=/; Secure; HttpOnly; ` +
    `SameSite=Lax; Max-Age=${CSRF_TTL_SECONDS}`
  );
}

/**
 * Issues one token for one rendered form and stores only its hash.
 *
 * The row is bound to the browser secret, the route and the exact signed OAuth
 * query, so a token from another browser, the other page or another transaction
 * cannot be reused here.
 */
export async function issueCsrfToken(
  db: D1Database,
  route: CsrfRoute,
  oauthQuery: string,
  secret: string,
): Promise<string> {
  const token = randomBase64Url(TOKEN_BYTES);
  const now = Math.floor(Date.now() / 1000);

  await db
    .prepare(
      `insert into csrf_token
         (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       values (?, ?, ?, ?, ?, ?, null)`,
    )
    .bind(
      await sha256(token),
      await sha256(secret),
      route,
      await sha256(oauthQuery),
      now,
      now + CSRF_TTL_SECONDS,
    )
    .run();

  return token;
}

/**
 * Consumes a token, atomically.
 *
 * One conditional `UPDATE` does every check: the token hash, the cookie secret,
 * the route, the OAuth transaction, expiry and "not already used". D1 reports
 * how many rows changed, so exactly one of two concurrent submissions can win.
 * A zero row count is a refusal; this is never a SELECT followed by a write.
 */
export async function verifyAndConsumeCsrfToken(
  db: D1Database,
  input: {
    route: CsrfRoute;
    oauthQuery: string;
    secret: string;
    token: string;
    nowSeconds?: number;
  },
): Promise<boolean> {
  if (!BASE64URL_43.test(input.secret) || !BASE64URL_43.test(input.token)) {
    return false;
  }

  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const result = await db
    .prepare(
      `update csrf_token
          set consumed_at = ?
        where token_hash = ?
          and secret_hash = ?
          and route = ?
          and query_hash = ?
          and consumed_at is null
          and expires_at > ?`,
    )
    .bind(
      now,
      await sha256(input.token),
      await sha256(input.secret),
      input.route,
      await sha256(input.oauthQuery),
      now,
    )
    .run();

  return result.meta.changes === 1;
}

/** Bounded, privacy-safe reasons a synchronizer-token check can fail. */
export type CsrfFailureReason =
  | "token_missing"
  | "cookie_missing"
  | "token_unknown_or_invalid"
  | "token_expired"
  | "token_already_consumed"
  | "transaction_mismatch"
  | "route_mismatch"
  | "secret_mismatch"
  | "storage_error"
  | "classification_inconclusive";

type CsrfTokenRow = {
  route: string;
  secret_hash: string;
  query_hash: string;
  expires_at: number;
  consumed_at: number | null;
};

/**
 * Explains why a consume failed, for bounded diagnostics only.
 *
 * `verifyAndConsumeCsrfToken` remains the only security decision: this runs
 * after it returned false, reads at most one row by primary key, and returns a
 * fixed category. It never returns hashes or any submitted value, and it never
 * changes a response.
 *
 * The read is a snapshot taken after the failed UPDATE. If a concurrent
 * request consumed the row in between, this reports `token_already_consumed`,
 * which is true but does not say who consumed it. The caller must treat the
 * category as a hint, never as a verdict.
 *
 * Precedence: missing input, then an unknown row, then consumed, expired,
 * route, transaction and secret mismatches, then inconclusive. A row can
 * violate several conditions at once (consumed and expired, for example);
 * only the first is reported.
 */
export async function classifyCsrfFailure(
  db: D1Database,
  input: {
    route: CsrfRoute;
    oauthQuery: string;
    secret: string | null;
    token: string;
    nowSeconds?: number;
  },
): Promise<CsrfFailureReason> {
  const token = input.token.trim();
  if (token === "") return "token_missing";

  // A malformed cookie is unusable, exactly as `readCsrfSecret` treats it.
  const secret = input.secret;
  if (secret === null || !BASE64URL_43.test(secret)) return "cookie_missing";

  try {
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    const row = await db
      .prepare(
        `select route, secret_hash, query_hash, expires_at, consumed_at
           from csrf_token
          where token_hash = ?
          limit 1`,
      )
      .bind(await sha256(token))
      .first<CsrfTokenRow>();

    if (row === null) return "token_unknown_or_invalid";
    if (row.consumed_at !== null) return "token_already_consumed";
    if (row.expires_at <= now) return "token_expired";
    if (row.route !== input.route) return "route_mismatch";
    if (row.query_hash !== (await sha256(input.oauthQuery))) {
      return "transaction_mismatch";
    }
    if (row.secret_hash !== (await sha256(secret))) return "secret_mismatch";
    return "classification_inconclusive";
  } catch {
    // A storage failure is a diagnostic outcome, never an accepted request.
    return "storage_error";
  }
}

/**
 * Better Auth routes a browser can call directly, bypassing our pages.
 *
 * These are the state-changing endpoints that can create or end a session or
 * record consent. The end-session confirmation POST deletes the session, so it
 * is guarded like the rest; GET navigation to `/oauth2/end-session` is not,
 * because the guard only applies to state-changing methods. Server-to-server
 * OAuth endpoints (`/oauth2/token`, `/oauth2/register`, introspection,
 * revocation, JWKS and discovery) are deliberately not in this list: they
 * legitimately have no browser Origin.
 */
const DIRECT_BROWSER_AUTH_PATHS = [
  /^\/sign-in\//,
  /^\/sign-up\//,
  /^\/oauth2\/authorize$/,
  /^\/oauth2\/continue$/,
  /^\/oauth2\/consent$/,
  /^\/oauth2\/end-session$/,
  /^\/oauth2\/end-session\/confirm$/,
  // Better Auth SSO provider administration. External IdP callbacks are not
  // listed: SAML/OIDC callbacks arrive from the identity provider, not from
  // a Stockroom-rendered form posting with a trusted Origin.
  /^\/sso\/register$/,
  /^\/sso\/update-provider$/,
  /^\/sso\/delete-provider$/,
  /^\/sso\/request-domain-verification$/,
  /^\/sso\/verify-domain$/,
];

export function isDirectBrowserAuthPath(pathname: string): boolean {
  return DIRECT_BROWSER_AUTH_PATHS.some((pattern) => pattern.test(pathname));
}

/** True only for an Origin that parses and exactly matches the trusted one. */
export function hasTrustedOrigin(
  request: Request,
  trustedOrigin: string,
): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  try {
    return new URL(origin).origin === trustedOrigin;
  } catch {
    return false;
  }
}

/**
 * Deletes expired CSRF tokens in bounded batches, oldest expiry first.
 *
 * A token is usable while `expires_at > now`, so anything at or before `now`
 * can never be consumed again and deleting it is safe. Consumed rows are simply
 * garbage like any other expired row. The batch limit keeps a large backlog
 * from becoming one unbounded operation; the next scheduled run picks up the
 * remainder. Only the `csrf_token` table is touched.
 */
export async function cleanupExpiredCsrfTokens(
  db: D1Database,
  nowSeconds: number = Math.floor(Date.now() / 1000),
  batchLimit: number = 100,
): Promise<number> {
  const expired = (
    await db
      .prepare(
        `select token_hash from csrf_token
          where expires_at <= ?
          order by expires_at
          limit ?`,
      )
      .bind(nowSeconds, batchLimit)
      .all()
  ) as { results: Array<{ token_hash: string }> };

  const hashes = (expired.results ?? []).map((row) => row.token_hash);
  if (hashes.length === 0) return 0;

  const result = await db
    .prepare(
      `delete from csrf_token
       where token_hash in (${hashes.map(() => "?").join(",")})`,
    )
    .bind(...hashes)
    .run();

  return result.meta.changes ?? 0;
}
