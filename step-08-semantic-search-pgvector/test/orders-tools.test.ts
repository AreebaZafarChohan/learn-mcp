import { describe, expect, it } from "vitest";
import {
  LIST_ORDERS_SQL,
  ORDER_PAGE_DEFAULT,
  ORDER_PAGE_MAX,
  decodeOrderCursor,
  listOrders,
  listOrdersInputSchema,
} from "../src/orders-tools";
import type { Queryable, SqlRow } from "../src/sales-db";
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

function orderRow(overrides: Partial<SqlRow> = {}): SqlRow {
  return {
    orderId: "SO-2026-0001",
    orderDate: "2026-11-01",
    customerName: "Ayesha Khan",
    customerEmail: "ayesha.khan@example.com",
    customerCity: "Lahore",
    lineCount: 2,
    units: 3,
    total: "100.00",
    ...overrides,
  };
}

describe("list_orders input", () => {
  it("accepts no filters and every filter together", () => {
    expect(listOrdersInputSchema.safeParse({}).success).toBe(true);
    expect(
      listOrdersInputSchema.safeParse({
        from: "2026-01-01",
        to: "2026-12-31",
        customer: "Ayesha Khan",
        product: "Sugar 1kg",
        limit: ORDER_PAGE_MAX,
      }).success,
    ).toBe(true);
  });

  it("refuses unknown fields, including a company", () => {
    expect(listOrdersInputSchema.safeParse({ orgId: ORG }).success).toBe(false);
    expect(listOrdersInputSchema.safeParse({ company: ORG }).success).toBe(false);
  });

  it("refuses a bad limit or a malformed date", () => {
    expect(listOrdersInputSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(
      listOrdersInputSchema.safeParse({ limit: ORDER_PAGE_MAX + 1 }).success,
    ).toBe(false);
    expect(listOrdersInputSchema.safeParse({ limit: 1.5 }).success).toBe(false);
    expect(listOrdersInputSchema.safeParse({ from: "2026-1-1" }).success).toBe(
      false,
    );
  });

  it("refuses an impossible date and a backwards range before querying", async () => {
    const db = fakeQueryable();

    await expect(
      listOrders(db, ORG, { from: "2026-02-30" }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      listOrders(db, ORG, { from: "2026-12-31", to: "2026-01-01" }),
    ).rejects.toThrow(ToolInputError);
    await expect(listOrders(db, ORG, { customer: "   " })).rejects.toThrow(
      ToolInputError,
    );

    expect(db.calls).toHaveLength(0);
  });
});

describe("list_orders SQL", () => {
  it("passes the company and every filter as parameters", async () => {
    const db = fakeQueryable();

    await listOrders(db, ORG, {
      from: "2026-01-01",
      to: "2026-12-31",
      customer: "  Ayesha Khan  ",
      product: " Sugar 1kg ",
      limit: 5,
    });

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.sql).toBe(LIST_ORDERS_SQL);
    expect(db.calls[0]?.params).toEqual([
      ORG,
      "2026-01-01",
      "2026-12-31",
      "Ayesha Khan",
      "Sugar 1kg",
      null,
      null,
      6,
    ]);

    const sql = db.calls[0]?.sql ?? "";
    expect(sql).not.toContain(ORG);
    expect(sql).not.toContain("Ayesha Khan");
    expect(sql).not.toContain("Sugar 1kg");
  });

  it("orders deterministically with a unique tie-breaker", () => {
    expect(LIST_ORDERS_SQL).toMatch(
      /ORDER BY o\.order_date DESC, o\.order_id DESC/,
    );
    expect(LIST_ORDERS_SQL).toContain("WHERE o.org_id = $1");
  });

  it("uses the default page size", async () => {
    const db = fakeQueryable();

    await listOrders(db, ORG, {});

    expect(db.calls[0]?.params.at(-1)).toBe(ORDER_PAGE_DEFAULT + 1);
  });
});

describe("list_orders pages", () => {
  it("returns a bounded page and a cursor only when more rows exist", async () => {
    const db = fakeQueryable([
      orderRow({ orderId: "SO-2026-0003", orderDate: "2026-11-03" }),
      orderRow({ orderId: "SO-2026-0002", orderDate: "2026-11-02" }),
      orderRow({ orderId: "SO-2026-0001", orderDate: "2026-11-01" }),
    ]);

    const page = await listOrders(db, ORG, { limit: 2 });

    expect(page.count).toBe(2);
    expect(page.orders.map((order) => order.orderId)).toEqual([
      "SO-2026-0003",
      "SO-2026-0002",
    ]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeOrderCursor(page.nextCursor!)).toEqual({
      v: 1,
      d: "2026-11-02",
      o: "SO-2026-0002",
    });
  });

  it("sends the cursor back as parameters, not as SQL text", async () => {
    const cursor = encodeCursorFor("2026-11-02", "SO-2026-0002");
    const db = fakeQueryable();

    await listOrders(db, ORG, { cursor });

    expect(db.calls[0]?.params.slice(5, 7)).toEqual([
      "2026-11-02",
      "SO-2026-0002",
    ]);
    expect(db.calls[0]?.sql).not.toContain("SO-2026-0002");
  });

  it("has no cursor when the page is not full", async () => {
    const db = fakeQueryable([orderRow()]);

    const page = await listOrders(db, ORG, { limit: 5 });

    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it("handles an empty result", async () => {
    const page = await listOrders(fakeQueryable(), ORG, {});

    expect(page.orders).toEqual([]);
    expect(page.count).toBe(0);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursor).toBeNull();
  });

  it("never returns more than the limit, even if the database does", async () => {
    const rows = Array.from({ length: 100 }, (_, index) =>
      orderRow({ orderId: `SO-${index}` }),
    );

    const page = await listOrders(fakeQueryable(rows), ORG, { limit: 20 });

    expect(page.orders).toHaveLength(20);
    expect(page.count).toBe(20);
  });

  it("refuses a cursor it did not issue", async () => {
    const db = fakeQueryable();

    await expect(
      listOrders(db, ORG, { cursor: "not-a-cursor" }),
    ).rejects.toThrow(ToolInputError);
    expect(db.calls).toHaveLength(0);
  });

  it("lets a database failure propagate so the server can map it", async () => {
    const db: Queryable = {
      async query() {
        throw Object.assign(new Error("boom"), { code: "42P01" });
      },
    };

    await expect(listOrders(db, ORG, {})).rejects.toThrow("boom");
  });
});

function encodeCursorFor(d: string, o: string): string {
  return encodeURIComponent(JSON.stringify({ v: 1, d, o }));
}
