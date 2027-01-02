CREATE TABLE IF NOT EXISTS oauth_company_selection (
  session_id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  oauth_query_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_company_selection_expires_at
  ON oauth_company_selection(expires_at);
