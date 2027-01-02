import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import m0002 from "../migrations/0002_csrf_tokens.sql?raw";
import m0005 from "../migrations/0005_csrf_invitation_route.sql?raw";
import m0007 from "../migrations/0007_oauth_company_selection.sql?raw";
import m0008 from "../migrations/0008_csrf_select_company_route.sql?raw";

async function execSql(db: D1Database, sql: string) {
  const withoutComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const statements = withoutComments
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  for (const stmt of statements) {
    await db.prepare(stmt).run();
  }
}

describe("D1 migrations 0007/0008 compatibility", () => {
  it("applies 0002->0005->0008 in order and preserves existing csrf rows", async () => {
    const db = env.AUTH_DB;
    await db.exec("DROP TABLE IF EXISTS csrf_token; DROP TABLE IF EXISTS csrf_token_next;");
    await execSql(db, m0002);

    await db.prepare(
      `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind("h1", "s1", "login", "q1", 100, 200, null).run();
    await db.prepare(
      `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind("h2", "s2", "consent", "q2", 100, 200, 150).run();

    await execSql(db, m0005);
    await execSql(db, m0008);

    const rows = await db.prepare(
      "SELECT token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at FROM csrf_token ORDER BY token_hash",
    ).all<any>();
    expect(rows.results).toEqual([
      { token_hash: "h1", secret_hash: "s1", route: "login", query_hash: "q1", created_at: 100, expires_at: 200, consumed_at: null },
      { token_hash: "h2", secret_hash: "s2", route: "consent", query_hash: "q2", created_at: 100, expires_at: 200, consumed_at: 150 },
    ]);

    await db.prepare(
      `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       VALUES ('h3','s3','invitation','q3',100,200,NULL)`,
    ).run();
    await db.prepare(
      `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       VALUES ('h4','s4','select-company','q4',100,200,NULL)`,
    ).run();

    const count = await db.prepare("SELECT COUNT(*) as c FROM csrf_token").first<{ c: number }>();
    expect(count?.c).toBe(4);
  });

  it("rejects an invalid csrf route after 0008", async () => {
    const db = env.AUTH_DB;
    await db.exec("DROP TABLE IF EXISTS csrf_token; DROP TABLE IF EXISTS csrf_token_next;");
    await execSql(db, m0002);
    await execSql(db, m0005);
    await execSql(db, m0008);

    await expect(
      db.prepare(
        `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
         VALUES ('hx','sx','bogus','qx',100,200,NULL)`,
      ).run(),
    ).rejects.toThrow();
  });

  it("applies 0007 as additive and idempotent-friendly (IF NOT EXISTS)", async () => {
    const db = env.AUTH_DB;
    await db.exec("DROP TABLE IF EXISTS oauth_company_selection;");
    await execSql(db, m0007);
    await execSql(db, m0007);

    await db.prepare(
      `INSERT INTO oauth_company_selection (session_id, user_id, organization_id, oauth_query_hash, expires_at)
       VALUES ('sess1','u1','org1','hash1','2099-01-01T00:00:00.000Z')`,
    ).run();
    const row = await db.prepare("SELECT session_id, user_id, organization_id FROM oauth_company_selection WHERE session_id='sess1'").first<any>();
    expect(row).toEqual({ session_id: "sess1", user_id: "u1", organization_id: "org1" });
  });

  it("0007 and 0008 are independent (safe in either order after 0006)", async () => {
    const db = env.AUTH_DB;
    await db.exec("DROP TABLE IF EXISTS oauth_company_selection; DROP TABLE IF EXISTS csrf_token; DROP TABLE IF EXISTS csrf_token_next;");
    await execSql(db, m0002);
    await execSql(db, m0005);
    await execSql(db, m0007);
    await execSql(db, m0008);

    await db.prepare(
      `INSERT INTO oauth_company_selection (session_id, user_id, organization_id, oauth_query_hash, expires_at)
       VALUES ('sess2','u2','org2','hash2','2099-01-01T00:00:00.000Z')`,
    ).run();
    await db.prepare(
      `INSERT INTO csrf_token (token_hash, secret_hash, route, query_hash, created_at, expires_at, consumed_at)
       VALUES ('h9','s9','select-company','q9',100,200,NULL)`,
    ).run();
    const s = await db.prepare("SELECT COUNT(*) as c FROM oauth_company_selection").first<{c:number}>();
    const c = await db.prepare("SELECT COUNT(*) as c FROM csrf_token").first<{c:number}>();
    expect(s?.c).toBe(1);
    expect(c?.c).toBe(1);
  });
});
