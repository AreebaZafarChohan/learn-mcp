import { describe, expect, it } from "vitest";
import {
  LATEST_ORDERS_DEFAULT,
  LIST_ORDERS_SQL,
  ORDER_PAGE_DEFAULT,
  ORDER_PAGE_MAX,
  decodeOrderCursor,
  getLatestOrders,
  getLatestOrdersInputSchema,
  listOrders,
  listOrdersInputSchema,
  renderLatestOrdersText,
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

describe("get_latest_orders (plain text)", () => {
  it("returns the latest orders in descending order with order details", async () => {
    const rows = [
      orderRow({
        orderId: "SO-2026-0050",
        orderDate: "2026-12-20",
        customerName: "Zainab Malik",
        customerEmail: "zainab@example.com",
        customerCity: "Karachi",
        lineCount: 2,
        units: 5,
        total: "1250.00",
      }),
      orderRow({
        orderId: "SO-2026-0049",
        orderDate: "2026-12-19",
        customerName: "Adeel Anwar",
        customerEmail: "adeel@example.com",
        customerCity: "Lahore",
        lineCount: 1,
        units: 1,
        total: "210.00",
      }),
    ];
    const db = fakeQueryable(rows);

    const result = await getLatestOrders(db, ORG, { limit: 2 });

    expect(result.orders).toHaveLength(2);
    expect(result.orders[0]).toMatchObject({
      orderId: "SO-2026-0050",
      orderDate: "2026-12-20",
      customerName: "Zainab Malik",
      customerEmail: "zainab@example.com",
      lineCount: 2,
      units: 5,
      total: "1250.00",
    });
    expect(result.orders[1]?.orderId).toBe("SO-2026-0049");
    // Same tenant-scoped SQL as list_orders, ordered newest first.
    expect(db.calls[0]?.sql).toBe(LIST_ORDERS_SQL);
    expect(db.calls[0]?.sql).toContain("ORDER BY o.order_date DESC, o.order_id DESC");
    // limit+1 probe, no filters/cursor.
    expect(db.calls[0]?.params).toEqual([ORG, null, null, null, null, null, null, 3]);
  });

  it("defaults to 5 latest orders and passes limit+1 to the query", async () => {
    const db = fakeQueryable([]);

    const result = await getLatestOrders(db, ORG, {});

    expect(result.limit).toBe(LATEST_ORDERS_DEFAULT);
    expect(LATEST_ORDERS_DEFAULT).toBe(5);
    expect(db.calls[0]?.params[7]).toBe(6);
  });

  it("accepts explicit valid limits", async () => {
    const db = fakeQueryable([]);
    await getLatestOrders(db, ORG, { limit: 1 });
    await getLatestOrders(db, ORG, { limit: ORDER_PAGE_MAX });
    expect(db.calls[0]?.params[7]).toBe(2);
    expect(db.calls[1]?.params[7]).toBe(ORDER_PAGE_MAX + 1);
  });

  it("rejects invalid limits via the input schema", () => {
    expect(getLatestOrdersInputSchema.safeParse({}).success).toBe(true);
    expect(getLatestOrdersInputSchema.safeParse({ limit: 5 }).success).toBe(true);
    expect(getLatestOrdersInputSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(getLatestOrdersInputSchema.safeParse({ limit: -1 }).success).toBe(false);
    expect(getLatestOrdersInputSchema.safeParse({ limit: 1.5 }).success).toBe(false);
    expect(getLatestOrdersInputSchema.safeParse({ limit: ORDER_PAGE_MAX + 1 }).success).toBe(
      false,
    );
    expect(getLatestOrdersInputSchema.safeParse({ limit: "5" }).success).toBe(false);
  });

  it("rejects identity/company fields in the input schema", () => {
    for (const field of ["orgId", "organizationId", "companyId", "userId", "tenant"]) {
      expect(getLatestOrdersInputSchema.safeParse({ [field]: ORG }).success).toBe(false);
    }
  });

  it("returns an appropriate plain-text response for empty results", async () => {
    const result = await getLatestOrders(fakeQueryable([]), ORG, {});
    const text = renderLatestOrdersText(result);

    expect(result.orders).toEqual([]);
    expect(result.count).toBe(0);
    expect(text).toContain("0 latest order(s)");
    expect(text).toContain("No orders found for this company.");
    // Actual newline separator, not a literal backslash+n.
    expect(text).toBe("0 latest order(s) (limit 5).\nNo orders found for this company.");
    expect(text).not.toContain("\\n");
  });

  it("renders plain text with order details and no widget metadata", async () => {
    const result = await getLatestOrders(
      fakeQueryable([
        orderRow({
          orderId: "SO-2026-0050",
          orderDate: "2026-12-20",
          customerName: "Zainab Malik",
          total: "1250.00",
        }),
        orderRow({
          orderId: "SO-2026-0049",
          orderDate: "2026-12-19",
          customerName: "Adeel Anwar",
          total: "210.00",
        }),
      ]),
      ORG,
      { limit: 2 },
    );
    const text = renderLatestOrdersText(result);

    expect(text).toContain("SO-2026-0050");
    expect(text).toContain("2026-12-20");
    expect(text).toContain("Zainab Malik");
    expect(text).toContain("1250.00");
    expect(text).toContain("status: n/a");
    // Multiple order entries are separated by actual newlines.
    expect(text).toBe(
      "2 latest order(s) (limit 2).\n" +
        "- SO-2026-0050 | 2026-12-20 | Zainab Malik | status: n/a | total 1250.00\n" +
        "- SO-2026-0049 | 2026-12-19 | Adeel Anwar | status: n/a | total 210.00",
    );
    expect(text).not.toContain("\\n");
    // No MCP App / widget references.
    expect(text).not.toContain("ui://");
    expect(text).not.toContain("resourceUri");
    expect(text).not.toContain("OrdersTable");
    expect(text).not.toContain("_meta");
  });

  it("scopes the query to the authenticated tenant org (tenant isolation)", async () => {
    const orgA = "org-a";
    const orgB = "org-b";
    const dbA = fakeQueryable([orderRow({ orderId: "SO-A-0001" })]);
    const dbB = fakeQueryable([orderRow({ orderId: "SO-B-0001" })]);

    const a = await getLatestOrders(dbA, orgA, { limit: 2 });
    const b = await getLatestOrders(dbB, orgB, { limit: 2 });

    // Each query is bound to its own org as $1; no cross-tenant parameter.
    expect(dbA.calls[0]?.params[0]).toBe(orgA);
    expect(dbB.calls[0]?.params[0]).toBe(orgB);
    expect(dbA.calls[0]?.params[0]).not.toBe(orgB);
    expect(dbA.calls[0]?.sql).toContain("WHERE o.org_id = $1");
    // Results come only from the query executed for that org.
    expect(a.orders[0]?.orderId).toBe("SO-A-0001");
    expect(b.orders[0]?.orderId).toBe("SO-B-0001");
  });

  it("does not accept or forward a cursor (separate from list_orders pagination)", () => {
    // get_latest_orders input is limit-only; cursor is not part of the schema.
    expect(getLatestOrdersInputSchema.safeParse({ cursor: "abc" }).success).toBe(false);
  });
});
