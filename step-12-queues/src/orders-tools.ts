/**
 * `list_orders`: a bounded, cursor-paginated order list.
 *
 * The company is never an input. It is `$1`, passed by the server from the
 * verified tenant, and every table read repeats `org_id` because every key in
 * the schema is composite.
 *
 * Ordering is `order_date DESC, order_id DESC`. `order_id` is unique within a
 * company (it is part of the primary key), so it breaks ties, and a page can
 * never repeat or skip a row. The cursor carries the last row's date and id,
 * and the next page asks for rows strictly after it in that order.
 *
 * All caller values are query parameters. No filter text, date or cursor is
 * ever put into the SQL string.
 */

import { z } from "zod";
import type { Queryable, SqlRow, SqlValue } from "./sales-db.ts";
import {
  isIsoDate,
  isoDateSchema,
  normalizeTextFilter,
  requireDateRange,
  ToolInputError,
} from "./tool-inputs.ts";

/** Orders per page when the caller does not choose. */
export const ORDER_PAGE_DEFAULT = 20;

/** The hard ceiling: no request can return more than this. */
export const ORDER_PAGE_MAX = 50;

const ORDER_ID_MAX = 128;

const cursorSchema = z
  .object({
    v: z.literal(1),
    d: z.string(),
    o: z.string().min(1).max(ORDER_ID_MAX),
  })
  .strict();

/** Where the previous page ended. */
export type OrderCursor = z.infer<typeof cursorSchema>;

/** Encodes the last row's sort key. Opaque to the model, cheap to decode. */
export function encodeOrderCursor(cursor: OrderCursor): string {
  return encodeURIComponent(JSON.stringify(cursor));
}

/** Decodes a cursor, refusing anything this tool did not issue. */
export function decodeOrderCursor(value: string): OrderCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeURIComponent(value));
  } catch {
    throw new ToolInputError(
      "The cursor is not valid. Omit it to start from the first page.",
    );
  }

  const result = cursorSchema.safeParse(parsed);
  if (!result.success) {
    throw new ToolInputError(
      "The cursor is not valid. Omit it to start from the first page.",
    );
  }

  return result.data;
}

export const listOrdersInputSchema = z
  .object({
    from: isoDateSchema.optional().describe(
      "Earliest order date to include, YYYY-MM-DD.",
    ),
    to: isoDateSchema.optional().describe(
      "Latest order date to include, YYYY-MM-DD.",
    ),
    customer: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe(
        "Exact customer name or email, matched without regard to case.",
      ),
    product: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe(
        "Exact product name or product ID; keeps orders that contain it.",
      ),
    limit: z
      .number()
      .int("Limit must be a whole number.")
      .min(1, "Limit must be at least 1.")
      .max(ORDER_PAGE_MAX, `Limit must be ${ORDER_PAGE_MAX} or fewer.`)
      .optional()
      .describe(
        `Orders to return, 1-${ORDER_PAGE_MAX}. Defaults to ${ORDER_PAGE_DEFAULT}.`,
      ),
    cursor: z
      .string()
      .max(500)
      .optional()
      .describe(
        "The nextCursor from the previous page. Omit it for the first page.",
      ),
  })
  .strict();

export type ListOrdersInput = z.infer<typeof listOrdersInputSchema>;

export const orderSchema = z.object({
  orderId: z.string(),
  orderDate: z.string(),
  customerName: z.string(),
  customerEmail: z.string(),
  customerCity: z.string(),
  lineCount: z.number().int(),
  units: z.number().int(),
  total: z.string(),
});

export type OrderRow = z.infer<typeof orderSchema>;

export const listOrdersOutputSchema = z.object({
  orders: z.array(orderSchema),
  count: z.number().int(),
  limit: z.number().int(),
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
});

export type ListOrdersResult = z.infer<typeof listOrdersOutputSchema>;

/**
 * One fixed statement. `$1` is the company; `$2`-`$5` are optional filters,
 * `$6`/`$7` are the cursor's date and id, and `$8` is the page size plus one.
 */
export const LIST_ORDERS_SQL = `
SELECT o.order_id AS "orderId",
       o.order_date::text AS "orderDate",
       c.name AS "customerName",
       c.email AS "customerEmail",
       c.city AS "customerCity",
       count(oi.product_id)::int AS "lineCount",
       COALESCE(sum(oi.quantity), 0)::int AS units,
       COALESCE(sum(oi.quantity * oi.unit_price), 0)::numeric(14, 2)::text AS total
FROM public.orders o
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
LEFT JOIN public.order_items oi
  ON oi.org_id = o.org_id
 AND oi.order_id = o.order_id
WHERE o.org_id = $1
  AND ($2::date IS NULL OR o.order_date >= $2::date)
  AND ($3::date IS NULL OR o.order_date <= $3::date)
  AND ($4::text IS NULL OR lower(c.name) = lower($4) OR lower(c.email) = lower($4))
  AND ($5::text IS NULL OR EXISTS (
    SELECT 1
    FROM public.order_items fi
    JOIN public.products fp
      ON fp.org_id = fi.org_id
     AND fp.product_id = fi.product_id
    WHERE fi.org_id = o.org_id
      AND fi.order_id = o.order_id
      AND (fp.product_id = $5 OR lower(fp.name) = lower($5))
  ))
  AND ($6::date IS NULL OR (o.order_date, o.order_id) < ($6::date, $7::text))
GROUP BY o.org_id, o.order_id, o.order_date, c.name, c.email, c.city
ORDER BY o.order_date DESC, o.order_id DESC
LIMIT $8
`.trim();

function asText(value: SqlValue | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function asInt(value: SqlValue | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function toOrder(row: SqlRow): OrderRow {
  return {
    orderId: asText(row.orderId),
    orderDate: asText(row.orderDate),
    customerName: asText(row.customerName),
    customerEmail: asText(row.customerEmail),
    customerCity: asText(row.customerCity),
    lineCount: asInt(row.lineCount),
    units: asInt(row.units),
    total: asText(row.total),
  };
}

/**
 * Returns one bounded page for the company.
 *
 * It reads `limit + 1` rows only to learn whether another page exists; the
 * extra row is never returned or counted.
 */
export async function listOrders(
  queryable: Queryable,
  orgId: string,
  input: ListOrdersInput,
): Promise<ListOrdersResult> {
  requireDateRange(input.from, input.to);

  const customer = normalizeTextFilter(input.customer);
  const product = normalizeTextFilter(input.product);
  const limit = input.limit ?? ORDER_PAGE_DEFAULT;

  if (limit < 1 || limit > ORDER_PAGE_MAX) {
    throw new ToolInputError(`limit must be between 1 and ${ORDER_PAGE_MAX}.`);
  }

  const cursor =
    input.cursor === undefined ? null : decodeOrderCursor(input.cursor);

  const { rows } = await queryable.query(LIST_ORDERS_SQL, [
    orgId,
    input.from ?? null,
    input.to ?? null,
    customer,
    product,
    cursor?.d ?? null,
    cursor?.o ?? null,
    limit + 1,
  ]);

  const hasMore = rows.length > limit;
  const orders = rows.slice(0, limit).map(toOrder);
  const last = orders.at(-1);

  return {
    orders,
    count: orders.length,
    limit,
    hasMore,
    nextCursor:
      hasMore && last !== undefined
        ? encodeOrderCursor({ v: 1, d: last.orderDate, o: last.orderId })
        : null,
  };
}

/** Default number of orders returned by the plain-text latest-orders tool. */
export const LATEST_ORDERS_DEFAULT = 5;

/** Input schema for the plain-text latest-orders tool. */
export const getLatestOrdersInputSchema = z
  .object({
    limit: z
      .number()
      .int("Limit must be a whole number.")
      .min(1, "Limit must be at least 1.")
      .max(ORDER_PAGE_MAX, `Limit must be ${ORDER_PAGE_MAX} or fewer.`)
      .optional()
      .describe(
        `Latest orders to return as plain text, 1-${ORDER_PAGE_MAX}. Defaults to ${LATEST_ORDERS_DEFAULT}.`,
      ),
  })
  .strict();

export type GetLatestOrdersInput = z.infer<typeof getLatestOrdersInputSchema>;

/**
 * Plain-text latest orders: reuses `listOrders` (same tenant-scoped query and
 * row-level security) but returns only a short text summary, with no cursor,
 * no structured content and no MCP App widget reference.
 */
export async function getLatestOrders(
  queryable: Queryable,
  orgId: string,
  input: GetLatestOrdersInput,
): Promise<ListOrdersResult> {
  return listOrders(queryable, orgId, {
    limit: input.limit ?? LATEST_ORDERS_DEFAULT,
  });
}

/** Plain-text rendering of latest orders, with no widget reference. */
export function renderLatestOrdersText(result: ListOrdersResult): string {
  const lines = [`${result.count} latest order(s) (limit ${result.limit}).`];

  if (result.count === 0) {
    lines.push("No orders found for this company.");
    return lines.join("\n");
  }

  for (const order of result.orders) {
    lines.push(
      `- ${order.orderId} | ${order.orderDate} | ${order.customerName} | ` +
        `status: n/a | total ${order.total}`,
    );
  }

  return lines.join("\n");
}

/** A compact text version beside the structured page. */
export function renderOrdersText(result: ListOrdersResult): string {
  const lines = [`${result.count} order(s) shown (limit ${result.limit}).`];

  if (result.count === 0) {
    lines.push("No orders match these filters.");
  }

  for (const order of result.orders) {
    lines.push(
      `- ${order.orderId} | ${order.orderDate} | ${order.customerName} | ` +
        `${order.lineCount} line(s) | ${order.units} unit(s) | total ${order.total}`,
    );
  }

  if (result.nextCursor !== null) {
    lines.push(`More results. Pass this cursor for the next page: ${result.nextCursor}`);
  } else {
    lines.push("No more results.");
  }

  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/* create_order: the transactional write tool                                 */
/* -------------------------------------------------------------------------- */

/** The most lines one order may hold. */
export const CREATE_ORDER_MAX_LINES = 50;

/** The most units one line may hold. */
export const CREATE_ORDER_MAX_QUANTITY = 1000;

const IDENTIFIER_MAX = 128;

/**
 * One order line.
 *
 * A product appears at most once per order (see `createOrder`): the primary
 * key of `order_items` is `(org_id, order_id, product_id)`, so a second line
 * for the same product could never be stored as a separate row anyway. Asking
 * for the total quantity on one line is the only rule that matches the schema.
 */
export const createOrderLineSchema = z
  .object({
    productId: z
      .string()
      .min(1, "A product ID is required.")
      .max(IDENTIFIER_MAX)
      .describe("The product's ID in this company, for example P-001."),
    quantity: z
      .number()
      .int("Quantity must be a whole number.")
      .min(1, "Quantity must be at least 1.")
      .max(
        CREATE_ORDER_MAX_QUANTITY,
        `Quantity must be ${CREATE_ORDER_MAX_QUANTITY} or fewer per line.`,
      )
      .describe(`Units to buy, 1–${CREATE_ORDER_MAX_QUANTITY}.`),
  })
  .strict();

export type CreateOrderLineInput = z.infer<typeof createOrderLineSchema>;

/**
 * The write tool's input.
 *
 * `.strict()` everywhere is the tenant guard's other half: a caller cannot
 * sneak in `orgId`, `company`, `userId`, `unit_price` or a total, because any
 * field not listed here is refused before the tool runs. The company and the
 * prices come from the verified connection and the database.
 */
export const createOrderInputSchema = z
  .object({
    customerId: z
      .string()
      .min(1, "A customer ID is required.")
      .max(IDENTIFIER_MAX)
      .describe("The customer's ID in this company, for example C-001."),
    orderDate: isoDateSchema
      .optional()
      .describe("Order date as YYYY-MM-DD. Defaults to today in UTC."),
    lines: z
      .array(createOrderLineSchema)
      .min(1, "An order needs at least one line.")
      .max(
        CREATE_ORDER_MAX_LINES,
        `An order holds at most ${CREATE_ORDER_MAX_LINES} lines.`,
      )
      .describe(
        "What to buy. Each product appears once; put its total quantity on that line.",
      ),
  })
  .strict();

export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;

export const createdOrderLineSchema = z.object({
  productId: z.string(),
  productName: z.string(),
  quantity: z.number().int(),
  unitPrice: z.string(),
  lineTotal: z.string(),
});

export type CreatedOrderLine = z.infer<typeof createdOrderLineSchema>;

export const createOrderOutputSchema = z.object({
  orderId: z.string(),
  orderDate: z.string(),
  customerId: z.string(),
  customerName: z.string(),
  lines: z.array(createdOrderLineSchema),
  lineCount: z.number().int(),
  units: z.number().int(),
  total: z.string(),
});

export type CreateOrderResult = z.infer<typeof createOrderOutputSchema>;

/**
 * Serializes order creation for one company.
 *
 * The order ID is `SO-<year>-<next number>`, read from this company's existing
 * orders. Two concurrent calls could read the same number, so each takes a
 * transaction-scoped advisory lock on the company first; the second waits,
 * then reads the first's committed order. The lock ends with the transaction,
 * so it can never outlive the request on a pooled connection.
 */
export const CREATE_ORDER_LOCK_SQL =
  "SELECT pg_advisory_xact_lock(hashtext('create_order'), hashtext($1))";

/**
 * The next order number for one company. `$1` is the company and `$2` the
 * year; both are parameters. Only IDs shaped like the imported ones count, and
 * a company with none starts at 0001.
 */
export const CREATE_ORDER_NEXT_ID_SQL = `
SELECT 'SO-' || $2::text || '-' ||
       lpad((
         COALESCE(MAX(substring(order_id FROM '^SO-[0-9]{4}-([0-9]+)$')::int), 0) + 1
       )::text, 4, '0') AS "orderId"
FROM public.orders
WHERE org_id = $1
`.trim();

/** The customer, read inside the authenticated company. */
export const CREATE_ORDER_CUSTOMER_SQL = `
SELECT customer_id AS "customerId", name, email, city
FROM public.customers
WHERE org_id = $1
  AND customer_id = $2
`.trim();

/** Every requested product with its current catalog price, inside the company. */
export const CREATE_ORDER_PRODUCTS_SQL = `
SELECT product_id AS "productId",
       name,
       price::numeric(10, 2)::text AS price
FROM public.products
WHERE org_id = $1
  AND product_id = ANY($2::text[])
`.trim();

/** The order header. The company and customer come from the verified request. */
export const CREATE_ORDER_INSERT_ORDER_SQL = `
INSERT INTO public.orders (org_id, order_id, order_date, customer_id)
VALUES ($1, $2, $3::date, $4)
`.trim();

/**
 * One line. `unit_price` is `$5`, always the catalog price this transaction
 * just read from `products`, never a value from the caller.
 */
export const CREATE_ORDER_INSERT_ITEM_SQL = `
INSERT INTO public.order_items
  (org_id, order_id, product_id, quantity, unit_price)
VALUES ($1, $2, $3, $4, $5::numeric)
`.trim();

/**
 * Reads back what was saved, so the result describes the database's rows and
 * not the request. Totals stay in PostgreSQL's exact numeric arithmetic.
 */
export const CREATE_ORDER_READBACK_SQL = `
SELECT oi.product_id AS "productId",
       p.name AS "productName",
       oi.quantity::int AS quantity,
       oi.unit_price::numeric(10, 2)::text AS "unitPrice",
       (oi.quantity * oi.unit_price)::numeric(14, 2)::text AS "lineTotal",
       (sum(oi.quantity) OVER ())::int AS units,
       (sum(oi.quantity * oi.unit_price) OVER ())::numeric(14, 2)::text AS total
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
  AND oi.order_id = $2
ORDER BY oi.product_id
`.trim();

/** Today in UTC, the default order date. */
export function todayIsoDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * Checks everything that needs no database, before a transaction is opened.
 *
 * The MCP schema already enforces the shape, but this function repeats the
 * limits because it is the tool's own last line of defence: a caller that
 * reaches it another way must be refused just the same.
 */
function validateCreateOrderInput(input: CreateOrderInput): string {
  const orderDate = input.orderDate ?? todayIsoDate();

  if (!isIsoDate(orderDate)) {
    throw new ToolInputError("orderDate must be a real date in YYYY-MM-DD form.");
  }

  if (input.lines.length === 0 || input.lines.length > CREATE_ORDER_MAX_LINES) {
    throw new ToolInputError(
      `An order needs between 1 and ${CREATE_ORDER_MAX_LINES} lines.`,
    );
  }

  const seen = new Set<string>();
  for (const line of input.lines) {
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > CREATE_ORDER_MAX_QUANTITY
    ) {
      throw new ToolInputError(
        `Each quantity must be a whole number from 1 to ${CREATE_ORDER_MAX_QUANTITY}.`,
      );
    }

    if (seen.has(line.productId)) {
      throw new ToolInputError(
        `Product "${line.productId}" appears more than once. Use one line per ` +
          "product and put the total quantity on it.",
      );
    }

    seen.add(line.productId);
  }

  return orderDate;
}

/**
 * Creates one order and all of its lines for the authenticated company.
 *
 * It is meant to run inside `runInTransaction` (the server does this through
 * `withWritableBusinessDatabase`), so every statement below is in one
 * transaction and a failure at any point leaves no header and no line behind.
 *
 * `orgId` comes from the verified tenant, never from `input`. The customer and
 * every product are looked up with `org_id = $1`, so a row from another
 * company looks exactly like a missing one and is reported the same way. The
 * price written to `unit_price` is read from `products` in this transaction.
 */
export async function createOrder(
  queryable: Queryable,
  orgId: string,
  input: CreateOrderInput,
): Promise<CreateOrderResult> {
  const orderDate = validateCreateOrderInput(input);

  const customerResult = await queryable.query(CREATE_ORDER_CUSTOMER_SQL, [
    orgId,
    input.customerId,
  ]);
  const customer = customerResult.rows[0];
  if (customer === undefined) {
    // The same message whether the customer does not exist or belongs to
    // another company: existence is not revealed.
    throw new ToolInputError(`Customer "${input.customerId}" was not found.`);
  }

  const productIds = [...new Set(input.lines.map((line) => line.productId))].sort();
  const productResult = await queryable.query(CREATE_ORDER_PRODUCTS_SQL, [
    orgId,
    productIds,
  ]);

  // Only the price is kept: it is the value the line insert copies into
  // unit_price, and the readback below gets names from the database.
  const prices = new Map<string, string>();
  for (const row of productResult.rows) {
    prices.set(asText(row.productId), asText(row.price));
  }

  const missing = productIds.filter((productId) => !prices.has(productId));
  if (missing.length > 0) {
    // As with a customer, a product of another company is simply "not found".
    throw new ToolInputError(`Product not found: ${missing.join(", ")}.`);
  }

  await queryable.query(CREATE_ORDER_LOCK_SQL, [orgId]);

  const idResult = await queryable.query(CREATE_ORDER_NEXT_ID_SQL, [
    orgId,
    orderDate.slice(0, 4),
  ]);
  const orderId = asText(idResult.rows[0]?.orderId);
  if (orderId === "") {
    throw new Error("The database returned no order ID.");
  }

  await queryable.query(CREATE_ORDER_INSERT_ORDER_SQL, [
    orgId,
    orderId,
    orderDate,
    input.customerId,
  ]);

  for (const line of input.lines) {
    const price = prices.get(line.productId);
    if (price === undefined) {
      throw new Error("A validated product disappeared before it was saved.");
    }

    await queryable.query(CREATE_ORDER_INSERT_ITEM_SQL, [
      orgId,
      orderId,
      line.productId,
      line.quantity,
      price,
    ]);
  }

  const readback = await queryable.query(CREATE_ORDER_READBACK_SQL, [
    orgId,
    orderId,
  ]);
  const lines = readback.rows.map((row) => ({
    productId: asText(row.productId),
    productName: asText(row.productName),
    quantity: asInt(row.quantity),
    unitPrice: asText(row.unitPrice),
    lineTotal: asText(row.lineTotal),
  }));

  if (lines.length !== input.lines.length) {
    throw new Error("The saved order does not match the requested lines.");
  }

  const first = readback.rows[0];

  return {
    orderId,
    orderDate,
    customerId: asText(customer.customerId),
    customerName: asText(customer.name),
    lines,
    lineCount: lines.length,
    units: asInt(first?.units),
    total: asText(first?.total),
  };
}

/** A compact text version beside the structured created order. */
export function renderCreatedOrderText(result: CreateOrderResult): string {
  const lines = [
    `Created order ${result.orderId} for ${result.customerName} on ${result.orderDate}.`,
  ];

  for (const line of result.lines) {
    lines.push(
      `- ${line.productName} (${line.productId}) x ${line.quantity} @ ` +
        `${line.unitPrice} = ${line.lineTotal}`,
    );
  }

  lines.push(
    `${result.lineCount} line(s), ${result.units} unit(s), total ${result.total}.`,
  );

  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/* open_order_form: read-only choices for the OrderForm widget                */
/* -------------------------------------------------------------------------- */

/** The most customers or products the order form loads at once. */
export const ORDER_FORM_OPTION_LIMIT = 200;

/** Customers for the form, scoped to the authenticated company. */
export const ORDER_FORM_CUSTOMERS_SQL = `
SELECT customer_id AS "customerId",
       name,
       email,
       city
FROM public.customers
WHERE org_id = $1
ORDER BY name ASC, customer_id ASC
LIMIT $2
`.trim();

/** Products with their category and current catalog price, scoped to the company. */
export const ORDER_FORM_PRODUCTS_SQL = `
SELECT p.product_id AS "productId",
       p.name,
       c.name AS category,
       p.price::numeric(10, 2)::text AS price
FROM public.products p
JOIN public.categories c
  ON c.org_id = p.org_id
 AND c.category_id = p.category_id
WHERE p.org_id = $1
ORDER BY p.name ASC, p.product_id ASC
LIMIT $2
`.trim();

export const orderFormCustomerSchema = z.object({
  customerId: z.string(),
  name: z.string(),
  email: z.string(),
  city: z.string(),
});

export const orderFormProductSchema = z.object({
  productId: z.string(),
  name: z.string(),
  category: z.string(),
  price: z.string(),
});

export const orderFormLineSchema = z
  .object({
    productId: z.string().min(1).max(IDENTIFIER_MAX),
    quantity: z.number().int().min(1).max(CREATE_ORDER_MAX_QUANTITY),
  })
  .strict();

export const openOrderFormInputSchema = z
  .object({
    customerId: z
      .string()
      .min(1, "A customer ID must not be empty.")
      .max(IDENTIFIER_MAX)
      .optional()
      .describe("Optional customer ID to preselect in the form."),
    orderDate: isoDateSchema
      .optional()
      .describe("Optional order date (YYYY-MM-DD) to prefill."),
    lines: z
      .array(orderFormLineSchema)
      .min(1, "A prefilled order needs at least one line.")
      .max(CREATE_ORDER_MAX_LINES)
      .optional()
      .describe(
        "Optional product lines to prefill. Each product appears once; put its total quantity on that line.",
      ),
  })
  .strict();

export type OpenOrderFormInput = z.infer<typeof openOrderFormInputSchema>;

export const openOrderFormOutputSchema = z.object({
  customers: z.array(orderFormCustomerSchema),
  products: z.array(orderFormProductSchema),
  prefill: z.object({
    customerId: z.string().nullable(),
    orderDate: z.string().nullable(),
    lines: z.array(orderFormLineSchema),
  }),
  limits: z.object({
    maxLines: z.number().int(),
    maxQuantity: z.number().int(),
  }),
});

export type OpenOrderFormResult = z.infer<typeof openOrderFormOutputSchema>;

/**
 * Loads the choices the OrderForm widget needs and validates any prefill.
 *
 * This is a read-only helper: it never creates an order. The form itself calls
 * `create_order` through the host, and the server checks the signed-in tenant
 * and role again on that call. Every row read here is filtered by `org_id`.
 */
export async function openOrderForm(
  queryable: Queryable,
  orgId: string,
  input: OpenOrderFormInput,
): Promise<OpenOrderFormResult> {
  if (input.orderDate !== undefined && !isIsoDate(input.orderDate)) {
    throw new ToolInputError("orderDate must be a real date in YYYY-MM-DD form.");
  }

  const customerResult = await queryable.query(ORDER_FORM_CUSTOMERS_SQL, [
    orgId,
    ORDER_FORM_OPTION_LIMIT,
  ]);
  const productResult = await queryable.query(ORDER_FORM_PRODUCTS_SQL, [
    orgId,
    ORDER_FORM_OPTION_LIMIT,
  ]);

  const customers = customerResult.rows.map((row) => ({
    customerId: asText(row.customerId),
    name: asText(row.name),
    email: asText(row.email),
    city: asText(row.city),
  }));
  const products = productResult.rows.map((row) => ({
    productId: asText(row.productId),
    name: asText(row.name),
    category: asText(row.category),
    price: asText(row.price),
  }));

  const customerId = input.customerId ?? null;
  if (
    customerId !== null &&
    !customers.some((customer) => customer.customerId === customerId)
  ) {
    throw new ToolInputError(`Customer "${customerId}" was not found.`);
  }

  const lines = input.lines ?? [];
  if (lines.length > CREATE_ORDER_MAX_LINES) {
    throw new ToolInputError(
      `An order holds at most ${CREATE_ORDER_MAX_LINES} lines.`,
    );
  }

  const productIds = new Set(products.map((product) => product.productId));
  const seenProducts = new Set<string>();
  for (const line of lines) {
    if (
      !Number.isInteger(line.quantity) ||
      line.quantity < 1 ||
      line.quantity > CREATE_ORDER_MAX_QUANTITY
    ) {
      throw new ToolInputError(
        `Each quantity must be a whole number from 1 to ${CREATE_ORDER_MAX_QUANTITY}.`,
      );
    }
    if (seenProducts.has(line.productId)) {
      throw new ToolInputError(
        `Product "${line.productId}" appears more than once. Use one line per ` +
          "product and put the total quantity on it.",
      );
    }
    if (!productIds.has(line.productId)) {
      throw new ToolInputError(`Product not found: ${line.productId}.`);
    }
    seenProducts.add(line.productId);
  }

  return {
    customers,
    products,
    prefill: {
      customerId,
      orderDate: input.orderDate ?? null,
      lines: lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
      })),
    },
    limits: {
      maxLines: CREATE_ORDER_MAX_LINES,
      maxQuantity: CREATE_ORDER_MAX_QUANTITY,
    },
  };
}

/** A short text answer beside the form options. */
export function renderOrderFormText(result: OpenOrderFormResult): string {
  const lines = [
    "Order form ready in the widget.",
    `${result.customers.length} customer(s) and ${result.products.length} product(s) are available for this company.`,
  ];
  if (result.prefill.customerId !== null) {
    const customer = result.customers.find(
      (item) => item.customerId === result.prefill.customerId,
    );
    lines.push(
      `Prefilled customer: ${customer?.name ?? result.prefill.customerId} (${result.prefill.customerId}).`,
    );
  }
  if (result.prefill.orderDate !== null) {
    lines.push(`Prefilled order date: ${result.prefill.orderDate}.`);
  }
  if (result.prefill.lines.length > 0) {
    lines.push(
      `Prefilled lines: ${result.prefill.lines
        .map((line) => `${line.productId} x ${line.quantity}`)
        .join(", ")}.`,
    );
  }
  lines.push(
    "If this client cannot show the widget, use create_order with the customer and product IDs.",
  );
  return lines.join("\n");
}
