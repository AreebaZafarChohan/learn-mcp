import { describe, expect, it } from "vitest";
import { BUSINESS_QUESTIONS } from "../src/sales-questions";
import type { Queryable, SqlRow } from "../src/sales-db";
import {
  SUMMARY_SQL,
  getSalesSummary,
  salesSummaryInputSchema,
} from "../src/sales-summary";
import { ToolInputError } from "../src/tool-inputs";

type Call = { sql: string; params: unknown[] };

function fakeQueryable(rows: SqlRow[] = []) {
  const calls: Call[] = [];
  const queryable: Queryable & { calls: Call[] } = {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows };
    },
  };
  return queryable;
}

const ORG = "org-under-test";

describe("get_sales_summary input", () => {
  it("accepts each grouping, with and without dates", () => {
    for (const groupBy of ["month", "product", "customer"] as const) {
      expect(salesSummaryInputSchema.safeParse({ groupBy }).success).toBe(true);
      expect(
        salesSummaryInputSchema.safeParse({
          groupBy,
          from: "2026-01-01",
          to: "2026-06-30",
        }).success,
      ).toBe(true);
    }
  });

  it("refuses an unknown grouping, an unknown field or a bad limit", () => {
    expect(
      salesSummaryInputSchema.safeParse({ groupBy: "category" }).success,
    ).toBe(false);
    expect(
      salesSummaryInputSchema.safeParse({ groupBy: "month", orgId: ORG })
        .success,
    ).toBe(false);
    expect(
      salesSummaryInputSchema.safeParse({ groupBy: "month", limit: 0 }).success,
    ).toBe(false);
    expect(
      salesSummaryInputSchema.safeParse({ groupBy: "month", limit: 37 }).success,
    ).toBe(false);
  });

  it("refuses an impossible date or a backwards range", async () => {
    const db = fakeQueryable();

    await expect(
      getSalesSummary(db, ORG, { groupBy: "month", from: "2026-02-30" }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      getSalesSummary(db, ORG, {
        groupBy: "month",
        from: "2026-12-31",
        to: "2026-01-01",
      }),
    ).rejects.toThrow(ToolInputError);

    expect(db.calls).toHaveLength(0);
  });

  it("enforces each grouping's maximum", async () => {
    await expect(
      getSalesSummary(fakeQueryable(), ORG, { groupBy: "product", limit: 11 }),
    ).rejects.toThrow(ToolInputError);

    const db = fakeQueryable();
    await getSalesSummary(db, ORG, { groupBy: "month", limit: 36 });
    expect(db.calls).toHaveLength(1);
  });
});

describe("get_sales_summary without dates", () => {
  it("reuses the fixed question query and trims it to the limit", async () => {
    const rows = Array.from({ length: 15 }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, "0")}`,
      revenue: "10.00",
    }));
    const db = fakeQueryable(rows);

    const result = await getSalesSummary(db, ORG, { groupBy: "month" });

    expect(db.calls[0]?.sql).toBe(BUSINESS_QUESTIONS.monthly_revenue.sql);
    expect(db.calls[0]?.params).toEqual([ORG]);
    expect(result.rowCount).toBe(12);
    expect(result.rows).toHaveLength(12);
    expect(result.note).not.toBeNull();
  });

  it("returns every row when the fixed query returns fewer than the limit", async () => {
    const db = fakeQueryable([{ product: "Sugar 1kg", revenue: "10.00", units: 2 }]);

    const result = await getSalesSummary(db, ORG, { groupBy: "product" });

    expect(result.rowCount).toBe(1);
    expect(result.note).toBeNull();
    expect(result.columns).toEqual(["product", "revenue", "units"]);
  });
});

describe("get_sales_summary with dates", () => {
  it("passes the company, dates and limit as parameters", async () => {
    const db = fakeQueryable();

    await getSalesSummary(db, ORG, {
      groupBy: "month",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(db.calls[0]?.sql).toBe(SUMMARY_SQL.month);
    expect(db.calls[0]?.params).toEqual([
      ORG,
      "2026-11-01",
      "2026-11-30",
      13,
    ]);

    const sql = db.calls[0]?.sql ?? "";
    expect(sql).not.toContain(ORG);
    expect(sql).not.toContain("2026-11-01");
    expect(sql).toContain("WHERE oi.org_id = $1");
  });

  it("returns bounded rows and says when more groups match", async () => {
    const db = fakeQueryable([
      { customerId: "C-001", customer: "A", email: "a@example.com", revenue: "3.00", orders: 1 },
      { customerId: "C-002", customer: "B", email: "b@example.com", revenue: "2.00", orders: 1 },
      { customerId: "C-003", customer: "C", email: "c@example.com", revenue: "1.00", orders: 1 },
    ]);

    const result = await getSalesSummary(db, ORG, {
      groupBy: "customer",
      from: "2026-01-01",
      to: "2026-12-31",
      limit: 2,
    });

    expect(result.rowCount).toBe(2);
    expect(result.rows).toHaveLength(2);
    expect(result.note).not.toBeNull();
    expect(result.columns).toEqual([
      "customerId",
      "customer",
      "email",
      "revenue",
      "orders",
    ]);
  });

  it("handles an empty result", async () => {
    const result = await getSalesSummary(fakeQueryable(), ORG, {
      groupBy: "product",
      from: "2026-01-01",
      to: "2026-01-31",
    });

    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
    expect(result.note).toBeNull();
  });

  it("lets a database failure propagate so the server can map it", async () => {
    const db: Queryable = {
      async query() {
        throw Object.assign(new Error("boom"), { code: "42P01" });
      },
    };

    await expect(
      getSalesSummary(db, ORG, { groupBy: "month" }),
    ).rejects.toThrow("boom");
  });
});
