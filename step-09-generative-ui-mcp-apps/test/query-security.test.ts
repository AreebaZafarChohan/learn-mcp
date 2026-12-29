import { describe, expect, it } from "vitest";
import { READ_SETTINGS_SQL, UPSERT_SETTINGS_SQL } from "../src/company-settings";
import {
  CREATE_ORDER_CUSTOMER_SQL,
  CREATE_ORDER_INSERT_ITEM_SQL,
  CREATE_ORDER_INSERT_ORDER_SQL,
  CREATE_ORDER_NEXT_ID_SQL,
  CREATE_ORDER_PRODUCTS_SQL,
  CREATE_ORDER_READBACK_SQL,
  LIST_ORDERS_SQL,
  ORDER_FORM_CUSTOMERS_SQL,
  ORDER_FORM_PRODUCTS_SQL,
} from "../src/orders-tools";
import { databaseFailureMessage, failureForLog } from "../src/sales-db";
import {
  BUSINESS_QUESTIONS,
  COMBINED_CELL_COUNT_SQL,
  FLAT_ROW_COUNT_SQL,
} from "../src/sales-questions";
import { SUMMARY_SQL } from "../src/sales-summary";
import {
  INSERT_POLICY_PASSAGE_SQL,
  SEARCH_POLICY_PASSAGES_SQL,
  SEARCH_PRODUCTS_SQL,
  UPSERT_POLICY_DOCUMENT_SQL,
} from "../src/retrieval";

/**
 * Query-level security checks over the business SQL.
 *
 * Row-level security is a second guard, not the first: every statement must
 * still name the company in its own predicate, so a policy mistake (or a
 * BYPASSRLS connection) cannot widen it. This test reads the exact statements
 * the tools execute and refuses any that lost the explicit tenant filter.
 *
 * It is the check the data matrix cannot be: as one company, a query with no
 * `org_id` filter returns only that company's rows under RLS, so the matrix
 * sees nothing wrong. The demonstration at the bottom shows both sides.
 */

type Statement = {
  name: string;
  sql: string;
  kind: "read" | "insert";
};

const STATEMENTS: Statement[] = [
  { name: "list_orders", sql: LIST_ORDERS_SQL, kind: "read" },
  {
    name: "open_order_form.customers",
    sql: ORDER_FORM_CUSTOMERS_SQL,
    kind: "read",
  },
  {
    name: "open_order_form.products",
    sql: ORDER_FORM_PRODUCTS_SQL,
    kind: "read",
  },
  ...Object.entries(SUMMARY_SQL).map(([group, sql]) => ({
    name: `get_sales_summary.${group}`,
    sql,
    kind: "read" as const,
  })),
  ...Object.entries(BUSINESS_QUESTIONS).flatMap(([id, definition]) => [
    { name: `question.${id}`, sql: definition.sql, kind: "read" as const },
    {
      name: `question.${id}.flat`,
      sql: definition.comparison.flatSql,
      kind: "read" as const,
    },
    {
      name: `question.${id}.normalized`,
      sql: definition.comparison.normalizedSql,
      kind: "read" as const,
    },
  ]),
  { name: "flat_row_count", sql: FLAT_ROW_COUNT_SQL, kind: "read" },
  { name: "combined_cell_count", sql: COMBINED_CELL_COUNT_SQL, kind: "read" },
  { name: "create_order.customer", sql: CREATE_ORDER_CUSTOMER_SQL, kind: "read" },
  { name: "create_order.products", sql: CREATE_ORDER_PRODUCTS_SQL, kind: "read" },
  { name: "create_order.next_id", sql: CREATE_ORDER_NEXT_ID_SQL, kind: "read" },
  { name: "create_order.readback", sql: CREATE_ORDER_READBACK_SQL, kind: "read" },
  {
    name: "create_order.insert_order",
    sql: CREATE_ORDER_INSERT_ORDER_SQL,
    kind: "insert",
  },
  {
    name: "create_order.insert_item",
    sql: CREATE_ORDER_INSERT_ITEM_SQL,
    kind: "insert",
  },
  { name: "company_settings.read", sql: READ_SETTINGS_SQL, kind: "read" },
  { name: "company_settings.upsert", sql: UPSERT_SETTINGS_SQL, kind: "insert" },
  {
    name: "retrieval.search_policy",
    sql: SEARCH_POLICY_PASSAGES_SQL,
    kind: "read",
  },
  {
    name: "retrieval.search_products",
    sql: SEARCH_PRODUCTS_SQL,
    kind: "read",
  },
  {
    name: "retrieval.upsert_document",
    sql: UPSERT_POLICY_DOCUMENT_SQL,
    kind: "insert",
  },
  {
    name: "retrieval.insert_passage",
    sql: INSERT_POLICY_PASSAGE_SQL,
    kind: "insert",
  },
];

/** A read names the company in a predicate on the tenant parameter. */
const READ_TENANT_PREDICATE = /\borg_id\s*=\s*\$1\b/;

/**
 * An insert names org_id in its column list and passes the company as `$1`.
 * `org_id` is the first column by convention, and the value is always `$1`.
 */
const INSERT_TENANT =
  /INSERT\s+INTO\s+[\w."]+\s*\([^)]*\borg_id\b[^)]*\)[\s\S]*\bVALUES\s*\([^)]*\$1\b/;

/** True when the statement keeps an explicit tenant guard. */
function hasExplicitTenant(statement: Statement): boolean {
  return statement.kind === "read"
    ? READ_TENANT_PREDICATE.test(statement.sql)
    : INSERT_TENANT.test(statement.sql);
}

/** True when the statement reads or writes one of the business tables. */
function touchesBusinessTables(sql: string): boolean {
  return /\b(?:FROM|JOIN|INSERT\s+INTO)\s+(?:public|staging)\./i.test(sql);
}

describe("every business statement keeps an explicit tenant guard", () => {
  it("has at least one statement per data path", () => {
    expect(STATEMENTS.length).toBeGreaterThan(30);
    expect(STATEMENTS.every((statement) => touchesBusinessTables(statement.sql))).toBe(
      true,
    );
  });

  it("filters reads on org_id = $1", () => {
    for (const statement of STATEMENTS.filter((item) => item.kind === "read")) {
      expect(
        hasExplicitTenant(statement),
        `${statement.name} lost its org_id = $1 predicate`,
      ).toBe(true);
    }
  });

  it("writes org_id from $1 on inserts", () => {
    for (const statement of STATEMENTS.filter((item) => item.kind === "insert")) {
      expect(
        hasExplicitTenant(statement),
        `${statement.name} lost its org_id column or $1 value`,
      ).toBe(true);
    }
  });

  it("never interpolates the company into SQL text", () => {
    for (const statement of STATEMENTS) {
      expect(statement.sql).not.toContain("demo-company");
      expect(statement.sql).not.toMatch(/'org-[a-z0-9-]+'/i);
    }
  });
});

describe("planted bug 3: a missing org_id predicate", () => {
  it("is invisible to a tenant running under RLS but caught here", () => {
    // The mutant is exactly the real statement with its tenant predicate
    // removed. Under RLS as one company it still returns only that company's
    // rows, which is why the data matrix cannot see the bug. This check can.
    const mutantSql = LIST_ORDERS_SQL.replace("WHERE o.org_id = $1", "WHERE true");
    expect(mutantSql).not.toBe(LIST_ORDERS_SQL);

    const mutant: Statement = { name: "list_orders.mutant", sql: mutantSql, kind: "read" };
    const original: Statement = { name: "list_orders", sql: LIST_ORDERS_SQL, kind: "read" };

    expect(hasExplicitTenant(mutant)).toBe(false);
    expect(hasExplicitTenant(original)).toBe(true);
  });

  it("catches the same removal in a summary statement", () => {
    const mutantSql = SUMMARY_SQL.month.replace("WHERE oi.org_id = $1", "WHERE true");
    expect(mutantSql).not.toBe(SUMMARY_SQL.month);

    expect(
      hasExplicitTenant({ name: "summary.month.mutant", sql: mutantSql, kind: "read" }),
    ).toBe(false);
    expect(
      hasExplicitTenant({ name: "summary.month", sql: SUMMARY_SQL.month, kind: "read" }),
    ).toBe(true);
  });
});

describe("errors stay safe", () => {
  it("never returns SQL, row values or credentials from a database error", () => {
    const error = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "orders_pkey" ' +
          "DETAIL: Key (org_id, order_id)=(org-a, SO-2026-0051) already exists. " +
          "HOST: ep-example.neon.tech USER: neondb_owner",
      ),
      { code: "23505" },
    );

    const message = databaseFailureMessage(error);
    expect(message).not.toContain("orders_pkey");
    expect(message).not.toContain("org-a");
    expect(message).not.toContain("SO-2026-0051");
    expect(message).not.toContain("ep-example");
    expect(message).not.toContain("neondb_owner");

    expect(JSON.stringify(failureForLog(error))).not.toContain("SO-2026-0051");
  });
});
