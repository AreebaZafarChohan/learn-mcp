/**
 * The year-end sales report: durable Workflow, its data shapes and its SQL.
 *
 * `start_sales_report` records a `sales_reports` row for the signed-in company
 * and user, then starts one `SalesReportWorkflow` instance whose ID is the
 * run ID. The Workflow reads the year's orders from Neon in pages, computes
 * totals by month, product and customer, saves the report, waits for an
 * approval event, and publishes only after re-checking the approver and the
 * starter against the sign-in database.
 *
 * The company always comes from the verified tenant context (the Workflow's
 * params or the tool's request), never from a tool argument. Every query is
 * filtered by `org_id` and runs inside the tenant transaction, so RLS and
 * the explicit filter agree.
 */

import { z } from "zod";
import type { Queryable, SqlRow } from "./sales-db.ts";
import { ToolInputError } from "./tool-inputs.ts";

/** Orders (order lines) fetched per Workflow page. */
export const REPORT_PAGE_SIZE = 500;

/** Safety cap on pages, so a runaway loop cannot exceed the Workflow budget. */
export const REPORT_MAX_PAGES = 20;

/** The event type `approve_report` sends and the Workflow waits for. */
export const REPORT_APPROVAL_EVENT = "report-approval";

/** How long a finished report waits for a manager's approval. */
export const REPORT_APPROVAL_TIMEOUT = "7 days";

/** Products and customers saved in the report itself. */
export const REPORT_SAVED_TOP = 10;

/** Products and customers shown in the short status summary. */
export const REPORT_SUMMARY_TOP = 5;

export const reportStatusSchema = z.enum([
  "in_progress",
  "waiting_for_approval",
  "completed",
  "refused",
  "failed",
]);

export type ReportStatus = z.infer<typeof reportStatusSchema>;

/** The Workflow's params: the step 7 tenant envelope plus the report year. */
export const salesReportParamsSchema = z
  .object({
    orgId: z.string().min(1),
    userId: z.string().min(1),
    requestId: z.string().min(1),
    year: z.number().int().min(2000).max(2100),
  })
  .strict();

export type SalesReportParams = z.infer<typeof salesReportParamsSchema>;

export const monthlyTotalSchema = z.object({
  month: z.string(),
  revenue: z.string(),
  orders: z.number().int(),
});

export type MonthlyTotal = z.infer<typeof monthlyTotalSchema>;

export const productTotalSchema = z.object({
  product: z.string(),
  revenue: z.string(),
  units: z.number().int(),
});

export type ProductTotal = z.infer<typeof productTotalSchema>;

export const customerTotalSchema = z.object({
  customerId: z.string(),
  customer: z.string(),
  revenue: z.string(),
  orders: z.number().int(),
});

export type CustomerTotal = z.infer<typeof customerTotalSchema>;

/** The report saved in `sales_reports.report`. */
export const salesReportSchema = z.object({
  year: z.number().int(),
  orderCount: z.number().int(),
  lineCount: z.number().int(),
  totalRevenue: z.string(),
  byMonth: z.array(monthlyTotalSchema),
  byProduct: z.array(productTotalSchema),
  byCustomer: z.array(customerTotalSchema),
});

export type SalesReport = z.infer<typeof salesReportSchema>;

/** The short view `get_report_status` returns to the model. */
export const reportSummarySchema = z.object({
  year: z.number().int(),
  orderCount: z.number().int(),
  totalRevenue: z.string(),
  byMonth: z.array(monthlyTotalSchema),
  topProducts: z.array(productTotalSchema),
  topCustomers: z.array(customerTotalSchema),
});

export type ReportSummary = z.infer<typeof reportSummarySchema>;

/* -------------------------------------------------------------------------- */
/* Tool schemas                                                               */
/* -------------------------------------------------------------------------- */

export const startSalesReportInputSchema = z
  .object({
    year: z
      .number()
      .int("Year must be a whole number.")
      .min(2000, "Year must be 2000 or later.")
      .max(2100, "Year must be 2100 or earlier.")
      .describe("Calendar year to report on, for example 2026."),
  })
  .strict();

export type StartSalesReportInput = z.infer<typeof startSalesReportInputSchema>;

export const startSalesReportOutputSchema = z.object({
  runId: z.string(),
  year: z.number().int(),
  status: z.literal("in_progress"),
  currentStep: z.string(),
});

export type StartSalesReportResult = z.infer<
  typeof startSalesReportOutputSchema
>;

export const getReportStatusInputSchema = z
  .object({
    runId: z
      .string()
      .min(1, "The run ID is empty. Pass the runId returned by start_sales_report.")
      .max(100, "That run ID is too long to be a sales report run.")
      .describe("The run ID returned by start_sales_report."),
  })
  .strict();

export type GetReportStatusInput = z.infer<typeof getReportStatusInputSchema>;

export const getReportStatusOutputSchema = z.object({
  runId: z.string(),
  year: z.number().int(),
  status: reportStatusSchema,
  currentStep: z.string(),
  finished: z.boolean(),
  error: z.string().nullable(),
  stopReason: z.string().nullable(),
  reportSummary: reportSummarySchema.nullable(),
});

export type GetReportStatusResult = z.infer<
  typeof getReportStatusOutputSchema
>;

export const approveReportInputSchema = z
  .object({
    runId: z
      .string()
      .min(1, "The run ID is empty. Pass the runId returned by start_sales_report.")
      .max(100, "That run ID is too long to be a sales report run.")
      .describe("The run ID returned by start_sales_report."),
  })
  .strict();

export type ApproveReportInput = z.infer<typeof approveReportInputSchema>;

export const approveReportOutputSchema = z.object({
  runId: z.string(),
  status: z.literal("approval_sent"),
  message: z.string(),
});

export type ApproveReportResult = z.infer<typeof approveReportOutputSchema>;

/** The approval event payload the Workflow receives. */
export type ReportApprovalPayload = {
  approvedBy: string;
};

/* -------------------------------------------------------------------------- */
/* SQL                                                                        */
/* -------------------------------------------------------------------------- */

/** Records one report run before the Workflow is created. `$1` is the company. */
export const INSERT_SALES_REPORT_SQL = `
INSERT INTO public.sales_reports
  (org_id, report_id, run_id, created_by, request_id, year, status, current_step)
VALUES ($1, $2, $3, $4, $5, $6, 'in_progress', 'queued')
`.trim();

/** Advances the visible current step while the report is still being built. */
export const SET_REPORT_STEP_SQL = `
UPDATE public.sales_reports
SET current_step = $3, updated_at = now()
WHERE org_id = $1 AND run_id = $2 AND status = 'in_progress'
`.trim();

/**
 * One deterministic page of the year's order lines.
 *
 * `$1` company, `$2` year, `$3` page size, `$4` offset. The ordering covers
 * the whole key so two pages can never see the same line or skip one.
 */
export const REPORT_PAGE_SQL = `
SELECT o.order_id AS "orderId",
       to_char(o.order_date, 'YYYY-MM') AS month,
       o.customer_id AS "customerId",
       c.name AS "customer",
       p.product_id AS "productId",
       p.name AS "product",
       oi.quantity::int AS quantity,
       (oi.quantity * oi.unit_price)::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
  AND o.order_date >= make_date($2::int, 1, 1)
  AND o.order_date < make_date(($2::int + 1), 1, 1)
ORDER BY o.order_date ASC, o.order_id ASC, oi.product_id ASC
LIMIT $3 OFFSET $4
`.trim();

/**
 * Saves the computed report and moves the run to "waiting for approval".
 * Re-running the step with the same report is harmless: the row is updated
 * to the same values and nothing is duplicated.
 */
export const SAVE_SALES_REPORT_SQL = `
UPDATE public.sales_reports
SET report = $3::jsonb,
    status = 'waiting_for_approval',
    current_step = 'waiting_for_approval',
    updated_at = now()
WHERE org_id = $1 AND run_id = $2
  AND status IN ('in_progress', 'waiting_for_approval')
`.trim();

/** Ends a run that was not approved (timeout, bad event or lost authority). */
export const REFUSE_SALES_REPORT_SQL = `
UPDATE public.sales_reports
SET status = 'refused',
    stop_reason = $3,
    current_step = 'refused',
    updated_at = now()
WHERE org_id = $1 AND run_id = $2
  AND status IN ('in_progress', 'waiting_for_approval')
`.trim();

/** Ends a run whose Workflow failed after its retries. */
export const FAIL_SALES_REPORT_SQL = `
UPDATE public.sales_reports
SET status = 'failed',
    stop_reason = $1,
    current_step = 'failed',
    updated_at = now()
WHERE org_id = $2 AND run_id = $3
  AND status IN ('in_progress', 'waiting_for_approval')
`.trim();

/**
 * Publishes an approved report. Safe to retry: an already-completed row stays
 * completed and keeps the first approval time (COALESCE), and a run that was
 * refused is never published because only waiting/completed rows are updated.
 */
export const PUBLISH_SALES_REPORT_SQL = `
UPDATE public.sales_reports
SET status = 'completed',
    current_step = 'completed',
    approved_by = COALESCE(approved_by, $3),
    approved_at = COALESCE(approved_at, now()),
    updated_at = now()
WHERE org_id = $1 AND run_id = $2
  AND status IN ('waiting_for_approval', 'completed')
`.trim();

/**
 * Reads one report run for the signed-in company. The company filter is the
 * tenant isolation boundary: another company's run ID reads as not found.
 */
export const READ_SALES_REPORT_SQL = `
SELECT run_id AS "runId",
       year::int AS year,
       status,
       current_step AS "currentStep",
       stop_reason AS "stopReason",
       report,
       approved_by AS "approvedBy"
FROM public.sales_reports
WHERE org_id = $1 AND run_id = $2
`.trim();

/* -------------------------------------------------------------------------- */
/* Pure report computation                                                    */
/* -------------------------------------------------------------------------- */

/** One order line read from a page of the year's orders. */
export type ReportLine = {
  orderId: string;
  month: string;
  customerId: string;
  customer: string;
  productId: string;
  product: string;
  quantity: number;
  revenueCents: number;
};

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/** Converts a numeric(14,2) string or number into whole cents. */
export function toCents(value: unknown): number {
  return Math.round(asNumber(value) * 100);
}

export function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function toReportLine(row: SqlRow): ReportLine {
  return {
    orderId: asText(row.orderId),
    month: asText(row.month),
    customerId: asText(row.customerId),
    customer: asText(row.customer),
    productId: asText(row.productId),
    product: asText(row.product),
    quantity: asNumber(row.quantity),
    revenueCents: toCents(row.revenue),
  };
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

/**
 * Computes the year's report from the pages of order lines.
 *
 * Pure and deterministic: the same lines always give the same report, so a
 * retried compute step or a replayed run produces the identical result.
 */
export function computeSalesReport(
  year: number,
  lines: readonly ReportLine[],
): SalesReport {
  const monthCents = new Array<number>(12).fill(0);
  const monthOrders = Array.from(
    { length: 12 },
    () => new Set<string>(),
  );
  const products = new Map<
    string,
    { product: string; cents: number; units: number }
  >();
  const customers = new Map<
    string,
    { customerId: string; customer: string; cents: number; orders: Set<string> }
  >();
  const allOrders = new Set<string>();

  for (const line of lines) {
    const monthIndex = Number(line.month.slice(5, 7)) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      monthCents[monthIndex] += line.revenueCents;
      monthOrders[monthIndex].add(line.orderId);
    }

    const product = products.get(line.productId) ?? {
      product: line.product,
      cents: 0,
      units: 0,
    };
    product.cents += line.revenueCents;
    product.units += line.quantity;
    products.set(line.productId, product);

    const customer = customers.get(line.customerId) ?? {
      customerId: line.customerId,
      customer: line.customer,
      cents: 0,
      orders: new Set<string>(),
    };
    customer.cents += line.revenueCents;
    customer.orders.add(line.orderId);
    customers.set(line.customerId, customer);

    if (line.orderId !== "") allOrders.add(line.orderId);
  }

  const byMonth: MonthlyTotal[] = monthCents.map((cents, index) => ({
    month: `${year}-${String(index + 1).padStart(2, "0")}`,
    revenue: formatCents(cents),
    orders: monthOrders[index].size,
  }));

  const byProduct: ProductTotal[] = [...products.values()]
    .sort(
      (left, right) =>
        right.cents - left.cents ||
        compareText(left.product, right.product),
    )
    .slice(0, REPORT_SAVED_TOP)
    .map((product) => ({
      product: product.product,
      revenue: formatCents(product.cents),
      units: product.units,
    }));

  const byCustomer: CustomerTotal[] = [...customers.values()]
    .sort(
      (left, right) =>
        right.cents - left.cents ||
        compareText(left.customer, right.customer),
    )
    .slice(0, REPORT_SAVED_TOP)
    .map((customer) => ({
      customerId: customer.customerId,
      customer: customer.customer,
      revenue: formatCents(customer.cents),
      orders: customer.orders.size,
    }));

  return {
    year,
    orderCount: allOrders.size,
    lineCount: lines.length,
    totalRevenue: formatCents(
      monthCents.reduce((total, cents) => total + cents, 0),
    ),
    byMonth,
    byProduct,
    byCustomer,
  };
}

/** The short summary returned by `get_report_status`. */
export function summarizeReport(report: SalesReport): ReportSummary {
  return {
    year: report.year,
    orderCount: report.orderCount,
    totalRevenue: report.totalRevenue,
    byMonth: report.byMonth,
    topProducts: report.byProduct.slice(0, REPORT_SUMMARY_TOP),
    topCustomers: report.byCustomer.slice(0, REPORT_SUMMARY_TOP),
  };
}

/* -------------------------------------------------------------------------- */
/* Database helpers                                                           */
/* -------------------------------------------------------------------------- */

/** A fresh run ID, generated by the server and never accepted from the model. */
export function newRunId(): string {
  return crypto.randomUUID();
}

/** A fresh report ID, generated by the server. */
export function newReportId(): string {
  return crypto.randomUUID();
}

export async function recordSalesReport(
  queryable: Queryable,
  params: {
    orgId: string;
    reportId: string;
    runId: string;
    userId: string;
    requestId: string;
    year: number;
  },
): Promise<void> {
  await queryable.query(INSERT_SALES_REPORT_SQL, [
    params.orgId,
    params.reportId,
    params.runId,
    params.userId,
    params.requestId,
    params.year,
  ]);
}

export async function setReportStep(
  queryable: Queryable,
  orgId: string,
  runId: string,
  step: string,
): Promise<void> {
  await queryable.query(SET_REPORT_STEP_SQL, [orgId, runId, step]);
}

/** Reads one page of the year's order lines. */
export async function loadReportPage(
  queryable: Queryable,
  orgId: string,
  year: number,
  page: number,
): Promise<ReportLine[]> {
  const result = await queryable.query(REPORT_PAGE_SQL, [
    orgId,
    year,
    REPORT_PAGE_SIZE,
    (page - 1) * REPORT_PAGE_SIZE,
  ]);
  return result.rows.map(toReportLine);
}

export async function saveSalesReport(
  queryable: Queryable,
  orgId: string,
  runId: string,
  report: SalesReport,
): Promise<void> {
  await queryable.query(SAVE_SALES_REPORT_SQL, [
    orgId,
    runId,
    JSON.stringify(report),
  ]);
}

export async function markReportRefused(
  queryable: Queryable,
  orgId: string,
  runId: string,
  reason: string,
): Promise<void> {
  await queryable.query(REFUSE_SALES_REPORT_SQL, [orgId, runId, reason]);
}

export async function markReportFailed(
  queryable: Queryable,
  orgId: string,
  runId: string,
  reason: string,
): Promise<void> {
  await queryable.query(FAIL_SALES_REPORT_SQL, [reason, orgId, runId]);
}

export async function publishSalesReport(
  queryable: Queryable,
  orgId: string,
  runId: string,
  approverId: string,
): Promise<void> {
  await queryable.query(PUBLISH_SALES_REPORT_SQL, [orgId, runId, approverId]);
}

export type SalesReportRecord = {
  runId: string;
  year: number;
  status: ReportStatus;
  currentStep: string;
  stopReason: string | null;
  report: SalesReport | null;
  approvedBy: string | null;
};

function parseStoredReport(value: unknown): SalesReport | null {
  if (value === null || value === undefined) return null;
  let candidate = value;
  if (typeof value === "string") {
    try {
      candidate = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const parsed = salesReportSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

/**
 * Reads one report run for the signed-in company. A missing row and another
 * company's run both come back as null, so the caller cannot tell them apart.
 */
export async function readSalesReport(
  queryable: Queryable,
  orgId: string,
  runId: string,
): Promise<SalesReportRecord | null> {
  const result = await queryable.query(READ_SALES_REPORT_SQL, [orgId, runId]);
  const row: SqlRow | undefined = result.rows[0];
  if (row === undefined) return null;

  const status = reportStatusSchema.safeParse(row.status);
  if (!status.success) {
    throw new Error("The sales report has an unknown status.");
  }

  const stopReason =
    typeof row.stopReason === "string" && row.stopReason !== ""
      ? row.stopReason
      : null;

  return {
    runId: asText(row.runId),
    year: asNumber(row.year),
    status: status.data,
    currentStep: asText(row.currentStep),
    stopReason,
    report: parseStoredReport(row.report),
    approvedBy:
      typeof row.approvedBy === "string" && row.approvedBy !== ""
        ? row.approvedBy
        : null,
  };
}

export function toStatusResult(
  record: SalesReportRecord,
): GetReportStatusResult {
  const finished =
    record.status === "completed" ||
    record.status === "refused" ||
    record.status === "failed";

  const error =
    record.status === "failed" || record.status === "refused"
      ? (record.stopReason ?? "The report job ended before it finished.")
      : null;

  return {
    runId: record.runId,
    year: record.year,
    status: record.status,
    currentStep: record.currentStep,
    finished,
    error,
    stopReason: record.stopReason,
    reportSummary:
      record.report === null ? null : summarizeReport(record.report),
  };
}

/** Throws a safe, user-fixable error when a run cannot be found. */
export function requireReportRecord(
  record: SalesReportRecord | null,
  runId: string,
): SalesReportRecord {
  if (record === null) {
    throw new ToolInputError(
      `Report run "${runId}" was not found for your account.`,
    );
  }
  return record;
}

/* -------------------------------------------------------------------------- */
/* Text renderers                                                             */
/* -------------------------------------------------------------------------- */

export function renderStartText(result: StartSalesReportResult): string {
  return (
    `Started the ${result.year} sales report (run ${result.runId}). ` +
    "It is being built in the background. Call get_report_status with this " +
    "runId to check its progress; when it is ready, an admin can approve it " +
    "with approve_report."
  );
}

export function renderStatusText(result: GetReportStatusResult): string {
  const lines = [
    `Report run ${result.runId} (${result.year}): ${result.status}.`,
    `Current step: ${result.currentStep}.`,
  ];

  if (result.stopReason !== null) {
    lines.push(`Reason: ${result.stopReason}`);
  }

  if (result.reportSummary !== null) {
    const summary = result.reportSummary;
    lines.push(
      `Total revenue: ${summary.totalRevenue} across ${summary.orderCount} order(s).`,
    );
    if (summary.topProducts.length > 0) {
      lines.push("Top products:");
      for (const product of summary.topProducts.slice(0, 3)) {
        lines.push(
          `- ${product.product}: ${product.revenue} (${product.units} units)`,
        );
      }
    }
    if (summary.topCustomers.length > 0) {
      lines.push("Top customers:");
      for (const customer of summary.topCustomers.slice(0, 3)) {
        lines.push(
          `- ${customer.customer}: ${customer.revenue} (${customer.orders} orders)`,
        );
      }
    }
  }

  if (result.status === "waiting_for_approval") {
    lines.push(
      "The report is waiting for an admin's approval; call approve_report " +
        "with this runId to approve it.",
    );
  } else if (result.status === "in_progress") {
    lines.push("The report is still being built; check again shortly.");
  } else if (result.status === "completed") {
    lines.push("The report has been approved and published.");
  }

  return lines.join("\n");
}

export function renderApprovalText(result: ApproveReportResult): string {
  return (
    `Approval sent for report run ${result.runId}. ` +
    "The job will re-check the approver's role and the starter's membership " +
    "before publishing; call get_report_status to see the result."
  );
}
