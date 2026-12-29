import type { CallToolResult } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import {
  ORDER_FORM_CUSTOMERS_SQL,
  ORDER_FORM_OPTION_LIMIT,
  ORDER_FORM_PRODUCTS_SQL,
  openOrderForm,
  openOrderFormInputSchema,
} from "../src/orders-tools";
import type { Queryable, SqlRow } from "../src/sales-db";
import { ToolInputError } from "../src/tool-inputs";
import {
  barPercent,
  contentText,
  formatNumber,
  parseOrderFormData,
  parseOrderWidgetPayload,
  parseOrdersData,
  parseSalesSummaryData,
  prepareOrderPayload,
  readCreatedOrderResult,
  stateFromResult,
  type OrdersData,
} from "../widgets/data";

type Call = { sql: string; params: unknown[] };

const ORG = "org-under-test";

const CUSTOMER: SqlRow = {
  customerId: "C-001",
  name: "Ayesha Khan",
  email: "ayesha.khan@example.com",
  city: "Lahore",
};

const PRODUCT: SqlRow = {
  productId: "P-001",
  name: "Sugar 1kg",
  category: "Grocery",
  price: "152.00",
};

function fakeQueryable(): Queryable & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql === ORDER_FORM_CUSTOMERS_SQL) return { rows: [CUSTOMER] };
      if (sql === ORDER_FORM_PRODUCTS_SQL) return { rows: [PRODUCT] };
      return { rows: [] };
    },
  };
}

const VALID_ORDER: OrdersData = {
  orders: [
    {
      orderId: "SO-2026-0001",
      orderDate: "2026-11-01",
      customerName: "Ayesha Khan",
      customerEmail: "ayesha.khan@example.com",
      customerCity: "Lahore",
      lineCount: 2,
      units: 3,
      total: "100.00",
    },
  ],
  count: 1,
  limit: 20,
  hasMore: false,
  nextCursor: null,
};

function toolResult(overrides: Partial<CallToolResult> = {}): CallToolResult {
  return {
    content: [{ type: "text", text: "fallback text" }],
    ...overrides,
  };
}

describe("open_order_form", () => {
  it("loads the company's customers and products with the tenant as a parameter", async () => {
    const db = fakeQueryable();

    const result = await openOrderForm(db, ORG, {
      customerId: "C-001",
      orderDate: "2026-12-12",
      lines: [{ productId: "P-001", quantity: 2 }],
    });

    expect(db.calls).toHaveLength(2);
    expect(db.calls[0]).toEqual({
      sql: ORDER_FORM_CUSTOMERS_SQL,
      params: [ORG, ORDER_FORM_OPTION_LIMIT],
    });
    expect(db.calls[1]).toEqual({
      sql: ORDER_FORM_PRODUCTS_SQL,
      params: [ORG, ORDER_FORM_OPTION_LIMIT],
    });
    expect(result).toEqual({
      customers: [
        {
          customerId: "C-001",
          name: "Ayesha Khan",
          email: "ayesha.khan@example.com",
          city: "Lahore",
        },
      ],
      products: [
        {
          productId: "P-001",
          name: "Sugar 1kg",
          category: "Grocery",
          price: "152.00",
        },
      ],
      prefill: {
        customerId: "C-001",
        orderDate: "2026-12-12",
        lines: [{ productId: "P-001", quantity: 2 }],
      },
      limits: { maxLines: 50, maxQuantity: 1000 },
    });
    expect(ORDER_FORM_CUSTOMERS_SQL).toContain("WHERE org_id = $1");
    expect(ORDER_FORM_PRODUCTS_SQL).toContain("WHERE p.org_id = $1");
    expect(ORDER_FORM_CUSTOMERS_SQL).not.toContain(ORG);
  });

  it("starts an empty form when no prefill is given", async () => {
    const result = await openOrderForm(fakeQueryable(), ORG, {});
    expect(result.prefill).toEqual({
      customerId: null,
      orderDate: null,
      lines: [],
    });
  });

  it("refuses unknown prefill customer or product as not found", async () => {
    const db = fakeQueryable();
    await expect(
      openOrderForm(db, ORG, { customerId: "C-999" }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      openOrderForm(db, ORG, {
        lines: [{ productId: "P-999", quantity: 1 }],
      }),
    ).rejects.toThrow(ToolInputError);
  });

  it("refuses duplicate products, bad quantities and impossible dates", async () => {
    const db = fakeQueryable();
    await expect(
      openOrderForm(db, ORG, {
        lines: [
          { productId: "P-001", quantity: 1 },
          { productId: "P-001", quantity: 2 },
        ],
      }),
    ).rejects.toThrow(ToolInputError);
    await expect(
      openOrderForm(db, ORG, {
        lines: [{ productId: "P-001", quantity: 0 }],
      }),
    ).rejects.toThrow(ToolInputError);

    const before = db.calls.length;
    await expect(
      openOrderForm(db, ORG, { orderDate: "2026-02-30" }),
    ).rejects.toThrow(ToolInputError);
    expect(db.calls.length).toBe(before);
  });

  it("refuses unknown fields in its input schema, including a company", () => {
    expect(
      openOrderFormInputSchema.safeParse({ orgId: ORG }).success,
    ).toBe(false);
    expect(
      openOrderFormInputSchema.safeParse({
        lines: [{ productId: "P-001", quantity: 1 }],
      }).success,
    ).toBe(true);
  });
});

describe("widget data parsing", () => {
  it("maps loading, error and ready results into widget states", () => {
    expect(stateFromResult(null, parseOrdersData)).toEqual({
      status: "loading",
    });
    expect(
      stateFromResult(
        toolResult({ isError: true, content: [{ type: "text", text: "Nope." }] }),
        parseOrdersData,
      ),
    ).toEqual({ status: "error", message: "Nope." });
    expect(
      stateFromResult(
        toolResult({ content: [{ type: "text", text: "No widget data." }] }),
        parseOrdersData,
      ).status,
    ).toBe("error");
    expect(
      stateFromResult(
        toolResult({ structuredContent: { orders: "broken" } }),
        parseOrdersData,
      ).status,
    ).toBe("error");
    expect(
      stateFromResult(
        toolResult({ structuredContent: VALID_ORDER }),
        parseOrdersData,
      ),
    ).toEqual({ status: "ready", data: VALID_ORDER });
  });

  it("validates orders, summaries, forms and created orders field by field", () => {
    expect(
      parseOrdersData({
        ...VALID_ORDER,
        orders: [{ ...VALID_ORDER.orders[0], total: 100 }],
      }),
    ).toBeNull();
    expect(parseOrdersData({ ...VALID_ORDER, orders: [] })?.orders).toEqual([]);

    expect(
      parseSalesSummaryData({
        groupBy: "product",
        columns: ["product", "revenue", "units"],
        rows: [{ product: "Sugar 1kg", revenue: "304.00", units: 2 }],
        rowCount: 1,
        limit: 10,
        note: null,
      }),
    ).not.toBeNull();
    expect(
      parseSalesSummaryData({
        groupBy: "region",
        columns: [],
        rows: [],
        rowCount: 0,
        limit: 10,
        note: null,
      }),
    ).toBeNull();

    const form = {
      customers: [
        {
          customerId: "C-001",
          name: "Ayesha Khan",
          email: "ayesha.khan@example.com",
          city: "Lahore",
        },
      ],
      products: [
        {
          productId: "P-001",
          name: "Sugar 1kg",
          category: "Grocery",
          price: "152.00",
        },
      ],
      prefill: { customerId: null, orderDate: null, lines: [] },
      limits: { maxLines: 50, maxQuantity: 1000 },
    };
    expect(parseOrderFormData(form)).not.toBeNull();
    expect(
      parseOrderFormData({
        ...form,
        products: [{ ...form.products[0], price: 152 }],
      }),
    ).toBeNull();

    const created = {
      orderId: "SO-2026-0051",
      orderDate: "2026-12-12",
      customerId: "C-001",
      customerName: "Ayesha Khan",
      lines: [
        {
          productId: "P-001",
          productName: "Sugar 1kg",
          quantity: 2,
          unitPrice: "152.00",
          lineTotal: "304.00",
        },
      ],
      lineCount: 1,
      units: 2,
      total: "304.00",
    };
    expect(parseOrderWidgetPayload(form)?.kind).toBe("form");
    expect(parseOrderWidgetPayload(created)?.kind).toBe("created");
    expect(parseOrderWidgetPayload({ orders: [] })).toBeNull();
  });

  it("reads text and structured output without throwing", () => {
    expect(contentText(toolResult())).toBe("fallback text");
    expect(
      readCreatedOrderResult(
        toolResult({ isError: true, content: [{ type: "text", text: "Bad line." }] }),
      ),
    ).toEqual({ ok: false, message: "Bad line." });
    expect(readCreatedOrderResult(toolResult())).toEqual({
      ok: false,
      message: expect.stringContaining("could not be read"),
    });
  });

  it("prepares a valid order and rejects bad form entries before calling the tool", () => {
    expect(
      prepareOrderPayload(
        {
          customerId: " C-001 ",
          orderDate: "2026-12-12",
          lines: [{ productId: "P-001", quantity: 2 }],
        },
        { maxLines: 50, maxQuantity: 1000 },
      ),
    ).toEqual({
      ok: true,
      payload: {
        customerId: "C-001",
        orderDate: "2026-12-12",
        lines: [{ productId: "P-001", quantity: 2 }],
      },
    });
    expect(
      prepareOrderPayload(
        { customerId: "", orderDate: "", lines: [] },
        { maxLines: 50, maxQuantity: 1000 },
      ).ok,
    ).toBe(false);
    expect(
      prepareOrderPayload(
        {
          customerId: "C-001",
          orderDate: "",
          lines: [
            { productId: "P-001", quantity: 1 },
            { productId: "P-001", quantity: 2 },
          ],
        },
        { maxLines: 50, maxQuantity: 1000 },
      ).ok,
    ).toBe(false);
    expect(
      prepareOrderPayload(
        {
          customerId: "C-001",
          orderDate: "12/12/2026",
          lines: [{ productId: "P-001", quantity: 1 }],
        },
        { maxLines: 50, maxQuantity: 1000 },
      ).ok,
    ).toBe(false);
  });

  it("formats chart bars and numbers safely", () => {
    expect(barPercent(50, 100)).toBe(50);
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(100, 0)).toBe(0);
    expect(formatNumber("152.5")).toBe("152.50");
    expect(formatNumber(true)).toBe("—");
    expect(formatNumber(null)).toBe("—");
  });
});
