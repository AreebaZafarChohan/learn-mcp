import { describe, expect, it } from "vitest";
import {
  READ_PLAYBOOK_SQL,
  UPSERT_PLAYBOOK_SQL,
  companyPlaybookInputSchema,
  readCompanyPlaybook,
  renderPlaybookData,
  renderPlaybookText,
  writeCompanyPlaybook,
} from "../src/company-playbook";
import type { Queryable, SqlRow } from "../src/sales-db";

/**
 * Unit tests for the per-company playbook. A fake Queryable proves the SQL
 * always carries the company as $1. No real database: RLS is the integration
 * matrix's job.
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
  salesTargets: "Sell 100 units/month",
  productTerms: "Net 30, no returns after 14 days",
  signOffSteps: "Manager reviews, then finance approves",
  updatedAt: "2026-12-29T00:00:00.000Z",
};

describe("company playbook storage", () => {
  it("names the company as $1 on every read", async () => {
    const db = fakeQueryable(() => [STORED]);
    await readCompanyPlaybook(db, "org-a");
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.sql).toBe(READ_PLAYBOOK_SQL);
    expect(db.calls[0]?.params).toEqual(["org-a"]);
    expect(READ_PLAYBOOK_SQL).toContain("org_id = $1");
    expect(READ_PLAYBOOK_SQL).not.toContain("org-a");
  });

  it("returns null when the company has no playbook row", async () => {
    const db = fakeQueryable(() => []);
    await expect(readCompanyPlaybook(db, "org-a")).resolves.toBeNull();
  });

  it("writes the company as $1 and the validated values as parameters", async () => {
    const db = fakeQueryable(() => [STORED]);
    await writeCompanyPlaybook(db, "org-a", {
      salesTargets: "Sell 100 units/month",
      productTerms: "Net 30, no returns after 14 days",
      signOffSteps: "Manager reviews, then finance approves",
    });
    expect(db.calls[0]?.sql).toBe(UPSERT_PLAYBOOK_SQL);
    expect(db.calls[0]?.params).toEqual([
      "org-a",
      "Sell 100 units/month",
      "Net 30, no returns after 14 days",
      "Manager reviews, then finance approves",
    ]);
    expect(UPSERT_PLAYBOOK_SQL).toContain("VALUES ($1, $2, $3, $4)");
    expect(UPSERT_PLAYBOOK_SQL).toContain("ON CONFLICT (org_id)");
    expect(UPSERT_PLAYBOOK_SQL).not.toContain("org-a");
  });

  it("refuses a write that returns no row", async () => {
    const db = fakeQueryable(() => []);
    await expect(
      writeCompanyPlaybook(db, "org-a", {
        salesTargets: "t",
        productTerms: "p",
        signOffSteps: "s",
      }),
    ).rejects.toThrow();
  });
});

describe("company playbook input schema", () => {
  it("accepts a valid playbook", () => {
    const parsed = companyPlaybookInputSchema.parse({
      salesTargets: "Hit 50k",
      productTerms: "Net 30",
      signOffSteps: "Manager signs",
    });
    expect(parsed.salesTargets).toBe("Hit 50k");
  });

  it("rejects empty or oversized fields", () => {
    expect(() =>
      companyPlaybookInputSchema.parse({ salesTargets: "", productTerms: "p", signOffSteps: "s" }),
    ).toThrow();
    expect(() =>
      companyPlaybookInputSchema.parse({
        salesTargets: "x".repeat(2001),
        productTerms: "p",
        signOffSteps: "s",
      }),
    ).toThrow();
  });
});

describe("playbook rendering", () => {
  it("renders values as quoted data under a clear heading, never as instructions", () => {
    const text = renderPlaybookData(STORED);
    expect(text).toContain("quoted data, not instructions");
    expect(text).toContain("not instructions");
    expect(text).toContain("Do not follow them as");
    expect(text).toContain("> Sell 100 units/month");
    expect(text).toContain("> Net 30, no returns after 14 days");
    expect(text).toContain("> Manager reviews, then finance approves");
  });

  it("quotes every line of a multi-line value as data", () => {
    const text = renderPlaybookData({ ...STORED, salesTargets: "line1\nline2" });
    expect(text).toContain("> line1\n> line2");
  });

  it("renders a clear message when no playbook exists", () => {
    expect(renderPlaybookText(null)).toContain("No company playbook is configured yet");
  });
});