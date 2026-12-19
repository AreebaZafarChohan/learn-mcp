import { describe, expect, it } from "vitest";
import {
  READ_SETTINGS_SQL,
  UPSERT_SETTINGS_SQL,
  cacheCompanySettings,
  clearCompanySettingsCache,
  readCachedSettings,
  readCompanySettings,
  settingsCacheKey,
  writeCompanySettings,
} from "../../src/company-settings";
import type { Queryable, SqlRow } from "../../src/sales-db";

/**
 * Unit tests for company settings. A fake Queryable proves the SQL always
 * carries the company as `$1`; a fake KV proves the cache is company-scoped
 * and never trusted over the database. Neither proves PostgreSQL RLS: that is
 * the integration matrix's job.
 */

type Call = { sql: string; params: unknown[] };

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[],
): Queryable & { calls: Call[] } {
  const calls: Call[] = [];

  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

const STORED = {
  currency: "USD",
  fiscalYearStartMonth: 1,
  salesThreshold: "1000.00",
  updatedAt: "2026-12-16T00:00:00.000Z",
};

/** A small in-memory KV namespace, enough for get/put/delete. `fail` makes one
 *  operation throw, to prove the cache fails safely. */
function fakeKv(
  fail?: "get" | "put" | "delete",
): KVNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>();

  const kv = {
    store,
    async get(key: string, type?: string) {
      if (fail === "get") throw new Error("kv unavailable");
      const value = store.get(key) ?? null;
      if (value === null) return null;
      return type === "json" ? JSON.parse(value) : value;
    },
    async put(key: string, value: string) {
      if (fail === "put") throw new Error("kv unavailable");
      store.set(key, value);
    },
    async delete(key: string) {
      if (fail === "delete") throw new Error("kv unavailable");
      store.delete(key);
    },
  };

  return kv as unknown as KVNamespace & { store: Map<string, string> };
}

describe("settings storage", () => {
  it("names the company as $1 on every read", async () => {
    const db = fakeQueryable(() => [STORED]);

    await readCompanySettings(db, "org-a");

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.sql).toBe(READ_SETTINGS_SQL);
    expect(db.calls[0]?.params).toEqual(["org-a"]);
    expect(READ_SETTINGS_SQL).toContain("org_id = $1");
    expect(READ_SETTINGS_SQL).not.toContain("org-a");
  });

  it("returns null when the company has no settings row", async () => {
    const db = fakeQueryable(() => []);
    await expect(readCompanySettings(db, "org-a")).resolves.toBeNull();
  });

  it("writes the company as $1 and the validated values as parameters", async () => {
    const db = fakeQueryable(() => [STORED]);

    await writeCompanySettings(db, "org-a", {
      currency: "USD",
      fiscalYearStartMonth: 1,
      salesThreshold: 1000,
    });

    expect(db.calls[0]?.sql).toBe(UPSERT_SETTINGS_SQL);
    expect(db.calls[0]?.params).toEqual(["org-a", "USD", 1, 1000]);
    expect(UPSERT_SETTINGS_SQL).toMatch(/org_id/);
    expect(UPSERT_SETTINGS_SQL).not.toContain("org-a");
  });

  it("refuses a write that returns no row", async () => {
    const db = fakeQueryable(() => []);
    await expect(
      writeCompanySettings(db, "org-a", {
        currency: "USD",
        fiscalYearStartMonth: 1,
        salesThreshold: 1000,
      }),
    ).rejects.toThrow();
  });
});

describe("the settings cache", () => {
  it("uses a company-prefixed key", () => {
    expect(settingsCacheKey({ orgId: "org-a" })).toBe("org:org-a:settings");
    expect(settingsCacheKey({ orgId: "org-b" })).toBe("org:org-b:settings");
  });

  it("is a no-op without a KV binding", async () => {
    await expect(readCachedSettings(undefined, { orgId: "org-a" })).resolves.toBeNull();
    await expect(
      cacheCompanySettings(undefined, { orgId: "org-a" }, STORED),
    ).resolves.toBeUndefined();
    await expect(
      clearCompanySettingsCache(undefined, { orgId: "org-a" }),
    ).resolves.toBeUndefined();
  });

  it("round-trips a company's own settings", async () => {
    const kv = fakeKv();
    const ctx = { orgId: "org-a" };
    const settings = {
      currency: "USD",
      fiscalYearStartMonth: 1,
      salesThreshold: "1000.00",
      updatedAt: "2026-12-16T00:00:00.000Z",
    };

    await cacheCompanySettings(kv, ctx, settings);

    expect(kv.store.has("org:org-a:settings")).toBe(true);
    await expect(readCachedSettings(kv, ctx)).resolves.toEqual(settings);
  });

  it("keeps two companies apart", async () => {
    const kv = fakeKv();

    await cacheCompanySettings(kv, { orgId: "org-a" }, {
      currency: "USD",
      fiscalYearStartMonth: 1,
      salesThreshold: "1.00",
      updatedAt: null,
    });

    await expect(readCachedSettings(kv, { orgId: "org-b" })).resolves.toBeNull();
  });

  it("ignores a cached value that names another company", async () => {
    const kv = fakeKv();
    await kv.put(
      "org:org-a:settings",
      JSON.stringify({ ...STORED, orgId: "org-b" }),
    );

    await expect(readCachedSettings(kv, { orgId: "org-a" })).resolves.toBeNull();
  });

  it("ignores a malformed cached value", async () => {
    const kv = fakeKv();
    await kv.put("org:org-a:settings", JSON.stringify({ currency: 7 }));

    await expect(readCachedSettings(kv, { orgId: "org-a" })).resolves.toBeNull();
  });

  it("clears only the company's own key", async () => {
    const kv = fakeKv();
    await kv.put("org:org-a:settings", JSON.stringify({ ...STORED, orgId: "org-a" }));
    await kv.put("org:org-b:settings", JSON.stringify({ ...STORED, orgId: "org-b" }));

    await clearCompanySettingsCache(kv, { orgId: "org-a" });

    expect(kv.store.has("org:org-a:settings")).toBe(false);
    expect(kv.store.has("org:org-b:settings")).toBe(true);
  });

  it("treats a cache read failure as a miss", async () => {
    await expect(
      readCachedSettings(fakeKv("get"), { orgId: "org-a" }),
    ).resolves.toBeNull();
  });

  it("does not fail a call when the cache write fails", async () => {
    await expect(
      cacheCompanySettings(fakeKv("put"), { orgId: "org-a" }, STORED),
    ).resolves.toBeUndefined();
  });

  it("does not fail a call when cache invalidation fails", async () => {
    await expect(
      clearCompanySettingsCache(fakeKv("delete"), { orgId: "org-a" }),
    ).resolves.toBeUndefined();
  });
});

describe("PostgreSQL result mapping", () => {
  // PostgreSQL folds an unquoted alias to lowercase, so `AS updatedAt` comes
  // back as `updatedat` and the mapper falls back to its defaults. These
  // tests fail if the quoting in the SQL is ever removed.
  const CAMEL_CASE_ALIASES = [
    "fiscalYearStartMonth",
    "salesThreshold",
    "updatedAt",
  ];

  it("quotes every camelCase alias in both statements", () => {
    for (const sql of [READ_SETTINGS_SQL, UPSERT_SETTINGS_SQL]) {
      for (const alias of CAMEL_CASE_ALIASES) {
        expect(sql).toContain(`AS "${alias}"`);
        expect(sql).not.toContain(`AS ${alias}`);
      }
    }
  });

  it("maps the driver's Date timestamp to an ISO string", async () => {
    const updatedAt = new Date("2026-12-18T12:34:56.789Z");
    const db = fakeQueryable(() => [
      { ...STORED, updatedAt } as unknown as SqlRow,
    ]);

    const settings = await readCompanySettings(db, "org-a");

    expect(settings?.updatedAt).toBe("2026-12-18T12:34:56.789Z");
    expect(settings?.fiscalYearStartMonth).toBe(1);
    expect(settings?.salesThreshold).toBe("1000.00");
  });

  it("keeps an ISO string and maps a missing timestamp to null", async () => {
    const iso = "2026-12-16T00:00:00.000Z";
    const db = fakeQueryable(() => [{ ...STORED, updatedAt: iso }]);
    await expect(readCompanySettings(db, "org-a")).resolves.toMatchObject({
      updatedAt: iso,
    });

    const none = fakeQueryable(() => [{ ...STORED, updatedAt: null }]);
    await expect(readCompanySettings(none, "org-a")).resolves.toMatchObject({
      updatedAt: null,
    });
  });
});
