/**
 * The two pages the OAuth flow hands the browser to.
 *
 * The provider does not render HTML: it validates the authorization request,
 * then redirects to `loginPage` or `consentPage` with the signed request in the
 * query string. These handlers serve those pages and post the user's answer
 * back to the provider.
 *
 * The signed query is the provider's proof that the request really came from
 * it, so the pages refuse to render anything unless the signature verifies.
 * Posts forward the original `oauth_query` unchanged: the provider checks the
 * signature again itself, and only it can turn consent into an authorization
 * code. The pages never read a redirect target from the query, so they cannot
 * be used as an open redirect.
 */

import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { Auth, AuthBindings } from "./auth";
import { requireAuthSecret } from "./auth";
import { resolveAuthUrls } from "./auth-config";
import {
  classifyCsrfFailure,
  CSRF_COOKIE_NAME,
  CSRF_TOKEN_FIELD,
  csrfCookie,
  issueCsrfToken,
  newCsrfSecret,
  readCsrfSecret,
  stripCookie,
  verifyAndConsumeCsrfToken,
  type CsrfFailureReason,
  type CsrfRoute,
} from "./csrf";
import { CONSENT_PATH, INVITATION_PATH, LOGIN_PATH, SELECT_COMPANY_PATH } from "./routing";
import { isUniqueViolation } from "./invitations";
import { parseSsoTrustedOrigins } from "./sso";
import {
  hashOAuthQuery,
  saveCompanySelection,
  selectionExpiresAt,
} from "./oauth-company-selection";
import { findMembership, listMemberships } from "./auth";

/** What the authorizing app is asking for, in words a person can decide on. */
const SCOPE_LABELS: Record<string, string> = {
  openid: "Confirm who you are",
  profile: "Read your name and profile",
  email: "Read your email address",
};

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  // No scripts are needed, and none are allowed: everything the page shows is
  // escaped server-side. Forms post to this Worker; `page()` adds only the
  // verified client callback's origin for OAuth redirects after submission.
  "content-security-policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
} as const;

const STYLE = `
  :root { color-scheme: light dark; }
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: #f6f7f9; color: #16181d; }
  main { max-width: 24rem; margin: 4rem auto; padding: 2rem; background: #fff; border: 1px solid #dfe3e8; border-radius: 12px; }
  h1 { margin: 0 0 .25rem; font-size: 1.375rem; }
  p { margin: .5rem 0 1.25rem; }
  label { display: block; margin: .75rem 0 .25rem; font-weight: 600; font-size: .875rem; }
  input { width: 100%; box-sizing: border-box; padding: .6rem .7rem; font: inherit; border: 1px solid #b9c1cb; border-radius: 8px; }
  button { width: 100%; margin-top: 1rem; padding: .7rem 1rem; font: inherit; font-weight: 600; border: 0; border-radius: 8px; background: #1c4ed8; color: #fff; cursor: pointer; }
  button.secondary { background: #eef1f5; color: #16181d; }
  .error { padding: .6rem .75rem; border-radius: 8px; background: #fdecec; color: #8a1c1c; }
  .muted { color: #5a6270; font-size: .875rem; }
  .divider { margin: 1.75rem 0 0; border-top: 1px solid #dfe3e8; }
  ul { margin: .5rem 0 0; padding-left: 1.25rem; }
  @media (prefers-color-scheme: dark) {
    body { background: #101216; color: #e8eaed; }
    main { background: #171a20; border-color: #2b3038; }
    input { background: #101216; color: inherit; border-color: #3a414b; }
    button.secondary { background: #232831; color: #e8eaed; }
    .error { background: #3a1c1c; color: #ffd7d7; }
    .muted { color: #a3aab5; }
    .divider { border-color: #2b3038; }
  }
`;

/** Escapes text for HTML text and attribute positions. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Loopback hosts on which plain HTTP callbacks are permitted. */
const LOOPBACK_CALLBACK_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * The extra `form-action` source a verified OAuth transaction needs: its client
 * callback's origin. The signed query is checked by the provider before this
 * page is rendered. Only an `https:` target, or plain HTTP on a loopback host,
 * can add a source; malformed and unsafe targets add none. `safeRedirect()`
 * remains the separate check on what the provider actually returns.
 */
function formActionSourcesFor(oauthQuery: string): string[] {
  const raw = new URLSearchParams(oauthQuery).get("redirect_uri");
  if (raw === null || raw === "") return [];

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return [];
  }

  if (target.protocol === "https:") return [target.origin];
  if (
    target.protocol === "http:" &&
    LOOPBACK_CALLBACK_HOSTS.includes(target.hostname)
  ) {
    return [target.origin];
  }
  return [];
}

function page(
  status: number,
  title: string,
  body: string,
  setCookies: readonly string[] = [],
  formActionSources: readonly string[] = [],
): Response {
  const headers = new Headers({ ...PAGE_HEADERS });
  if (formActionSources.length > 0) {
    headers.set(
      "content-security-policy",
      PAGE_HEADERS["content-security-policy"].replace(
        "form-action 'self'",
        `form-action 'self' ${formActionSources.join(" ")}`,
      ),
    );
  }
  for (const cookie of setCookies) headers.append("set-cookie", cookie);

  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · Stockroom</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`,
    { status, headers },
  );
}

/**
 * A dead-end page for a link the Worker will not act on.
 *
 * The message never repeats the rejected query, so a crafted link cannot be
 * reflected back and read as this server's own text.
 */
function deadEnd(description: string): Response {
  return page(
    400,
    "This link cannot be used",
    `<h1>This link cannot be used</h1>
<p class="muted">${escapeHtml(description)}</p>
<p class="muted">Return to the app you were connecting and start again.</p>`,
  );
}

function methodNotAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { allow } });
}

type OriginState = "missing" | "present_valid" | "present_invalid";
type FetchSiteState =
  | "same-origin"
  | "cross-site"
  | "same-site"
  | "none"
  | "other"
  | "missing";
type FetchModeState =
  | "navigate"
  | "same-origin"
  | "cors"
  | "no-cors"
  | "websocket"
  | "other"
  | "missing";
type FetchDestState =
  | "document"
  | "empty"
  | "iframe"
  | "frame"
  | "object"
  | "embed"
  | "other"
  | "missing";
type FetchUserState = "present" | "absent";
type ContentTypeState =
  | "form_urlencoded"
  | "multipart"
  | "other"
  | "missing";

function classifyOrigin(
  origin: string | null,
  trustedOrigin: string,
): OriginState {
  if (origin === null) return "missing";
  try {
    return new URL(origin).origin === trustedOrigin
      ? "present_valid"
      : "present_invalid";
  } catch {
    return "present_invalid";
  }
}

function classifyFetchSite(value: string | null): FetchSiteState {
  if (value === null) return "missing";
  switch (value) {
    case "same-origin":
    case "cross-site":
    case "same-site":
    case "none":
      return value;
    default:
      return "other";
  }
}

/**
 * Fetch Metadata and body-type headers reduced to fixed diagnostic buckets.
 *
 * These values describe the request shape only. They are never used to accept
 * or refuse a post: `classifyFormOrigin` is the only CSRF decision, so an
 * unexpected or missing header here cannot weaken it.
 */
function classifyFetchMode(value: string | null): FetchModeState {
  if (value === null) return "missing";
  const mode = value.trim().toLowerCase();
  switch (mode) {
    case "navigate":
    case "same-origin":
    case "cors":
    case "no-cors":
    case "websocket":
      return mode;
    default:
      return "other";
  }
}

function classifyFetchDest(value: string | null): FetchDestState {
  if (value === null) return "missing";
  const dest = value.trim().toLowerCase();
  switch (dest) {
    case "document":
    case "empty":
    case "iframe":
    case "frame":
    case "object":
    case "embed":
      return dest;
    default:
      return "other";
  }
}

function classifyFetchUser(value: string | null): FetchUserState {
  // Only presence is recorded; the raw value is never logged.
  return value === null || value.trim() === "" ? "absent" : "present";
}

function classifyContentType(value: string | null): ContentTypeState {
  if (value === null) return "missing";
  // Media types are case-insensitive and parameters (such as a multipart
  // boundary) do not change the type, so both are ignored.
  const mediaType = value.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  switch (mediaType) {
    case "application/x-www-form-urlencoded":
      return "form_urlencoded";
    case "multipart/form-data":
      return "multipart";
    default:
      return "other";
  }
}

function hasCookieHeader(request: Request): boolean {
  // Boolean only: cookie names and values never reach the log.
  const cookie = request.headers.get("cookie");
  return cookie !== null && cookie.trim() !== "";
}

type FormOriginState = "trusted" | "opaque" | "missing" | "invalid";

/**
 * Classifies the Origin of a form post under the policy the pages enforce.
 *
 * - `trusted`: Origin parses and exactly equals the configured origin.
 * - `opaque`: the literal `Origin: null` of an opaque-origin document. This is
 *   the Claude webview case, and it is allowed only after the synchronizer
 *   token verifies.
 * - `missing`: no Origin at all. Browsers send Origin on a form post, so a
 *   request without one did not come from a page this Worker rendered.
 * - `invalid`: malformed, or a different origin. Always refused.
 *
 * `trustedOrigin` comes from the configured `BETTER_AUTH_URL`, never from the
 * request. A request's own URL/Host proves nothing: an attacker can reach this
 * Worker through any host name that resolves to it.
 *
 * Fetch Metadata headers are diagnostic only. They never decide this check.
 */
export function classifyFormOrigin(
  request: Request,
  trustedOrigin: string,
): FormOriginState {
  const origin = request.headers.get("origin");
  if (origin === null) return "missing";
  if (origin === "null") return "opaque";

  try {
    return new URL(origin).origin === trustedOrigin ? "trusted" : "invalid";
  } catch {
    return "invalid";
  }
}

/**
 * The browser-held secret for this request, and the `Set-Cookie` that keeps it
 * alive. An existing valid secret is reused, not rotated, so two tabs share one
 * browser identity; a fresh one is minted only when the cookie is absent or not
 * the shape this module issues.
 */
function csrfSecretFor(request: Request): {
  secret: string;
  setCookie: string;
} {
  const existing = readCsrfSecret(request);
  const secret = existing ?? newCsrfSecret();
  return { secret, setCookie: csrfCookie(secret) };
}

function logCsrfFormPostRefused(
  route: CsrfRoute,
  request: Request,
  trustedOrigin: string,
  csrfFailure?: CsrfFailureReason,
): void {
  // Bounded categories only. Never log raw Origin, Fetch Metadata headers,
  // Content-Type, Cookie, URL/query, form fields, OAuth params, tokens,
  // secrets, email/IP/user IDs.
  const originHeader = request.headers.get("origin");
  let originParse: "not_applicable" | "failed" | "ok";
  let originParsedOrigin: string | null = null;
  let originValueKind: "missing" | "opaque_null" | "unparseable_other" | "parseable";
  if (originHeader === null) {
    originParse = "not_applicable";
    originValueKind = "missing";
  } else if (originHeader === "null") {
    originParse = "failed";
    originValueKind = "opaque_null";
  } else {
    try {
      originParsedOrigin = new URL(originHeader).origin;
      originParse = "ok";
      originValueKind = "parseable";
    } catch {
      originParse = "failed";
      originValueKind = "unparseable_other";
    }
  }

  let requestUrlOrigin: string | null = null;
  try {
    requestUrlOrigin = new URL(request.url).origin;
  } catch {
    requestUrlOrigin = null;
  }

  const originMatchesRequestUrl =
    originParse !== "ok"
      ? null
      : originParsedOrigin === requestUrlOrigin;
  const requestUrlMatchesConfiguredOrigin =
    requestUrlOrigin === null ? null : requestUrlOrigin === trustedOrigin;

  console.warn("csrf_form_post_refused", {
    event: "csrf_form_post_refused",
    route,
    origin_state: classifyOrigin(request.headers.get("origin"), trustedOrigin),
    fetch_site_state: classifyFetchSite(request.headers.get("sec-fetch-site")),
    origin_parse: originParse,
    origin_matches_request_url: originMatchesRequestUrl,
    request_url_matches_configured_origin: requestUrlMatchesConfiguredOrigin,
    origin_value_kind: originValueKind,
    sec_fetch_mode: classifyFetchMode(request.headers.get("sec-fetch-mode")),
    sec_fetch_dest: classifyFetchDest(request.headers.get("sec-fetch-dest")),
    sec_fetch_user: classifyFetchUser(request.headers.get("sec-fetch-user")),
    content_type: classifyContentType(request.headers.get("content-type")),
    cookie_present: hasCookieHeader(request),
    ...(csrfFailure === undefined ? {} : { csrf_failure_reason: csrfFailure }),
  });
}

/**
 * Refuses a form post that did not prove it came from the page this Worker
 * rendered.
 *
 * Deliberately says nothing about which check failed: whether a token, cookie,
 * account or session exists is not the caller's business. It also names no
 * page, because the same refusal serves the sign-in and consent forms.
 */
function refusedPost(): Response {
  return page(
    403,
    "Request refused",
    `<h1>Request refused</h1>
<p class="muted">This form could not be verified. It may have expired or already been submitted. Return to the app you were connecting and start the authorization attempt again.</p>`,
  );
}

/** Reads one form field as a trimmed string. */
function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Sends one request to the authorization server and returns its response.
 *
 * The browser's cookie and client-address headers travel with it, so the
 * provider can associate the request with the signed-in session and rate-limit
 * by the real caller rather than by this Worker.
 */
function toAuth(
  auth: Auth,
  request: Request,
  path: string,
  body: Record<string, unknown>,
  trustedOrigin: string,
): Promise<Response> {
  const headers = new Headers({
    "content-type": "application/json",
    accept: "application/json",
    // The provider checks this against its configured origin, so it must be
    // the trusted origin, not one derived from the request's host header.
    origin: trustedOrigin,
  });

  for (const name of ["cookie", "user-agent", "cf-connecting-ip", "x-forwarded-for"]) {
    const value =
      name === "cookie"
        ? stripCookie(request.headers.get(name), CSRF_COOKIE_NAME)
        : request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }

  return auth.handler(
    new Request(new URL(path, trustedOrigin), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

/**
 * Copies the cookies an auth response set onto a page response.
 *
 * `getSetCookie()` is the only API that keeps several cookies apart; joining
 * them through `get("set-cookie")` would split on the wrong commas.
 */
function relayCookies(source: Response, target: Headers): void {
  const cookies = (
    source.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie?.();
  for (const cookie of cookies ?? []) target.append("set-cookie", cookie);
}

/**
 * Resolves a provider-supplied next URL, allowing only a same-origin path or an
 * https URL (http only on loopback, for local clients). Anything else is
 * refused rather than followed.
 */
export function safeRedirect(value: string, origin: string): string | null {
  // The provider always returns an absolute URL or a path. A protocol-relative
  // value (`//host/path`) is an absolute URL in disguise, so it is refused
  // rather than silently resolved against this Worker's scheme.
  if (value.startsWith("//") || value.startsWith("\\\\")) return null;

  let target: URL;
  try {
    target = new URL(value, origin);
  } catch {
    return null;
  }

  if (target.protocol === "https:") return target.toString();
  if (
    target.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
  ) {
    return target.toString();
  }
  if (target.origin === origin) return target.toString();
  return null;
}

/** A 303 that sends the browser to `next` and carries any new cookies. */
function redirect(next: string, source: Response): Response {
  const headers = new Headers({ location: next, "cache-control": "no-store" });
  relayCookies(source, headers);
  return new Response(null, { status: 303, headers });
}

/** Bounded categories for where a page redirect sends the browser. */
export type RedirectKind =
  | "client_redirect"
  | "same_origin_prompt"
  | "error_or_dead_end"
  | "redirect_unclassified";

/**
 * Classifies a redirect target without keeping it.
 *
 * The provider's URL is either another prompt page on this origin or a return
 * to the client, which may carry an error. The category is all the log needs:
 * the URL itself can contain an authorization code or the signed OAuth query.
 * An unparseable target cannot happen after `safeRedirect`, but is classified
 * rather than assumed.
 */
export function classifyRedirectTarget(
  target: string,
  origin: string,
): RedirectKind {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return "redirect_unclassified";
  }
  if (url.searchParams.has("error")) return "error_or_dead_end";
  return url.origin === origin ? "same_origin_prompt" : "client_redirect";
}

/** Logs only the bounded category, never the target URL or its query. */
function logPageRedirect(
  route: "login" | "consent" | "select-company",
  target: string,
  origin: string,
): void {
  console.log("oauth_page_redirect", {
    event: "oauth_page_redirect",
    route,
    redirect_kind: classifyRedirectTarget(target, origin),
  });
}

/** Turns a provider error body into a short sentence for the page. */
function authErrorMessage(body: unknown): string {
  if (typeof body !== "object" || body === null) {
    return "That did not work. Check your details and try again.";
  }
  const record = body as Record<string, unknown>;
  const code = typeof record.code === "string" ? record.code : undefined;
  const message =
    typeof record.message === "string"
      ? record.message
      : typeof record.error_description === "string"
        ? record.error_description
        : undefined;

  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password do not match an account.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with that email already exists. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Choose a password with at least 8 characters.";
    case "INVALID_EMAIL":
      return "Enter a valid email address.";
    case "EMAIL_NOT_VERIFIED":
      return "Verify your email address before signing in.";
  }

  return message === undefined || message === ""
    ? "That did not work. Check your details and try again."
    : message;
}

/** Renders the sign-in / create-account page. */
function loginHtml(options: {
  oauthQuery: string;
  email: string;
  name: string;
  csrfToken: string;
  error?: string;
}): string {
  const query = escapeHtml(options.oauthQuery);
  const csrf = escapeHtml(options.csrfToken);
  const error =
    options.error === undefined
      ? ""
      : `<p class="error" role="alert">${escapeHtml(options.error)}</p>`;

  return `<h1>Sign in to Stockroom</h1>
<p class="muted">The app you are connecting needs you to sign in first.</p>
${error}
<form method="post" action="${LOGIN_PATH}">
  <input type="hidden" name="oauth_query" value="${query}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${csrf}">
  <input type="hidden" name="mode" value="signin">
  <label for="signin-email">Email</label>
  <input id="signin-email" name="email" type="email" autocomplete="username" required value="${escapeHtml(options.email)}">
  <label for="signin-password">Password</label>
  <input id="signin-password" name="password" type="password" autocomplete="current-password" required minlength="8">
  <button type="submit">Sign in</button>
</form>
<hr class="divider">
<h2 style="font-size:1rem;margin:1.25rem 0 .25rem">New to Stockroom?</h2>
<p class="muted">Create an account to continue.</p>
<form method="post" action="${LOGIN_PATH}">
  <input type="hidden" name="oauth_query" value="${query}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${csrf}">
  <input type="hidden" name="mode" value="signup">
  <label for="signup-name">Name</label>
  <input id="signup-name" name="name" type="text" autocomplete="name" required value="${escapeHtml(options.name)}">
  <label for="signup-email">Email</label>
  <input id="signup-email" name="email" type="email" autocomplete="email" required value="${escapeHtml(options.email)}">
  <label for="signup-password">Password</label>
  <input id="signup-password" name="password" type="password" autocomplete="new-password" required minlength="8">
  <button type="submit" class="secondary">Create account</button>
</form>
<hr class="divider">
<h2 style="font-size:1rem;margin:1.25rem 0 .25rem">Sign in with your company</h2>
<p class="muted">Use the email address for your verified company account.</p>
<form method="post" action="${LOGIN_PATH}">
  <input type="hidden" name="oauth_query" value="${query}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${csrf}">
  <input type="hidden" name="mode" value="sso">
  <label for="sso-email">Work email</label>
  <input id="sso-email" name="email" type="email" autocomplete="email" required value="${escapeHtml(options.email)}">
  <button type="submit" class="secondary">Sign in with your company</button>
</form>`;
}

/** Renders the consent page for the scopes in the signed request. */
function consentHtml(
  oauthQuery: string,
  clientId: string,
  scopes: string[],
  csrfToken: string,
): string {
  const items = scopes
    .map(
      (scope) =>
        `<li>${escapeHtml(SCOPE_LABELS[scope] ?? `Use the "${scope}" permission`)}</li>`,
    )
    .join("\n");

  return `<h1>Authorize access</h1>
<p class="muted">An app is asking to use your Stockroom account.</p>
<p class="muted">Client: <code>${escapeHtml(clientId)}</code></p>
<ul>
${items}
</ul>
<form method="post" action="${CONSENT_PATH}">
  <input type="hidden" name="oauth_query" value="${escapeHtml(oauthQuery)}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${escapeHtml(csrfToken)}">
  <button type="submit" name="decision" value="allow">Allow</button>
  <button type="submit" name="decision" value="deny" class="secondary">Deny</button>
</form>
<p class="muted" style="margin-top:1rem">Denying sends the app an error and grants it nothing.</p>`;
}

type LoginFields = {
  oauthQuery: string;
  email: string;
  name: string;
  error?: string;
};

/**
 * Renders the sign-in page with a fresh one-time token and refreshes the
 * browser-held secret cookie. Used for the first render and for error
 * re-renders, so a corrected password always posts a fresh, unconsumed token.
 */
async function renderLogin(
  env: AuthBindings,
  request: Request,
  fields: LoginFields,
  status = 200,
): Promise<Response> {
  const { secret, setCookie } = csrfSecretFor(request);
  const csrfToken = await issueCsrfToken(
    env.AUTH_DB,
    "login",
    fields.oauthQuery,
    secret,
  );

  return page(
    status,
    "Sign in",
    loginHtml({ ...fields, csrfToken }),
    [setCookie],
    [
      ...formActionSourcesFor(fields.oauthQuery),
      ...parseSsoTrustedOrigins(env.SSO_TRUSTED_ORIGINS),
    ],
  );
}

/** Renders the consent page with a fresh one-time token and its cookie. */
async function renderConsent(
  env: AuthBindings,
  request: Request,
  oauthQuery: string,
  clientId: string,
  scopes: string[],
  status = 200,
): Promise<Response> {
  const { secret, setCookie } = csrfSecretFor(request);
  const csrfToken = await issueCsrfToken(
    env.AUTH_DB,
    "consent",
    oauthQuery,
    secret,
  );

  return page(
    status,
    "Authorize access",
    consentHtml(oauthQuery, clientId, scopes, csrfToken),
    [setCookie],
    formActionSourcesFor(oauthQuery),
  );
}

/**
 * Handles `/login` (GET renders, POST signs in or creates the account).
 *
 * Both posts go to the provider's own sign-in endpoints with the signed query,
 * so the provider resumes the authorization request itself: it is the only
 * component that knows whether the browser still needs consent.
 */
export async function handleLoginPage(
  env: AuthBindings,
  auth: Auth,
  request: Request,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return methodNotAllowed("GET, POST");
  }

  const authSecret = requireAuthSecret(env);
  const url = new URL(request.url);
  // The one origin this deployment signs for. Pages never trust the request's
  // own host to decide whether a form post is same-origin.
  const { origin } = resolveAuthUrls(env, request.url);

  if (request.method === "GET") {
    const oauthQuery = url.search.slice(1);
    if (!(await verifyOAuthQueryParams(oauthQuery, authSecret))) {
      return deadEnd(
        "Sign-in links are signed and expire. This one is not valid.",
      );
    }
    return renderLogin(env, request, { oauthQuery, email: "", name: "" });
  }

  const originState = classifyFormOrigin(request, origin);
  if (originState === "missing" || originState === "invalid") {
    logCsrfFormPostRefused("login", request, origin);
    return refusedPost();
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return deadEnd("The sign-in form could not be read.");
  }

  const oauthQuery = field(form, "oauth_query");
  if (!(await verifyOAuthQueryParams(oauthQuery, authSecret))) {
    return deadEnd(
      "Sign-in links are signed and expire. This one is not valid.",
    );
  }

  // An opaque Origin is accepted only with a synchronizer token that proves
  // the posting browser also loaded this page for this exact transaction.
  if (originState === "opaque") {
    const csrfSecret = readCsrfSecret(request);
    const csrfToken = field(form, CSRF_TOKEN_FIELD);
    const verified =
      csrfSecret !== null &&
      (await verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "login",
        oauthQuery,
        secret: csrfSecret,
        token: csrfToken,
      }));

    if (!verified) {
      logCsrfFormPostRefused(
        "login",
        request,
        origin,
        await classifyCsrfFailure(env.AUTH_DB, {
          route: "login",
          oauthQuery,
          secret: csrfSecret,
          token: csrfToken,
        }),
      );
      return refusedPost();
    }
  }

  const mode = field(form, "mode");
  const email = field(form, "email");
  const password = field(form, "password");
  const name = field(form, "name");

  let response: Response;

  if (mode === "sso") {
    if (email === "") {
      return renderLogin(
        env,
        request,
        {
          oauthQuery,
          email,
          name,
          error: "Enter your verified company email address.",
        },
        400,
      );
    }

    response = await toAuth(
      auth,
      request,
      "/sign-in/sso",
      {
        email,
        callbackURL: LOGIN_PATH,
        errorCallbackURL: LOGIN_PATH,
        oauth_query: oauthQuery,
      },
      origin,
    );
  } else {
    if (email === "" || password === "") {
      return renderLogin(
        env,
        request,
        {
          oauthQuery,
          email,
          name,
          error: "Enter your email address and password.",
        },
        400,
      );
    }

    response =
      mode === "signup"
        ? await toAuth(
            auth,
            request,
            "/sign-up/email",
            {
              name: name === "" ? email : name,
              email,
              password,
              oauth_query: oauthQuery,
            },
            origin,
          )
        : await toAuth(
            auth,
            request,
            "/sign-in/email",
            { email, password, oauth_query: oauthQuery },
            origin,
          );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  const next =
    typeof body === "object" && body !== null
      ? (body as { url?: unknown }).url
      : undefined;
  const target =
    isString(next) && next !== ""
      ? safeRedirect(next, origin)
      : null;

  if (response.ok && target !== null) {
    logPageRedirect("login", target, origin);
    return redirect(target, response);
  }

  // Too many attempts from this address: say so and let the browser wait,
  // instead of disguising it as a wrong password.
  if (response.status === 429) {
    return page(
      429,
      "Too many attempts",
      `<h1>Too many attempts</h1>
<p class="muted">Wait a minute, then try again.</p>`,
    );
  }

  // The provider said no. Show why, and keep the email and name so the person
  // can correct the typo without retyping everything.
  return renderLogin(
    env,
    request,
    {
      oauthQuery,
      email,
      name,
      error:
        target === null && response.ok
          ? "Sign-in succeeded but returned no next step. Start again from the app."
          : authErrorMessage(body),
    },
    400,
  );
}

/**
 * Handles `/consent` (GET renders, POST records the decision).
 *
 * The decision goes to the provider, which re-verifies the signed query and
 * the session before issuing a code, so a page that was left open cannot grant
 * access after the user has signed out.
 */
export async function handleConsentPage(
  env: AuthBindings,
  auth: Auth,
  request: Request,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return methodNotAllowed("GET, POST");
  }

  const authSecret = requireAuthSecret(env);
  const url = new URL(request.url);
  const { origin } = resolveAuthUrls(env, request.url);

  if (request.method === "GET") {
    const oauthQuery = url.search.slice(1);
    if (!(await verifyOAuthQueryParams(oauthQuery, authSecret))) {
      return deadEnd(
        "Consent links are signed and expire. This one is not valid.",
      );
    }

    const query = new URLSearchParams(oauthQuery);
    const scopes = (query.get("scope") ?? "").split(" ").filter(Boolean);
    const clientId = query.get("client_id") ?? "unknown client";

    return renderConsent(env, request, oauthQuery, clientId, scopes);
  }

  const originState = classifyFormOrigin(request, origin);
  if (originState === "missing" || originState === "invalid") {
    logCsrfFormPostRefused("consent", request, origin);
    return refusedPost();
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return deadEnd("The consent form could not be read.");
  }

  const submitted = field(form, "oauth_query");
  if (!(await verifyOAuthQueryParams(submitted, authSecret))) {
    return deadEnd(
      "Consent links are signed and expire. This one is not valid.",
    );
  }

  if (originState === "opaque") {
    const csrfSecret = readCsrfSecret(request);
    const csrfToken = field(form, CSRF_TOKEN_FIELD);
    const verified =
      csrfSecret !== null &&
      (await verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "consent",
        oauthQuery: submitted,
        secret: csrfSecret,
        token: csrfToken,
      }));

    if (!verified) {
      logCsrfFormPostRefused(
        "consent",
        request,
        origin,
        await classifyCsrfFailure(env.AUTH_DB, {
          route: "consent",
          oauthQuery: submitted,
          secret: csrfSecret,
          token: csrfToken,
        }),
      );
      return refusedPost();
    }
  }

  const response = await toAuth(
    auth,
    request,
    "/oauth2/consent",
    {
      accept: field(form, "decision") === "allow",
      oauth_query: submitted,
    },
    origin,
  );

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  const next =
    typeof body === "object" && body !== null
      ? (body as { url?: unknown }).url
      : undefined;
  const target =
    isString(next) && next !== ""
      ? safeRedirect(next, origin)
      : null;

  if (response.ok && target !== null) {
    logPageRedirect("consent", target, origin);
    return redirect(target, response);
  }

  if (response.status === 401) {
    return deadEnd(
      "Your session has ended. Start again from the app to sign in and approve access.",
    );
  }

  return deadEnd(
    target === null && response.ok
      ? "The authorization server returned no next step. Start again from the app."
      : authErrorMessage(body),
  );
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

// ---------------------------------------------------------------------------
// The company selection page (OAuth post-login)
// ---------------------------------------------------------------------------

type CompanyChoiceRow = {
  organizationId: string;
  name: string;
  role: string;
};

async function listCompanyChoices(
  db: D1Database,
  userId: string,
): Promise<CompanyChoiceRow[]> {
  const { results } = await db
    .prepare(
      "SELECT m.organizationId AS organizationId, o.name AS name, m.role AS role " +
        "FROM member m JOIN organization o ON o.id = m.organizationId " +
        "WHERE m.userId = ? " +
        "ORDER BY o.name COLLATE NOCASE ASC, m.organizationId ASC",
    )
    .bind(userId)
    .all<CompanyChoiceRow>();
  return results;
}

function roleLabel(role: string): string {
  if (role === "owner") return "Owner";
  if (role === "admin") return "Admin";
  if (role === "member") return "Member";
  return role;
}

function selectCompanyHtml(
  oauthQuery: string,
  companies: CompanyChoiceRow[],
  csrfToken: string,
  error?: string,
): string {
  const errorBlock =
    error === undefined
      ? ""
      : `<p class="error" role="alert">${escapeHtml(error)}</p>`;

  const choices = companies
    .map((company, index) => {
      const id = `company-${index}`;
      return `
  <label for="${id}" style="display:flex; gap:.6rem; align-items:flex-start; margin:.75rem 0; font-weight:400;">
    <input id="${id}" type="radio" name="organization_id" value="${escapeHtml(company.organizationId)}" required style="width:auto; margin-top:.2rem;">
    <span>
      <span style="display:block; font-weight:600;">${escapeHtml(company.name)}</span>
      <span class="muted">${escapeHtml(roleLabel(company.role))}</span>
    </span>
  </label>`;
    })
    .join("\n");

  return `
<h1>Choose a company</h1>
<p class="muted">Select which company this new connection should work in. Your role in that company stays the same.</p>
${errorBlock}
<form method="post" action="${SELECT_COMPANY_PATH}">
  <input type="hidden" name="oauth_query" value="${escapeHtml(oauthQuery)}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${escapeHtml(csrfToken)}">
  ${choices}
  <button type="submit">Continue</button>
</form>`;
}

async function renderSelectCompany(
  env: AuthBindings,
  request: Request,
  oauthQuery: string,
  companies: CompanyChoiceRow[],
  status = 200,
  error?: string,
): Promise<Response> {
  const { secret, setCookie } = csrfSecretFor(request);
  const csrfToken = await issueCsrfToken(
    env.AUTH_DB,
    "select-company",
    oauthQuery,
    secret,
  );

  return page(
    status,
    "Choose a company",
    selectCompanyHtml(oauthQuery, companies, csrfToken, error),
    [setCookie],
    formActionSourcesFor(oauthQuery),
  );
}

/**
 * Handles `/select-company` (GET renders, POST stores the verified choice and
 * continues the OAuth flow).
 *
 * This page is only used during OAuth authorization when the signed-in user
 * belongs to more than one company. The selection is bound to the session and
 * the signed OAuth query, and the selected organization is re-verified as a
 * real membership before it is stored.
 */
export async function handleSelectCompanyPage(
  env: AuthBindings,
  auth: Auth,
  request: Request,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return methodNotAllowed("GET, POST");
  }

  const authSecret = requireAuthSecret(env);
  const url = new URL(request.url);
  const { origin } = resolveAuthUrls(env, request.url);

  if (request.method === "GET") {
    const oauthQuery = url.search.slice(1);
    if (!(await verifyOAuthQueryParams(oauthQuery, authSecret))) {
      return deadEnd("This company selection link is not valid.");
    }

    const session = await auth.api.getSession({ headers: request.headers });
    if (session === null) {
      return deadEnd("Your session has ended. Start again from the app to sign in.");
    }

    const companies = await listCompanyChoices(env.AUTH_DB, session.user.id);
    if (companies.length === 0) {
      return deadEnd("No company is available for this account. Start again from the app.");
    }
    if (companies.length === 1) {
      // Nothing to choose; continue the flow with the default.
      const response = await toAuth(
        auth,
        request,
        "/oauth2/continue",
        { postLogin: true, oauth_query: oauthQuery },
        origin,
      );
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const next =
        typeof body === "object" && body !== null
          ? (body as { url?: unknown }).url
          : undefined;
      const target = isString(next) && next !== "" ? safeRedirect(next, origin) : null;
      if (response.ok && target !== null) {
        logPageRedirect("select-company", target, origin);
        return redirect(target, response);
      }
      return deadEnd(
        target === null && response.ok
          ? "The authorization server returned no next step. Start again from the app."
          : authErrorMessage(body),
      );
    }

    return renderSelectCompany(env, request, oauthQuery, companies);
  }

  const originState = classifyFormOrigin(request, origin);
  if (originState === "missing" || originState === "invalid") {
    logCsrfFormPostRefused("select-company", request, origin);
    return refusedPost();
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return deadEnd("The company selection form could not be read.");
  }

  const oauthQuery = field(form, "oauth_query");
  if (!(await verifyOAuthQueryParams(oauthQuery, authSecret))) {
    return deadEnd("This company selection link is not valid.");
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (session === null) {
    return deadEnd("Your session has ended. Start again from the app to sign in.");
  }

  if (originState === "opaque") {
    const csrfSecret = readCsrfSecret(request);
    const csrfToken = field(form, CSRF_TOKEN_FIELD);
    const verified =
      csrfSecret !== null &&
      (await verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "select-company",
        oauthQuery,
        secret: csrfSecret,
        token: csrfToken,
      }));

    if (!verified) {
      logCsrfFormPostRefused(
        "select-company",
        request,
        origin,
        await classifyCsrfFailure(env.AUTH_DB, {
          route: "select-company",
          oauthQuery,
          secret: csrfSecret,
          token: csrfToken,
        }),
      );
      return refusedPost();
    }
  }

  const companies = await listCompanyChoices(env.AUTH_DB, session.user.id);
  const selectedOrgId = field(form, "organization_id");

  // Verify the selected company is a real membership of this authenticated user.
  const membership = companies.find((company) => company.organizationId === selectedOrgId);
  if (membership === undefined) {
    return renderSelectCompany(
      env,
      request,
      oauthQuery,
      companies,
      400,
      "Choose one of the companies shown on this page.",
    );
  }

  // Re-check membership directly before storing (defense in depth).
  const verifiedMembership = await findMembership(env.AUTH_DB, selectedOrgId, session.user.id);
  if (verifiedMembership === null) {
    return deadEnd("This company is not available for this account.");
  }

  await saveCompanySelection(env.AUTH_DB, {
    sessionId: session.session.id,
    userId: session.user.id,
    organizationId: selectedOrgId,
    oauthQueryHash: await hashOAuthQuery(oauthQuery),
    expiresAt: selectionExpiresAt(),
  });

  const response = await toAuth(
    auth,
    request,
    "/oauth2/continue",
    { postLogin: true, oauth_query: oauthQuery },
    origin,
  );

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  const next =
    typeof body === "object" && body !== null
      ? (body as { url?: unknown }).url
      : undefined;
  const target = isString(next) && next !== "" ? safeRedirect(next, origin) : null;

  if (response.ok && target !== null) {
    logPageRedirect("select-company", target, origin);
    return redirect(target, response);
  }

  if (response.status === 401) {
    return deadEnd(
      "Your session has ended. Start again from the app to sign in.",
    );
  }

  return deadEnd(
    target === null && response.ok
      ? "The authorization server returned no next step. Start again from the app."
      : authErrorMessage(body),
  );
}

// ---------------------------------------------------------------------------
// The invitation acceptance page
// ---------------------------------------------------------------------------

type InvitationRow = {
  id: string;
  organizationId: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
};

const INVITATION_BY_ID_SQL =
  "SELECT id, organizationId, email, role, status, expiresAt " +
  "FROM invitation WHERE id = ? LIMIT 1";

const ORGANIZATION_NAME_SQL =
  "SELECT name FROM organization WHERE id = ? LIMIT 1";

async function readInvitation(
  db: D1Database,
  invitationId: string,
): Promise<InvitationRow | null> {
  return db
    .prepare(INVITATION_BY_ID_SQL)
    .bind(invitationId)
    .first<InvitationRow>();
}

async function companyNameOf(db: D1Database, orgId: string): Promise<string> {
  const row = await db
    .prepare(ORGANIZATION_NAME_SQL)
    .bind(orgId)
    .first<{ name: string }>();
  return row?.name ?? "this company";
}

/**
 * True only for a pending, unexpired invitation addressed to this signed-in,
 * verified email. The plugin checks the same things at accept time; this check
 * keeps the page from even showing the button otherwise.
 */
function invitationIsAcceptable(
  invitation: InvitationRow | null,
  user: { email: string; emailVerified: boolean },
): invitation is InvitationRow {
  if (invitation === null || invitation.status !== "pending") return false;
  if (!user.emailVerified) return false;
  if (
    invitation.email.trim().toLowerCase() !== user.email.trim().toLowerCase()
  ) {
    return false;
  }

  const expiresAt = new Date(invitation.expiresAt).getTime();
  return Number.isFinite(expiresAt) && expiresAt > Date.now();
}

function invitationHtml(
  companyName: string,
  invitationId: string,
  csrfToken: string,
): string {
  const company = escapeHtml(companyName);

  return `
<h1>Join ${company}</h1>
<p class="muted">You are signed in as the person this invitation was sent to.
Accepting adds you to the company with the role it names.</p>
<form method="post" action="${INVITATION_PATH}">
  <input type="hidden" name="invitation_id" value="${escapeHtml(invitationId)}">
  <input type="hidden" name="${CSRF_TOKEN_FIELD}" value="${escapeHtml(csrfToken)}">
  <button type="submit">Join ${company}</button>
</form>
<p class="muted">No email was sent for this invitation. If it is not yours, close this page.</p>`;
}

async function renderInvitation(
  env: AuthBindings,
  request: Request,
  invitation: InvitationRow,
  companyName: string,
): Promise<Response> {
  const { secret, setCookie } = csrfSecretFor(request);
  const csrfToken = await issueCsrfToken(
    env.AUTH_DB,
    "invitation",
    invitation.id,
    secret,
  );

  return page(
    200,
    "Company invitation",
    invitationHtml(companyName, invitation.id, csrfToken),
    [setCookie],
  );
}

/** The page shown to someone who is not signed in yet. */
function invitationSignInFirst(): Response {
  return page(
    200,
    "Company invitation",
    `<h1>Sign in first</h1>
<p class="muted">This invitation belongs to a Stockroom account. Sign in to
Stockroom in this browser, then open the invitation link again.</p>`,
  );
}

/**
 * Handles `/invitation` (GET shows the form, POST accepts it).
 *
 * This is a browser page with a Better Auth session, deliberately separate
 * from the MCP connector's OAuth flow: the connector token is not a session
 * cookie, and the organization plugin's accept endpoint requires one. No email
 * is sent by this server, so only a signed-in user whose verified email matches
 * the invitation can accept it.
 */
export async function handleInvitationPage(
  env: AuthBindings,
  auth: Auth,
  request: Request,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") {
    return methodNotAllowed("GET, POST");
  }

  const url = new URL(request.url);
  const { origin } = resolveAuthUrls(env, request.url);
  let invitationId = url.searchParams.get("id") ?? "";

  if (request.method === "POST") {
    const originState = classifyFormOrigin(request, origin);
    if (originState === "missing" || originState === "invalid") {
      logCsrfFormPostRefused("invitation", request, origin);
      return refusedPost();
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return deadEnd("The invitation form could not be read.");
    }

    invitationId = field(form, "invitation_id");
    const csrfSecret = readCsrfSecret(request);
    const csrfToken = field(form, CSRF_TOKEN_FIELD);

    const verified =
      csrfSecret !== null &&
      (await verifyAndConsumeCsrfToken(env.AUTH_DB, {
        route: "invitation",
        oauthQuery: invitationId,
        secret: csrfSecret,
        token: csrfToken,
      }));

    if (!verified) {
      logCsrfFormPostRefused(
        "invitation",
        request,
        origin,
        await classifyCsrfFailure(env.AUTH_DB, {
          route: "invitation",
          oauthQuery: invitationId,
          secret: csrfSecret,
          token: csrfToken,
        }),
      );
      return refusedPost();
    }
  }

  if (invitationId === "") {
    return deadEnd("This invitation link is incomplete.");
  }

  const invitation = await readInvitation(env.AUTH_DB, invitationId);
  const session = await auth.api.getSession({ headers: request.headers });

  if (session === null) {
    return invitationSignInFirst();
  }

  if (!invitationIsAcceptable(invitation, session.user)) {
    return deadEnd(
      "This invitation is not valid for the signed-in account, or it has expired.",
    );
  }

  // An invitation may never grant owner. The auth hook refuses it too, so a
  // direct call to the plugin's endpoint cannot grant it either.
  const invitedRoles = invitation.role.split(",").map((role) => role.trim());
  if (invitedRoles.includes("owner")) {
    return deadEnd(
      "This invitation cannot grant the owner role. Ask a company owner to change your role after you join.",
    );
  }

  // Before accepting: an existing member must never get a second membership
  // row, nor a role change through an invitation. This check is not atomic
  // with the plugin's insert; only a database unique index closes that race
  // (Phase 2).
  if (request.method === "POST") {
    const existing = await env.AUTH_DB.prepare(
      "SELECT role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1",
    )
      .bind(invitation.organizationId, session.user.id)
      .first<{ role: string }>();

    if (existing !== null) {
      return deadEnd(
        "You are already a member of this company. Ask a company owner or admin to change your role.",
      );
    }
  }

  const companyName = await companyNameOf(
    env.AUTH_DB,
    invitation.organizationId,
  );

  if (request.method === "GET") {
    return renderInvitation(env, request, invitation, companyName);
  }

  try {
    await auth.api.acceptInvitation({
      body: { invitationId: invitation.id },
      headers: request.headers,
    });
  } catch (error) {
    // A future unique index can refuse a concurrent duplicate membership.
    // That is the existing-member case, reported as such.
    if (isUniqueViolation(error)) {
      return deadEnd(
        "You are already a member of this company. Ask a company owner or admin to change your role.",
      );
    }

    // Nothing from the plugin's error is echoed: it can name the invitation
    // or the account.
    return deadEnd(
      "The invitation could not be accepted. It may have been used already, or it may have expired.",
    );
  }

  return page(
    200,
    "You joined the company",
    `<h1>You joined ${escapeHtml(companyName)}</h1>
<p class="muted">You are now a ${escapeHtml(invitation.role)} of this company.
Reconnect your AI app and pick the company to work in it.</p>`,
  );
}
