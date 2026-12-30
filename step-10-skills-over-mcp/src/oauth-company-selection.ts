/**
 * Pending company selection for the OAuth post-login step.
 *
 * When a user belongs to more than one company, the OAuth flow pauses at the
 * post-login page and asks them to pick which company the new MCP connection
 * should act for. The choice is stored here, bound to the authenticated session
 * and the signed OAuth query, then consumed when the flow continues.
 *
 * The row is never trusted on its own: before it is used we re-check that the
 * session's user is still a member of the selected company. The row is
 * single-use (deleted on read/consume) and expires quickly.
 */

export type CompanySelectionRow = {
  sessionId: string;
  userId: string;
  organizationId: string;
  oauthQueryHash: string;
  expiresAt: string;
};

const SELECTION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export const OAUTH_COMPANY_SELECTION_TABLE_SQL = `create table if not exists oauth_company_selection (
  session_id text primary key not null,
  user_id text not null,
  organization_id text not null,
  oauth_query_hash text not null,
  created_at text not null default (datetime('now')),
  expires_at text not null
)`;

export const OAUTH_COMPANY_SELECTION_INDEX_SQL =
  "create index if not exists idx_oauth_company_selection_expires_at on oauth_company_selection(expires_at)";

export function selectionExpiresAt(now = Date.now()): string {
  return new Date(now + SELECTION_TTL_MS).toISOString();
}

export async function hashOAuthQuery(oauthQuery: string): Promise<string> {
  const bytes = new TextEncoder().encode(oauthQuery);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function saveCompanySelection(
  db: D1Database,
  row: CompanySelectionRow,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO oauth_company_selection " +
        "(session_id, user_id, organization_id, oauth_query_hash, created_at, expires_at) " +
        "VALUES (?, ?, ?, ?, datetime('now'), ?) " +
        "ON CONFLICT(session_id) DO UPDATE SET " +
        "user_id = excluded.user_id, " +
        "organization_id = excluded.organization_id, " +
        "oauth_query_hash = excluded.oauth_query_hash, " +
        "created_at = excluded.created_at, " +
        "expires_at = excluded.expires_at",
    )
    .bind(
      row.sessionId,
      row.userId,
      row.organizationId,
      row.oauthQueryHash,
      row.expiresAt,
    )
    .run();
}

export async function readCompanySelection(
  db: D1Database,
  sessionId: string,
): Promise<CompanySelectionRow | null> {
  const row = await db
    .prepare(
      "SELECT session_id AS sessionId, user_id AS userId, " +
        "organization_id AS organizationId, oauth_query_hash AS oauthQueryHash, " +
        "expires_at AS expiresAt " +
        "FROM oauth_company_selection WHERE session_id = ? LIMIT 1",
    )
    .bind(sessionId)
    .first<CompanySelectionRow>();
  return row ?? null;
}

export async function deleteCompanySelection(
  db: D1Database,
  sessionId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM oauth_company_selection WHERE session_id = ?")
    .bind(sessionId)
    .run();
}

export function isSelectionExpired(row: CompanySelectionRow, now = Date.now()): boolean {
  const expires = new Date(row.expiresAt).getTime();
  return !Number.isFinite(expires) || expires <= now;
}
