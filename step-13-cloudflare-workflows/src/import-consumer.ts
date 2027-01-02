/**
 * Queue consumers for `bulk_import_orders`.
 *
 * Two consumers share the same message shape:
 *
 * 1. The main consumer runs one batch of up to 50 CSV rows. It proves the
 *    import belongs to the company and user named in the message's tenant
 *    envelope, re-checks the user's current membership and role in D1 right
 *    before writing (a removed or demoted user stops the import), then writes
 *    each valid row inside one tenant transaction. Invalid rows and missing
 *    customers/products are recorded in `import_rows` with a reason, so the
 *    other rows in the batch still succeed.
 *
 * 2. The dead-letter consumer handles messages that exhausted their retries.
 *    It marks every row in those messages as failed with a reason, so an
 *    import still finishes instead of waiting forever.
 *
 * Idempotency: `import_rows` has the key `(org_id, import_id, row_number)`.
 * Before processing a row the consumer checks for an existing result, and the
 * order ID is derived from the same import ID and row number, so a message
 * delivered twice never creates a second order.
 *
 * Errors that retry: a problem the next attempt could fix (database
 * connection, timeout, lock conflict, D1 outage, missing routing metadata a
 * deploy repairs). Errors that do not retry: a malformed message, an import
 * that does not exist or belongs to someone else, or a batch whose rows were
 * handled and recorded. The non-retryable cases are acknowledged explicitly.
 */

import {
  canImportOrders,
  parseRole,
  readMemberRole,
  type Role,
} from "./identity.ts";
import {
  IMPORT_DLQ_FAILURE_REASON,
  IMPORT_REFUSED_MEMBER_REASON,
  IMPORT_REFUSED_ROLE_REASON,
  importOrderId,
  parseImportMessage,
  validateOrderImportRow,
  type OrderImportMessage,
} from "./order-imports.ts";
import { failureForLog, type Queryable } from "./sales-db.ts";
import type { TenantDatabaseContext } from "./tenant-db.ts";
import {
  readTenantRoutingRecord,
  TenantRoutingError,
} from "./tenant-router.ts";

/** Delay before a failed main-queue message is retried. */
export const IMPORT_RETRY_DELAY_SECONDS = 30;

/** Delay before a failed dead-letter message is retried. */
export const IMPORT_DLQ_RETRY_DELAY_SECONDS = 60;

/** The minimal message surface the consumer uses (Cloudflare's Message fits). */
export type QueueMessageLike = {
  readonly body: unknown;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
};

/** What the consumer needs from the Worker runtime. Injectable for tests. */
export type ImportConsumerDeps = {
  /** The sign-in database, read fresh for membership, role and routing. */
  authDb: D1Database;
  /** Runs one transaction for the company in the context (production: forTenant). */
  forTenant: <T>(
    ctx: TenantDatabaseContext,
    run: (queryable: Queryable) => Promise<T>,
    options?: { readOnly?: boolean },
  ) => Promise<T>;
  /** Fixed, safe log sink; defaults to console.log. */
  log?: (message: string, fields?: Record<string, unknown>) => void;
};

export type ImportBatchSummary = {
  acknowledged: number;
  retried: number;
  ordersWritten: number;
  rowsFailed: number;
  refused: number;
};

const SUMMARY_EMPTY: ImportBatchSummary = {
  acknowledged: 0,
  retried: 0,
  ordersWritten: 0,
  rowsFailed: 0,
  refused: 0,
};

function log(
  deps: ImportConsumerDeps,
  message: string,
  fields?: Record<string, unknown>,
): void {
  if (deps.log !== undefined) {
    deps.log(message, fields);
    return;
  }
  if (fields === undefined) {
    console.log(message);
  } else {
    console.log(message, fields);
  }
}

/* -------------------------------------------------------------------------- */
/* SQL                                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Locks the import row for this transaction. Locking it serializes two
 * deliveries for the same import, so counts and completion are decided from
 * one consistent view.
 */
export const IMPORT_SELECT_FOR_UPDATE_SQL = `
SELECT import_id::text AS "importId",
       created_by AS "createdBy",
       status,
       total_rows::int AS "totalRows",
       stop_reason AS "stopReason"
FROM public.imports
WHERE org_id = $1 AND import_id = $2
FOR UPDATE
`.trim();

/** Stops an in-progress import when its user lost authority. */
export const IMPORT_REFUSE_SQL = `
UPDATE public.imports
SET status = 'refused', stop_reason = $3, updated_at = now()
WHERE org_id = $1 AND import_id = $2 AND status = 'in_progress'
`.trim();

/** The idempotency check: does this row already have a result? */
export const IMPORT_ROW_EXISTS_SQL = `
SELECT row_number::int AS "rowNumber"
FROM public.import_rows
WHERE org_id = $1 AND import_id = $2 AND row_number = $3
`.trim();

export const IMPORT_CUSTOMER_EXISTS_SQL = `
SELECT customer_id AS "customerId"
FROM public.customers
WHERE org_id = $1 AND customer_id = $2
`.trim();

/** Reads the catalog price the order line will copy. */
export const IMPORT_PRODUCT_PRICE_SQL = `
SELECT price::numeric(10, 2)::text AS price
FROM public.products
WHERE org_id = $1 AND product_id = $2
`.trim();

/** The deterministic order ID keeps a retried row from creating a second order. */
export const IMPORT_INSERT_ORDER_SQL = `
INSERT INTO public.orders (org_id, order_id, order_date, customer_id)
VALUES ($1, $2, $3::date, $4)
`.trim();

export const IMPORT_INSERT_ITEM_SQL = `
INSERT INTO public.order_items
  (org_id, order_id, product_id, quantity, unit_price)
VALUES ($1, $2, $3, $4, $5::numeric)
`.trim();

export const IMPORT_RECORD_DONE_SQL = `
INSERT INTO public.import_rows
  (org_id, import_id, row_number, outcome, order_id)
VALUES ($1, $2, $3, 'done', $4)
`.trim();

export const IMPORT_RECORD_FAILED_SQL = `
INSERT INTO public.import_rows
  (org_id, import_id, row_number, outcome, reason)
VALUES ($1, $2, $3, 'failed', $4)
`.trim();

/** Marks the import completed once every row has a recorded result. */
export const IMPORT_COMPLETE_SQL = `
UPDATE public.imports AS i
SET status = 'completed', updated_at = now()
WHERE i.org_id = $1
  AND i.import_id = $2
  AND i.status = 'in_progress'
  AND (
    SELECT count(*)
    FROM public.import_rows AS r
    WHERE r.org_id = $1 AND r.import_id = $2
  ) >= i.total_rows
RETURNING i.import_id::text AS "importId"
`.trim();

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

type ImportStatus = "in_progress" | "completed" | "refused" | "failed";

type ImportJob = {
  importId: string;
  createdBy: string;
  status: ImportStatus;
  totalRows: number;
  stopReason: string | null;
};

const JOB_STATUSES: readonly ImportStatus[] = [
  "in_progress",
  "completed",
  "refused",
  "failed",
];

function readJob(row: Record<string, unknown> | undefined): ImportJob | undefined {
  if (row === undefined) return undefined;

  if (
    typeof row.importId !== "string" ||
    typeof row.createdBy !== "string" ||
    typeof row.status !== "string" ||
    !(JOB_STATUSES as readonly string[]).includes(row.status)
  ) {
    throw new Error("The import record has an unexpected shape.");
  }

  return {
    importId: row.importId,
    createdBy: row.createdBy,
    status: row.status as ImportStatus,
    totalRows: typeof row.totalRows === "number" ? row.totalRows : Number(row.totalRows),
    stopReason: typeof row.stopReason === "string" ? row.stopReason : null,
  };
}

/**
 * Reads the company's trusted routing record so the tenant transaction can
 * choose the right database. A missing or unreadable record throws, and the
 * message is retried rather than processed against a guessed database.
 */
async function tenantDatabaseFor(
  deps: ImportConsumerDeps,
  orgId: string,
): Promise<TenantDatabaseContext> {
  const routing = await readTenantRoutingRecord(deps.authDb, orgId);
  if (routing === null || routing.orgId !== orgId) {
    throw new TenantRoutingError(
      "The company has no usable routing record, so the import batch was not processed.",
    );
  }
  return { orgId, routing };
}

type Authority =
  | { allowed: true; role: Role }
  | { allowed: false; reason: string };

/**
 * Re-checks authority right before writing. The message's envelope carries
 * who started the import, not whether they still may act; D1 holds the truth.
 */
async function checkImportAuthority(
  deps: ImportConsumerDeps,
  orgId: string,
  userId: string,
): Promise<Authority> {
  const membership = await readMemberRole(deps.authDb, orgId, userId);
  if (membership === null) {
    return { allowed: false, reason: IMPORT_REFUSED_MEMBER_REASON };
  }

  const role = parseRole(membership.role);
  if (role === undefined || !canImportOrders(role)) {
    return { allowed: false, reason: IMPORT_REFUSED_ROLE_REASON };
  }

  return { allowed: true, role };
}

async function recordFailedRow(
  db: Queryable,
  orgId: string,
  importId: string,
  rowNumber: number,
  reason: string,
): Promise<void> {
  await db.query(IMPORT_RECORD_FAILED_SQL, [
    orgId,
    importId,
    rowNumber,
    reason,
  ]);
}

export type ImportMessageOutcome = {
  kind: "processed" | "skipped" | "refused";
  ordersWritten: number;
  rowsFailed: number;
};

/* -------------------------------------------------------------------------- */
/* Main queue                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Processes one order-import batch message.
 *
 * Everything from reading the import to writing its rows runs in one tenant
 * transaction with the company from the envelope. Row-level security applies
 * because `forTenant` sets `app.tenant_id` for the transaction, so an import or
 * customer from another company is invisible even if a message names it.
 */
export async function processOrderImportMessage(
  message: OrderImportMessage,
  deps: ImportConsumerDeps,
): Promise<ImportMessageOutcome> {
  const { envelope, importId } = message;

  // Authority is read from D1 before the transaction, then applied inside it.
  const dbContext = await tenantDatabaseFor(deps, envelope.orgId);
  const authority = await checkImportAuthority(
    deps,
    envelope.orgId,
    envelope.userId,
  );

  return deps.forTenant(dbContext, async (db) => {
    const lookup = await db.query(IMPORT_SELECT_FOR_UPDATE_SQL, [
      envelope.orgId,
      importId,
    ]);
    const job = readJob(lookup.rows[0]);

    // The import does not exist in this company, belongs to another user, or
    // is already finished or refused. Retrying cannot change that.
    if (
      job === undefined ||
      job.createdBy !== envelope.userId ||
      job.status !== "in_progress"
    ) {
      return { kind: "skipped", ordersWritten: 0, rowsFailed: 0 };
    }

    if (!authority.allowed) {
      await db.query(IMPORT_REFUSE_SQL, [
        envelope.orgId,
        importId,
        authority.reason,
      ]);
      return { kind: "refused", ordersWritten: 0, rowsFailed: 0 };
    }

    let ordersWritten = 0;
    let rowsFailed = 0;

    for (const row of message.rows) {
      const existing = await db.query(IMPORT_ROW_EXISTS_SQL, [
        envelope.orgId,
        importId,
        row.rowNumber,
      ]);
      if (existing.rows.length > 0) continue;

      const validation = validateOrderImportRow(row.line);
      if (!validation.ok) {
        await recordFailedRow(
          db,
          envelope.orgId,
          importId,
          row.rowNumber,
          validation.reason,
        );
        rowsFailed += 1;
        continue;
      }

      const data = validation.data;
      const customer = await db.query(IMPORT_CUSTOMER_EXISTS_SQL, [
        envelope.orgId,
        data.customerId,
      ]);
      if (customer.rows.length === 0) {
        await recordFailedRow(
          db,
          envelope.orgId,
          importId,
          row.rowNumber,
          `Customer "${data.customerId}" was not found in this company.`,
        );
        rowsFailed += 1;
        continue;
      }

      const product = await db.query(IMPORT_PRODUCT_PRICE_SQL, [
        envelope.orgId,
        data.productId,
      ]);
      const price = product.rows[0]?.price;
      if (
        product.rows.length === 0 ||
        (typeof price !== "string" && typeof price !== "number")
      ) {
        await recordFailedRow(
          db,
          envelope.orgId,
          importId,
          row.rowNumber,
          `Product "${data.productId}" was not found in this company.`,
        );
        rowsFailed += 1;
        continue;
      }

      const orderId = importOrderId(importId, row.rowNumber);
      await db.query(IMPORT_INSERT_ORDER_SQL, [
        envelope.orgId,
        orderId,
        data.orderDate,
        data.customerId,
      ]);
      await db.query(IMPORT_INSERT_ITEM_SQL, [
        envelope.orgId,
        orderId,
        data.productId,
        data.quantity,
        String(price),
      ]);
      await db.query(IMPORT_RECORD_DONE_SQL, [
        envelope.orgId,
        importId,
        row.rowNumber,
        orderId,
      ]);
      ordersWritten += 1;
    }

    await db.query(IMPORT_COMPLETE_SQL, [envelope.orgId, importId]);
    return { kind: "processed", ordersWritten, rowsFailed };
  });
}

/**
 * Handles one main-queue collection of messages.
 *
 * Each message is acknowledged or retried on its own: a bad message never
 * forces its neighbours to retry, and one row's data problem is recorded
 * rather than thrown away.
 */
export async function consumeOrderImportBatch(
  messages: readonly QueueMessageLike[],
  deps: ImportConsumerDeps,
): Promise<ImportBatchSummary> {
  const summary: ImportBatchSummary = { ...SUMMARY_EMPTY };

  for (const message of messages) {
    let parsed: OrderImportMessage;
    try {
      parsed = parseImportMessage(message.body);
    } catch (error) {
      // A malformed message can never be repaired by retrying it.
      log(deps, "order_import_message_invalid", {
        ...failureForLog(error),
      });
      message.ack();
      summary.acknowledged += 1;
      continue;
    }

    try {
      const outcome = await processOrderImportMessage(parsed, deps);
      message.ack();
      summary.acknowledged += 1;
      summary.ordersWritten += outcome.ordersWritten;
      summary.rowsFailed += outcome.rowsFailed;
      if (outcome.kind === "refused") {
        summary.refused += 1;
        log(deps, "order_import_refused", {
          importId: parsed.importId,
          batchNumber: parsed.batchNumber,
        });
      }
    } catch (error) {
      // A transient database or infrastructure problem: retry later. The
      // message's rows are safe to retry because every recorded row is
      // skipped by the idempotency check.
      log(deps, "order_import_message_retry", {
        importId: parsed.importId,
        batchNumber: parsed.batchNumber,
        ...failureForLog(error),
      });
      message.retry({ delaySeconds: IMPORT_RETRY_DELAY_SECONDS });
      summary.retried += 1;
    }
  }

  return summary;
}

/* -------------------------------------------------------------------------- */
/* Dead-letter queue                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Marks every unprocessed row of a dead-lettered message as failed.
 *
 * This writes no orders. It only records the outcome so the import's counts
 * reach its total and `get_import_status` can report the import as finished.
 * No authority re-check is needed because no business row is created here;
 * the company still comes from the envelope and row-level security applies.
 */
export async function processDeadLetterMessage(
  message: OrderImportMessage,
  deps: ImportConsumerDeps,
): Promise<ImportMessageOutcome> {
  const { envelope, importId } = message;
  const dbContext = await tenantDatabaseFor(deps, envelope.orgId);

  return deps.forTenant(dbContext, async (db) => {
    const lookup = await db.query(IMPORT_SELECT_FOR_UPDATE_SQL, [
      envelope.orgId,
      importId,
    ]);
    const job = readJob(lookup.rows[0]);
    if (
      job === undefined ||
      job.createdBy !== envelope.userId ||
      job.status !== "in_progress"
    ) {
      return { kind: "skipped", ordersWritten: 0, rowsFailed: 0 };
    }

    let rowsFailed = 0;
    for (const row of message.rows) {
      const existing = await db.query(IMPORT_ROW_EXISTS_SQL, [
        envelope.orgId,
        importId,
        row.rowNumber,
      ]);
      if (existing.rows.length > 0) continue;

      await recordFailedRow(
        db,
        envelope.orgId,
        importId,
        row.rowNumber,
        IMPORT_DLQ_FAILURE_REASON,
      );
      rowsFailed += 1;
    }

    await db.query(IMPORT_COMPLETE_SQL, [envelope.orgId, importId]);
    return { kind: "processed", ordersWritten: 0, rowsFailed };
  });
}

/** Handles one dead-letter-queue collection of messages. */
export async function consumeImportDeadLetterBatch(
  messages: readonly QueueMessageLike[],
  deps: ImportConsumerDeps,
): Promise<ImportBatchSummary> {
  const summary: ImportBatchSummary = { ...SUMMARY_EMPTY };

  for (const message of messages) {
    let parsed: OrderImportMessage;
    try {
      parsed = parseImportMessage(message.body);
    } catch (error) {
      log(deps, "order_import_dlq_message_invalid", {
        ...failureForLog(error),
      });
      message.ack();
      summary.acknowledged += 1;
      continue;
    }

    try {
      const outcome = await processDeadLetterMessage(parsed, deps);
      message.ack();
      summary.acknowledged += 1;
      summary.rowsFailed += outcome.rowsFailed;
    } catch (error) {
      log(deps, "order_import_dlq_message_retry", {
        importId: parsed.importId,
        batchNumber: parsed.batchNumber,
        ...failureForLog(error),
      });
      message.retry({ delaySeconds: IMPORT_DLQ_RETRY_DELAY_SECONDS });
      summary.retried += 1;
    }
  }

  return summary;
}
