/**
 * `bulk_import_orders` and `get_import_status`.
 *
 * Starting an import is small and quick: validate the CSV's header and limits,
 * record one row in `public.imports` inside a transaction scoped to the
 * signed-in company, then send one queue message per batch of 50 rows. Each
 * message carries the tenant envelope built from the verified request, so the
 * consumer never reads a company from the CSV.
 *
 * The database functions here take the company from the verified request (via
 * the server's `forTenant` wrapper), never from an argument supplied by the
 * model. Every import read or write also filters by `created_by`, so one
 * person cannot read or continue another person's import even in the same
 * company.
 */

import { z } from "zod";
import type { Queryable, SqlRow } from "./sales-db.ts";
import { ToolInputError } from "./tool-inputs.ts";
import {
  IMPORT_BATCH_SIZE,
  IMPORT_MAX_CSV_BYTES,
  IMPORT_MAX_ROWS,
  importIdSchema,
  type OrderImportMessage,
} from "./order-imports.ts";

/** How many failed rows `get_import_status` lists individually. */
export const IMPORT_FAILURE_DETAIL_LIMIT = 10;

/** How many distinct failure reasons the summary lists. */
export const IMPORT_FAILURE_SUMMARY_LIMIT = 5;

export const bulkImportOrdersInputSchema = z
  .object({
    csv: z
      .string()
      .min(1, "The CSV text is empty. Provide a header and at least one row.")
      .max(
        IMPORT_MAX_CSV_BYTES,
        `The CSV is too large. The limit is ${IMPORT_MAX_CSV_BYTES} bytes ` +
          `(at most ${IMPORT_MAX_ROWS} rows). Split the file and import it in ` +
          "smaller parts.",
      )
      .describe(
        "The CSV text. Line 1 must be the header " +
          "`order_date,customer_id,product_id,quantity`; each following line " +
          "creates one order for one product. Limits: " +
          `${IMPORT_MAX_ROWS} data rows and ${IMPORT_MAX_CSV_BYTES} bytes. ` +
          "A row with a bad date, quantity, or unknown customer/product is " +
          "reported as failed while the other rows still import.",
      ),
  })
  .strict();

export type BulkImportOrdersInput = z.infer<typeof bulkImportOrdersInputSchema>;

export const bulkImportOrdersOutputSchema = z.object({
  importId: z.string(),
  status: z.literal("in_progress"),
  totalRows: z.number().int(),
  batchCount: z.number().int(),
  batchSize: z.number().int(),
});

export type BulkImportOrdersResult = z.infer<
  typeof bulkImportOrdersOutputSchema
>;

export const getImportStatusInputSchema = z
  .object({
    importId: importIdSchema.describe(
      "The import ID returned by bulk_import_orders.",
    ),
  })
  .strict();

export type GetImportStatusInput = z.infer<typeof getImportStatusInputSchema>;

export const importFailureSchema = z.object({
  rowNumber: z.number().int(),
  reason: z.string(),
});

export const importFailureSummarySchema = z.object({
  reason: z.string(),
  count: z.number().int(),
});

export const importStatusSchema = z.enum([
  "in_progress",
  "completed",
  "refused",
  "failed",
]);

export type ImportStatus = z.infer<typeof importStatusSchema>;

export const getImportStatusOutputSchema = z.object({
  importId: z.string(),
  status: importStatusSchema,
  finished: z.boolean(),
  totalRows: z.number().int(),
  rowsDone: z.number().int(),
  rowsFailed: z.number().int(),
  rowsPending: z.number().int(),
  stopReason: z.string().nullable(),
  failures: z.array(importFailureSchema),
  failuresTruncated: z.boolean(),
  failureSummary: z.array(importFailureSummarySchema),
});

export type GetImportStatusResult = z.infer<typeof getImportStatusOutputSchema>;

/* -------------------------------------------------------------------------- */
/* Producer SQL                                                               */
/* -------------------------------------------------------------------------- */

/** Records one import before any batch is queued. `$1` is the verified company. */
export const INSERT_IMPORT_SQL = `
INSERT INTO public.imports
  (org_id, import_id, created_by, request_id, total_rows)
VALUES ($1, $2, $3, $4, $5)
`.trim();

/** Marks an import that could not be queued; it never ran any rows. */
export const MARK_IMPORT_FAILED_SQL = `
UPDATE public.imports
SET status = 'failed', stop_reason = $3, updated_at = now()
WHERE org_id = $1 AND import_id = $2 AND status = 'in_progress'
`.trim();

/** A fresh import ID, generated on the server, never accepted from the caller. */
export function newImportId(): string {
  return crypto.randomUUID();
}

/** Stores the import row inside the caller's tenant transaction. */
export async function recordOrderImport(
  queryable: Queryable,
  params: {
    orgId: string;
    importId: string;
    userId: string;
    requestId: string;
    totalRows: number;
  },
): Promise<void> {
  await queryable.query(INSERT_IMPORT_SQL, [
    params.orgId,
    params.importId,
    params.userId,
    params.requestId,
    params.totalRows,
  ]);
}

/** Marks the import `failed` when queueing its batches did not succeed. */
export async function markImportFailed(
  queryable: Queryable,
  orgId: string,
  importId: string,
  reason: string,
): Promise<void> {
  await queryable.query(MARK_IMPORT_FAILED_SQL, [orgId, importId, reason]);
}

/** Sends every batch message to the order-import queue in one call. */
export async function sendImportBatches(
  queue: Pick<Queue<unknown>, "sendBatch">,
  messages: readonly OrderImportMessage[],
): Promise<void> {
  if (messages.length === 0) return;
  await queue.sendBatch(messages.map((body) => ({ body })));
}

/* -------------------------------------------------------------------------- */
/* Status SQL                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Reads one import, filtered by company and by the user who created it.
 * A missing row and another user's import look the same on purpose.
 */
export const IMPORT_STATUS_HEADER_SQL = `
SELECT import_id::text AS "importId",
       status,
       total_rows::int AS "totalRows",
       stop_reason AS "stopReason"
FROM public.imports
WHERE org_id = $1 AND import_id = $2 AND created_by = $3
`.trim();

/** Counts recorded rows by outcome; rows without a result stay pending. */
export const IMPORT_STATUS_COUNTS_SQL = `
SELECT count(*) FILTER (WHERE outcome = 'done')::int AS "rowsDone",
       count(*) FILTER (WHERE outcome = 'failed')::int AS "rowsFailed"
FROM public.import_rows
WHERE org_id = $1 AND import_id = $2
`.trim();

/** The first few failed rows, for a readable list. */
export const IMPORT_STATUS_FAILURES_SQL = `
SELECT row_number::int AS "rowNumber", reason
FROM public.import_rows
WHERE org_id = $1 AND import_id = $2 AND outcome = 'failed'
ORDER BY row_number ASC
LIMIT $3
`.trim();

/** Failed rows grouped by reason, so even many failures fit in a short reply. */
export const IMPORT_STATUS_SUMMARY_SQL = `
SELECT reason, count(*)::int AS count
FROM public.import_rows
WHERE org_id = $1 AND import_id = $2 AND outcome = 'failed'
GROUP BY reason
ORDER BY count(*) DESC, reason ASC
LIMIT $3
`.trim();

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Reads the status of one import owned by the signed-in user.
 *
 * The response stays small however large the import is: detail for at most
 * `IMPORT_FAILURE_DETAIL_LIMIT` failed rows, plus a grouped summary of at most
 * `IMPORT_FAILURE_SUMMARY_LIMIT` reasons.
 */
export async function readImportStatus(
  queryable: Queryable,
  orgId: string,
  userId: string,
  importId: string,
): Promise<GetImportStatusResult> {
  const header = await queryable.query(IMPORT_STATUS_HEADER_SQL, [
    orgId,
    importId,
    userId,
  ]);
  const row: SqlRow | undefined = header.rows[0];
  if (row === undefined) {
    throw new ToolInputError(
      `Import "${importId}" was not found for your account.`,
    );
  }

  const status = importStatusSchema.safeParse(row.status);
  if (!status.success) {
    throw new Error("The import has an unknown status.");
  }

  const totalRows = asNumber(row.totalRows);
  const counts = await queryable.query(IMPORT_STATUS_COUNTS_SQL, [
    orgId,
    importId,
  ]);
  const countRow = counts.rows[0];
  const rowsDone = asNumber(countRow?.rowsDone);
  const rowsFailed = asNumber(countRow?.rowsFailed);
  const rowsPending = Math.max(0, totalRows - rowsDone - rowsFailed);

  let failures: Array<{ rowNumber: number; reason: string }> = [];
  let failureSummary: Array<{ reason: string; count: number }> = [];

  if (rowsFailed > 0) {
    const failureRows = await queryable.query(IMPORT_STATUS_FAILURES_SQL, [
      orgId,
      importId,
      IMPORT_FAILURE_DETAIL_LIMIT,
    ]);
    failures = failureRows.rows.map((failure) => ({
      rowNumber: asNumber(failure.rowNumber),
      reason: asText(failure.reason),
    }));

    const summaryRows = await queryable.query(IMPORT_STATUS_SUMMARY_SQL, [
      orgId,
      importId,
      IMPORT_FAILURE_SUMMARY_LIMIT,
    ]);
    failureSummary = summaryRows.rows.map((summary) => ({
      reason: asText(summary.reason),
      count: asNumber(summary.count),
    }));
  }

  const stopReason =
    typeof row.stopReason === "string" && row.stopReason !== ""
      ? row.stopReason
      : null;

  return {
    importId: asText(row.importId),
    status: status.data,
    finished: status.data !== "in_progress",
    totalRows,
    rowsDone,
    rowsFailed,
    rowsPending,
    stopReason,
    failures,
    failuresTruncated: rowsFailed > failures.length,
    failureSummary,
  };
}

/* -------------------------------------------------------------------------- */
/* Text renderers                                                             */
/* -------------------------------------------------------------------------- */

export function renderImportStartedText(result: BulkImportOrdersResult): string {
  return (
    `Started import ${result.importId} with ${result.totalRows} row(s) in ` +
    `${result.batchCount} batch(es) of up to ${result.batchSize}. ` +
    "The rows are processed in the background; call get_import_status with " +
    "this importId to see progress and any failed rows."
  );
}

export function renderImportStatusText(result: GetImportStatusResult): string {
  const lines = [
    `Import ${result.importId}: ${result.status}.`,
  ];

  if (result.stopReason !== null) {
    lines.push(`Reason: ${result.stopReason}`);
  }

  lines.push(
    `${result.rowsDone} done, ${result.rowsFailed} failed, ` +
      `${result.rowsPending} pending of ${result.totalRows} row(s).`,
  );

  if (result.rowsFailed > 0) {
    lines.push(
      result.failuresTruncated
        ? `Showing ${result.failures.length} of ${result.rowsFailed} failed rows:`
        : "Failed rows:",
    );
    for (const failure of result.failures) {
      lines.push(`- Row ${failure.rowNumber}: ${failure.reason}`);
    }

    if (result.failureSummary.length > 0) {
      lines.push("Failures by reason:");
      for (const summary of result.failureSummary) {
        lines.push(`- ${summary.count} x ${summary.reason}`);
      }
    }
  }

  lines.push(
    result.finished
      ? "The import is finished."
      : "The import is still running; check again shortly.",
  );

  return lines.join("\n");
}
