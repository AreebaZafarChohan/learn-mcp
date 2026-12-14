/**
 * `get_sales_summary`: bounded sales totals grouped by month, product or
 * customer.
 *
 * Without a date range, it reuses the fixed query already behind
 * `answer_business_question` (`monthly_revenue`, `top_products`,
 * `best_customers`) and only trims it to the requested limit. With a date
 * range, it runs the date-filtered variant of the same query: same tables,
 * same joins, same revenue expression (`quantity * unit_price`), same column
 * aliases and ordering. The existing fixed queries take only the company
 * parameter, which is why a date range needs its own statement rather than a
 * wrapper.
 *
 * The company is always `$1`, from the verified tenant. No caller value is
 * interpolated into SQL, and no identifier comes from the caller.
 */

import { z } from "zod";
import type { Queryable, SqlRow } from "./sales-db.ts";
import { BUSINESS_QUESTIONS, type BusinessQuestion } from "./sales-questions.ts";
import {
  isoDateSchema,
  requireDateRange,
  ToolInputError,
} from "./tool-inputs.ts";

/** The groupings the tool offers, and the fixed question each mirrors. */
export const SUMMARY_GROUP_IDS = ["month", "product", "customer"] as const;

export type SummaryGroup = (typeof SUMMARY_GROUP_IDS)[number];

export const SUMMARY_QUESTION: Record<SummaryGroup, BusinessQuestion> = {
  month: "monthly_revenue",
  product: "top_products",
  customer: "best_customers",
};

/**
 * Per-group bounds. The maximum matches the fixed query's own cap, so the
 * reused path and the date-filtered path can never promise more than the SQL
 * returns.
 */
export const SUMMARY_LIMITS: Record<SummaryGroup, { default: number; max: number }> = {
  month: { default: 12, max: 36 },
  product: { default: 10, max: 10 },
  customer: { default: 10, max: 10 },
};

export const salesSummaryInputSchema = z
  .object({
    groupBy: z
      .enum(SUMMARY_GROUP_IDS)
      .describe("Group the totals by month, product or customer."),
    from: isoDateSchema.optional().describe(
      "Earliest order date to include, YYYY-MM-DD.",
    ),
    to: isoDateSchema.optional().describe(
      "Latest order date to include, YYYY-MM-DD.",
    ),
    limit: z
      .number()
      .int("Limit must be a whole number.")
      .min(1, "Limit must be at least 1.")
      .max(36, "Limit must be 36 or fewer.")
      .optional()
      .describe(
        "Groups to return. Defaults to 12 for month, 10 for product and customer.",
      ),
  })
  .strict();

export type SalesSummaryInput = z.infer<typeof salesSummaryInputSchema>;

const summaryRowSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const salesSummaryOutputSchema = z.object({
  groupBy: z.enum(SUMMARY_GROUP_IDS),
  columns: z.array(z.string()),
  rows: z.array(summaryRowSchema),
  rowCount: z.number().int(),
  limit: z.number().int(),
  note: z.string().nullable(),
});

export type SalesSummaryResult = z.infer<typeof salesSummaryOutputSchema>;

/** The columns each summary returns, matching the fixed queries' aliases. */
export const SUMMARY_COLUMNS: Record<SummaryGroup, readonly string[]> = {
  month: ["month", "revenue"],
  product: ["product", "revenue", "units"],
  customer: ["customerId", "customer", "email", "revenue", "orders"],
};

/**
 * The date-filtered variants. `$1` company, `$2`/`$3` optional bounds,
 * `$4` the page size plus one.
 */
export const SUMMARY_SQL: Record<SummaryGroup, string> = {
  month: `
SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
WHERE oi.org_id = $1
  AND ($2::date IS NULL OR o.order_date >= $2::date)
  AND ($3::date IS NULL OR o.order_date <= $3::date)
GROUP BY date_trunc('month', o.order_date)
ORDER BY date_trunc('month', o.order_date) DESC
LIMIT $4
`.trim(),

  product: `
SELECT p.name AS product,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       COALESCE(sum(oi.quantity), 0)::int AS units
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
  AND ($2::date IS NULL OR o.order_date >= $2::date)
  AND ($3::date IS NULL OR o.order_date <= $3::date)
GROUP BY p.product_id, p.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, p.name ASC
LIMIT $4
`.trim(),

  customer: `
SELECT c.customer_id AS "customerId",
       c.name AS customer,
       c.email AS email,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       count(DISTINCT o.order_id)::int AS orders
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
  AND ($2::date IS NULL OR o.order_date >= $2::date)
  AND ($3::date IS NULL OR o.order_date <= $3::date)
GROUP BY c.customer_id, c.name, c.email
ORDER BY sum(oi.quantity * oi.unit_price) DESC, c.name ASC
LIMIT $4
`.trim(),
};

/** Keeps a missing column as null instead of dropping it from the row. */
function toSummaryRow(row: SqlRow): SqlRow {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, value ?? null]),
  );
}

/**
 * Returns one bounded summary for the company.
 *
 * The no-date path literally reuses the fixed question SQL; the dated path
 * uses the matching variant. Both return the same column aliases.
 */
export async function getSalesSummary(
  queryable: Queryable,
  orgId: string,
  input: SalesSummaryInput,
): Promise<SalesSummaryResult> {
  requireDateRange(input.from, input.to);

  const group = input.groupBy;
  const limits = SUMMARY_LIMITS[group];
  const limit = input.limit ?? limits.default;

  if (limit > limits.max) {
    throw new ToolInputError(
      `limit for ${group} summaries must be ${limits.max} or fewer.`,
    );
  }

  if (input.from === undefined && input.to === undefined) {
    const definition = BUSINESS_QUESTIONS[SUMMARY_QUESTION[group]];
    const { rows } = await queryable.query(definition.sql, [orgId]);
    const page = rows.slice(0, limit);

    return {
      groupBy: group,
      columns: [...definition.answerColumns],
      rows: page.map(toSummaryRow),
      rowCount: page.length,
      limit,
      note:
        rows.length > limit
          ? `Showing ${limit} of ${rows.length} row(s); the fixed query caps at ${definition.resultCap}.`
          : null,
    };
  }

  const { rows } = await queryable.query(SUMMARY_SQL[group], [
    orgId,
    input.from ?? null,
    input.to ?? null,
    limit + 1,
  ]);

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);

  return {
    groupBy: group,
    columns: [...SUMMARY_COLUMNS[group]],
    rows: page.map(toSummaryRow),
    rowCount: page.length,
    limit,
    note: hasMore
      ? "More groups match. Narrow the date range or lower the limit."
      : null,
  };
}

/** A compact text version beside the structured summary. */
export function renderSummaryText(result: SalesSummaryResult): string {
  const lines = [
    `Sales summary by ${result.groupBy} (${result.rowCount} row(s), limit ${result.limit}).`,
  ];

  if (result.rowCount === 0) {
    lines.push("No sales match these filters.");
  }

  for (const row of result.rows) {
    const values = result.columns.map((column) => {
      const value = row[column];
      return value === null || value === undefined ? "—" : String(value);
    });
    lines.push(`- ${values.join(" | ")}`);
  }

  if (result.note !== null) lines.push(result.note);

  return lines.join("\n");
}
