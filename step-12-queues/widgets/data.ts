/**
 * Pure data checks and view helpers shared by the three widgets.
 *
 * Widgets run in a sandboxed iframe and receive tool results from the host as
 * `structuredContent`. Nothing here trusts that data blindly: shapes are
 * checked field by field, and malformed or error results become a visible
 * error state instead of a broken screen.
 *
 * This file deliberately has no DOM or React imports, so the same helpers can
 * be unit-tested in Node and in the Workers test runtime.
 */

import type { CallToolResult } from "@modelcontextprotocol/client";

export type OrderRow = {
  orderId: string;
  orderDate: string;
  customerName: string;
  customerEmail: string;
  customerCity: string;
  lineCount: number;
  units: number;
  total: string;
};

export type OrdersData = {
  orders: OrderRow[];
  count: number;
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
};

export type SummaryGroup = "month" | "product" | "customer";

export type SummaryCell = string | number | boolean | null;

export type SalesSummaryData = {
  groupBy: SummaryGroup;
  columns: string[];
  rows: Record<string, SummaryCell>[];
  rowCount: number;
  limit: number;
  note: string | null;
};

export type OrderFormCustomer = {
  customerId: string;
  name: string;
  email: string;
  city: string;
};

export type OrderFormProduct = {
  productId: string;
  name: string;
  category: string;
  price: string;
};

export type OrderFormLine = {
  productId: string;
  quantity: number;
};

export type OrderFormData = {
  customers: OrderFormCustomer[];
  products: OrderFormProduct[];
  prefill: {
    customerId: string | null;
    orderDate: string | null;
    lines: OrderFormLine[];
  };
  limits: {
    maxLines: number;
    maxQuantity: number;
  };
};

export type CreatedOrderLine = {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
};

export type CreatedOrder = {
  orderId: string;
  orderDate: string;
  customerId: string;
  customerName: string;
  lines: CreatedOrderLine[];
  lineCount: number;
  units: number;
  total: string;
};

export type WidgetState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function readInt(
  record: Record<string, unknown>,
  key: string,
): number | null {
  const value = record[key];
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function readCell(value: unknown): SummaryCell | undefined {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  return undefined;
}

/** Plain text from a tool result, used for safe error messages. */
export function contentText(result: CallToolResult): string {
  const content = Array.isArray(result.content) ? result.content : [];
  const parts: string[] = [];
  for (const item of content) {
    if (!isRecord(item)) continue;
    if (item.type === "text" && typeof item.text === "string") {
      const text = item.text.trim();
      if (text !== "") parts.push(text);
    }
  }
  return parts.join("\n");
}

/**
 * Turns a raw `ui/notifications/tool-result` payload into one of the three
 * screen states: loading (no result yet), error, or ready with parsed data.
 */
export function stateFromResult<T>(
  result: CallToolResult | null,
  parse: (value: unknown) => T | null,
): WidgetState<T> {
  if (result === null) return { status: "loading" };

  if (result.isError === true) {
    return {
      status: "error",
      message:
        contentText(result) ||
        "The request could not be completed. Try again from the chat.",
    };
  }

  if (result.structuredContent === undefined) {
    return {
      status: "error",
      message:
        "The tool returned no structured data for this widget. " +
        "The text answer above still has the result.",
    };
  }

  const parsed = parse(result.structuredContent);
  if (parsed === null) {
    return {
      status: "error",
      message:
        "The tool returned data this widget could not read. " +
        "Ask again in the chat for a fresh result.",
    };
  }

  return { status: "ready", data: parsed };
}

export function parseOrdersData(value: unknown): OrdersData | null {
  if (!isRecord(value) || !Array.isArray(value.orders)) return null;
  if (value.orders.length > 200) return null;

  const orders: OrderRow[] = [];
  for (const raw of value.orders) {
    if (!isRecord(raw)) return null;
    const orderId = readString(raw, "orderId");
    const orderDate = readString(raw, "orderDate");
    const customerName = readString(raw, "customerName");
    const customerEmail = readString(raw, "customerEmail");
    const customerCity = readString(raw, "customerCity");
    const lineCount = readInt(raw, "lineCount");
    const units = readInt(raw, "units");
    const total = readString(raw, "total");
    if (
      orderId === null ||
      orderDate === null ||
      customerName === null ||
      customerEmail === null ||
      customerCity === null ||
      lineCount === null ||
      units === null ||
      total === null
    ) {
      return null;
    }
    orders.push({
      orderId,
      orderDate,
      customerName,
      customerEmail,
      customerCity,
      lineCount,
      units,
      total,
    });
  }

  const count = readInt(value, "count");
  const limit = readInt(value, "limit");
  if (count === null || limit === null) return null;

  return {
    orders,
    count,
    limit,
    hasMore: value.hasMore === true,
    nextCursor: typeof value.nextCursor === "string" ? value.nextCursor : null,
  };
}

export function parseSalesSummaryData(value: unknown): SalesSummaryData | null {
  if (!isRecord(value)) return null;
  const groupBy = value.groupBy;
  if (groupBy !== "month" && groupBy !== "product" && groupBy !== "customer") {
    return null;
  }
  if (!Array.isArray(value.columns) || !Array.isArray(value.rows)) return null;
  if (value.rows.length > 200) return null;

  const columns: string[] = [];
  for (const column of value.columns) {
    if (typeof column !== "string") return null;
    columns.push(column);
  }

  const rows: Record<string, SummaryCell>[] = [];
  for (const raw of value.rows) {
    if (!isRecord(raw)) return null;
    const row: Record<string, SummaryCell> = {};
    for (const [key, rawCell] of Object.entries(raw)) {
      const cell = readCell(rawCell);
      if (cell === undefined) return null;
      row[key] = cell;
    }
    rows.push(row);
  }

  const rowCount = readInt(value, "rowCount");
  const limit = readInt(value, "limit");
  if (rowCount === null || limit === null) return null;

  return {
    groupBy,
    columns,
    rows,
    rowCount,
    limit,
    note: typeof value.note === "string" ? value.note : null,
  };
}

function parseLines(value: unknown): OrderFormLine[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const lines: OrderFormLine[] = [];
  for (const raw of value) {
    if (!isRecord(raw)) return null;
    const productId = readString(raw, "productId");
    const quantity = readInt(raw, "quantity");
    if (productId === null || quantity === null) return null;
    lines.push({ productId, quantity });
  }
  return lines;
}

export function parseOrderFormData(value: unknown): OrderFormData | null {
  if (!isRecord(value)) return null;
  if (!Array.isArray(value.customers) || !Array.isArray(value.products)) {
    return null;
  }
  if (value.customers.length > 200 || value.products.length > 200) {
    return null;
  }

  const customers: OrderFormCustomer[] = [];
  for (const raw of value.customers) {
    if (!isRecord(raw)) return null;
    const customerId = readString(raw, "customerId");
    const name = readString(raw, "name");
    const email = readString(raw, "email");
    const city = readString(raw, "city");
    if (
      customerId === null ||
      name === null ||
      email === null ||
      city === null
    ) {
      return null;
    }
    customers.push({ customerId, name, email, city });
  }

  const products: OrderFormProduct[] = [];
  for (const raw of value.products) {
    if (!isRecord(raw)) return null;
    const productId = readString(raw, "productId");
    const name = readString(raw, "name");
    const category = readString(raw, "category");
    const price = readString(raw, "price");
    if (
      productId === null ||
      name === null ||
      category === null ||
      price === null
    ) {
      return null;
    }
    products.push({ productId, name, category, price });
  }

  if (!isRecord(value.prefill) || !isRecord(value.limits)) return null;
  const lines = parseLines(value.prefill.lines);
  if (lines === null) return null;
  const maxLines = readInt(value.limits, "maxLines");
  const maxQuantity = readInt(value.limits, "maxQuantity");
  if (maxLines === null || maxQuantity === null) return null;

  return {
    customers,
    products,
    prefill: {
      customerId: readString(value.prefill, "customerId"),
      orderDate: readString(value.prefill, "orderDate"),
      lines,
    },
    limits: { maxLines, maxQuantity },
  };
}

export function parseCreatedOrder(value: unknown): CreatedOrder | null {
  if (!isRecord(value) || !Array.isArray(value.lines)) return null;
  if (value.lines.length > 200) return null;

  const orderId = readString(value, "orderId");
  const orderDate = readString(value, "orderDate");
  const customerId = readString(value, "customerId");
  const customerName = readString(value, "customerName");
  const lineCount = readInt(value, "lineCount");
  const units = readInt(value, "units");
  const total = readString(value, "total");
  if (
    orderId === null ||
    orderDate === null ||
    customerId === null ||
    customerName === null ||
    lineCount === null ||
    units === null ||
    total === null
  ) {
    return null;
  }

  const lines: CreatedOrderLine[] = [];
  for (const raw of value.lines) {
    if (!isRecord(raw)) return null;
    const productId = readString(raw, "productId");
    const productName = readString(raw, "productName");
    const quantity = readInt(raw, "quantity");
    const unitPrice = readString(raw, "unitPrice");
    const lineTotal = readString(raw, "lineTotal");
    if (
      productId === null ||
      productName === null ||
      quantity === null ||
      unitPrice === null ||
      lineTotal === null
    ) {
      return null;
    }
    lines.push({ productId, productName, quantity, unitPrice, lineTotal });
  }

  return {
    orderId,
    orderDate,
    customerId,
    customerName,
    lines,
    lineCount,
    units,
    total,
  };
}

/** Reads a `create_order` result without ever throwing. */
export function readCreatedOrderResult(
  result: CallToolResult,
):
  | { ok: true; order: CreatedOrder }
  | { ok: false; message: string } {
  if (result.isError === true) {
    return {
      ok: false,
      message:
        contentText(result) ||
        "The order could not be created. Check the values and try again.",
    };
  }

  const order = parseCreatedOrder(result.structuredContent);
  if (order === null) {
    return {
      ok: false,
      message:
        "The order response could not be read. Check the orders list before " +
        "trying again so an order is not created twice.",
    };
  }

  return { ok: true, order };
}

export type OrderWidgetPayload =
  | { kind: "form"; data: OrderFormData }
  | { kind: "created"; order: CreatedOrder };

/**
 * The order form's resource can receive either the options from
 * `open_order_form` (show the form) or a saved order from a direct
 * `create_order` call (show the confirmation).
 */
export function parseOrderWidgetPayload(value: unknown): OrderWidgetPayload | null {
  const form = parseOrderFormData(value);
  if (form !== null) return { kind: "form", data: form };

  const order = parseCreatedOrder(value);
  if (order !== null) return { kind: "created", order };

  return null;
}

export function formatNumber(
  value: SummaryCell | undefined,
): string {
  if (typeof value === "boolean") return "—";
  const numeric = typeof value === "number" ? value : Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(numeric)) {
    return typeof value === "string" && value !== "" ? value : "—";
  }
  return numeric.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function numericValue(value: SummaryCell | undefined): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, value) : 0;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

/** Human label for one row of `get_sales_summary`. */
export function summaryRowLabel(
  row: Record<string, SummaryCell>,
  groupBy: SummaryGroup,
): string {
  const label =
    groupBy === "month" ? row.month : groupBy === "product" ? row.product : row.customer;
  if (typeof label === "string" && label.trim() !== "") return label;
  return "Unlabelled";
}

/** Extra detail next to a chart bar: units or order count where returned. */
export function summaryRowDetail(
  row: Record<string, SummaryCell>,
  groupBy: SummaryGroup,
): string | null {
  if (groupBy === "product") {
    const units = row.units;
    return typeof units === "number" ? `${units} unit${units === 1 ? "" : "s"}` : null;
  }
  if (groupBy === "customer") {
    const orders = row.orders;
    return typeof orders === "number"
      ? `${orders} order${orders === 1 ? "" : "s"}`
      : null;
  }
  return null;
}

export function summaryRowRevenue(row: Record<string, SummaryCell>): number {
  return numericValue(row.revenue);
}

/** Bar width as a percentage of the largest value, rounded to 0.1. */
export function barPercent(value: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0 || value <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((value / max) * 1000) / 10);
}

export type OrderDraftPayload = {
  customerId: string;
  orderDate?: string;
  lines: OrderFormLine[];
};

export function prepareOrderPayload(
  draft: {
    customerId: string;
    orderDate: string;
    lines: OrderFormLine[];
  },
  limits: { maxLines: number; maxQuantity: number },
):
  | { ok: true; payload: OrderDraftPayload }
  | { ok: false; message: string } {
  const customerId = draft.customerId.trim();
  if (customerId === "") {
    return { ok: false, message: "Choose a customer before submitting the order." };
  }

  if (draft.lines.length === 0) {
    return { ok: false, message: "Add at least one product line to the order." };
  }
  if (draft.lines.length > limits.maxLines) {
    return {
      ok: false,
      message: `An order can hold at most ${limits.maxLines} lines.`,
    };
  }

  const seen = new Set<string>();
  const lines: OrderFormLine[] = [];
  for (const [index, raw] of draft.lines.entries()) {
    const productId = raw.productId.trim();
    if (productId === "") {
      return {
        ok: false,
        message: `Choose a product on line ${index + 1}.`,
      };
    }
    if (seen.has(productId)) {
      return {
        ok: false,
        message:
          "Each product can appear once per order. Put its total quantity " +
          "on one line.",
      };
    }
    seen.add(productId);

    const quantity = raw.quantity;
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > limits.maxQuantity
    ) {
      return {
        ok: false,
        message: `Line ${index + 1} needs a whole quantity from 1 to ${limits.maxQuantity}.`,
      };
    }
    lines.push({ productId, quantity });
  }

  const orderDate = draft.orderDate.trim();
  if (orderDate !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) {
    return { ok: false, message: "Use a date in YYYY-MM-DD form, or leave it blank." };
  }

  const payload: OrderDraftPayload = { customerId, lines };
  if (orderDate !== "") payload.orderDate = orderDate;
  return { ok: true, payload };
}
