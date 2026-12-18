import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  TENANT_SETTING_SQL,
  type Queryable,
  type SqlRow,
  type SqlValue,
} from "../src/sales-db";

/**
 * Row-level security for `public.company_settings` (migration 0008).
 *
 * This is the equivalent of a matrix entry for a table whose primary key IS
 * the tenant key: the generic matrix expects a key separate from `org_id`, so
 * it cannot seed a second row for the same company. The shape is otherwise the
 * matrix's: everything runs in one outer transaction that is rolled back, the
 * setup runs as the owner, and each check runs as `stockroom_app` with the
 * tenant set transaction-locally inside a savepoint.
 *
 * It runs only when TEST_DATABASE_URL names an empty, disposable database
 * (the name must contain "test" or "scratch"). It was added but NOT EXECUTED in
 * the prompt that wrote it, because no verified test database was available.
 */

const TEST_URL = process.env.TEST_DATABASE_URL?.trim();
const hasDatabase = TEST_URL !== undefined && TEST_URL !== "";

const A = "org-settings-a";
const B = "org-settings-b";
const C = "org-settings-c";
const MIGRATIONS = join(process.cwd(), "db", "migrations");

/** Refuses a target that is not obviously disposable, as the matrix does. */
function assertSafeTarget(raw: string): void {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("TEST_DATABASE_URL must be a postgres:// or postgresql:// URL.");
  }

  const name = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (name === "") {
    throw new Error("TEST_DATABASE_URL must name a database.");
  }

  if (!/test|scratch/i.test(name)) {
    throw new Error(
      'Refusing to run: the database name must contain "test" or "scratch". ' +
        "Point TEST_DATABASE_URL at a disposable, test-owned database.",
    );
  }
}

async function migrationFiles(): Promise<string[]> {
  const entries = await readdir(MIGRATIONS);
  return entries.filter((entry) => entry.endsWith(".sql")).sort();
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

describe.skipIf(!hasDatabase)("company_settings row-level security", () => {
  let client: Client;
  let db: Queryable;

  async function one(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqlRow | undefined> {
    const { rows } = await db.query(sql, params);
    return rows[0];
  }

  async function scalar(
    sql: string,
    params: unknown[] = [],
  ): Promise<SqlValue | undefined> {
    const row = await one(sql, params);
    return row === undefined ? undefined : (Object.values(row)[0] ?? null);
  }

  async function inSavepoint<T>(run: () => Promise<T>): Promise<T> {
    const name = `sp_${crypto.randomUUID().replace(/-/g, "")}`;
    await db.query(`SAVEPOINT ${name}`);
    try {
      return await run();
    } finally {
      await db.query(`ROLLBACK TO SAVEPOINT ${name}`);
      await db.query(`RELEASE SAVEPOINT ${name}`);
    }
  }

  type Attempt<T> = { ok: true; value: T } | { ok: false; error: unknown };

  async function attempt<T>(run: () => Promise<T>): Promise<Attempt<T>> {
    return inSavepoint(async () => {
      try {
        return { ok: true, value: await run() };
      } catch (error) {
        return { ok: false, error };
      }
    });
  }

  /** Runs as the real connector role; the membership change is rolled back. */
  async function inConnector<T>(run: () => Promise<T>): Promise<T> {
    return inSavepoint(async () => {
      await db.query("GRANT stockroom_app TO CURRENT_USER WITH SET TRUE");
      await db.query("SET LOCAL ROLE stockroom_app");
      return run();
    });
  }

  async function inTenant<T>(orgId: string, run: () => Promise<T>): Promise<T> {
    return inSavepoint(async () => {
      await db.query(TENANT_SETTING_SQL, [orgId]);
      return run();
    });
  }

  beforeAll(async () => {
    assertSafeTarget(TEST_URL!);

    client = new Client({ connectionString: TEST_URL });
    await client.connect();
    db = { query: (sql, params) => client.query<SqlRow>(sql, params) };

    const { rows } = await db.query(
      "SELECT to_regclass('public.order_items') IS NOT NULL AS present",
    );
    if (rows[0]?.present === true) {
      throw new Error(
        "The test database already has the business tables. Point " +
          "TEST_DATABASE_URL at an empty, test-owned database: this suite " +
          "applies the migrations itself.",
      );
    }

    await db.query("BEGIN");
    for (const file of await migrationFiles()) {
      await db.query(await readFile(join(MIGRATIONS, file), "utf8"));
    }

    // One settings row per company, seeded by the owner as test setup.
    for (const orgId of [A, B]) {
      await db.query(
        "INSERT INTO public.company_settings " +
          "(org_id, currency, fiscal_year_start_month, sales_threshold) " +
          "VALUES ($1, 'USD', 1, 100.00)",
        [orgId],
      );
    }
  }, 180_000);

  afterAll(async () => {
    await client?.query("ROLLBACK").catch(() => undefined);
    await client?.end().catch(() => undefined);
  });

  it("the owner sees both rows, so the refusals are not vacuous", async () => {
    expect(
      await scalar("SELECT count(*)::int AS n FROM public.company_settings"),
    ).toBe(2);
  });

  it("A reads only its own settings", async () => {
    await inConnector(() =>
      inTenant(A, async () => {
        expect(
          await scalar("SELECT count(*)::int AS n FROM public.company_settings"),
        ).toBe(1);
        expect(
          await scalar(
            "SELECT currency FROM public.company_settings WHERE org_id = $1",
            [A],
          ),
        ).toBe("USD");
      }),
    );
  });

  it("B reads only its own settings", async () => {
    await inConnector(() =>
      inTenant(B, async () => {
        expect(
          await scalar("SELECT count(*)::int AS n FROM public.company_settings"),
        ).toBe(1);
        expect(
          await scalar(
            "SELECT currency FROM public.company_settings WHERE org_id = $1",
            [B],
          ),
        ).toBe("USD");
      }),
    );
  });

  it("A cannot read B's settings", async () => {
    await inConnector(() =>
      inTenant(A, async () => {
        expect(
          await scalar(
            "SELECT count(*)::int AS n FROM public.company_settings WHERE org_id = $1",
            [B],
          ),
        ).toBe(0);
      }),
    );
  });

  it("A cannot update B's settings", async () => {
    await inConnector(() =>
      inTenant(A, async () => {
        const result = await db.query(
          "UPDATE public.company_settings SET currency = 'EUR' " +
            "WHERE org_id = $1 RETURNING 1 AS hit",
          [B],
        );
        expect(result.rows).toHaveLength(0);
      }),
    );
  });

  it("A cannot insert settings for B", async () => {
    await inConnector(() =>
      inTenant(A, async () => {
        const result = await attempt(() =>
          db.query(
            "INSERT INTO public.company_settings " +
              "(org_id, currency, fiscal_year_start_month, sales_threshold) " +
              "VALUES ($1, 'EUR', 2, 5.00)",
            [C],
          ),
        );

        expect(result.ok).toBe(false);
        expect(errorCode(result.ok ? undefined : result.error)).toBe("42501");
      }),
    );
  });

  it("with no tenant context, sees nothing and cannot insert", async () => {
    await inConnector(async () => {
      expect(
        await scalar("SELECT count(*)::int AS n FROM public.company_settings"),
      ).toBe(0);

      const result = await attempt(() =>
        db.query(
          "INSERT INTO public.company_settings " +
            "(org_id, currency, fiscal_year_start_month, sales_threshold) " +
            "VALUES ($1, 'USD', 1, 5.00)",
          [C],
        ),
      );

      expect(result.ok).toBe(false);
      expect(errorCode(result.ok ? undefined : result.error)).toBe("42501");
    });
  });

  it("is enforced for the runtime connector role", async () => {
    await inConnector(async () => {
      const row = await one(
        "SELECT current_user AS role, " +
          "(SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass",
      );

      expect(row?.role).toBe("stockroom_app");
      expect(row?.bypass).toBe(false);
    });
  });
});
