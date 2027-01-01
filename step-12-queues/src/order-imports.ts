/**
 * Shared shapes, limits and CSV parsing for `bulk_import_orders`.
 *
 * The tool and its queue consumer both use these functions, so what the tool
 * accepts and what the consumer validates can never drift apart. Nothing here
 * reads a company or user ID from the CSV: the company and user travel only in
 * the tenant envelope built from the verified request.
 */

import { z } from "zod";
import type { TenantEnvelope } from "./tenancy.ts";
import { isIsoDate, ToolInputError } from "./tool-inputs.ts";

/** One CSV row creates one order with one line for the signed-in company. */
export const IMPORT_HEADER = [
  "order_date",
  "customer_id",
  "product_id",
  "quantity",
] as const;

export const IMPORT_HEADER_LINE = IMPORT_HEADER.join(",");

/** Rows per queue message. */
export const IMPORT_BATCH_SIZE = 50;

/** The most data rows one import may hold. */
export const IMPORT_MAX_ROWS = 500;

/** The most CSV text (UTF-8 bytes) one tool call may carry. */
export const IMPORT_MAX_CSV_BYTES = 32 * 1024;

/** The largest quantity one line may hold, matching create_order. */
export const IMPORT_MAX_QUANTITY = 1000;

const IDENTIFIER_MAX = 128;

/** The kind stamp on every order-import queue message. */
export const IMPORT_MESSAGE_KIND = "order_import_batch";

/** Why a row with no result yet is marked failed when its message is in the DLQ. */
export const IMPORT_DLQ_FAILURE_REASON =
  "The batch kept failing after several retries and was moved to the " +
  "dead-letter queue, so this row was not imported.";

/** Why an import is refused when the user who started it lost authority. */
export const IMPORT_REFUSED_MEMBER_REASON =
  "The user who started this import is no longer a member of this company.";
export const IMPORT_REFUSED_ROLE_REASON =
  "The user who started this import no longer has a role that may import orders.";

const IMPORT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Input schema for a UUID import ID. Normalizes to lowercase. */
export const importIdSchema = z
  .string()
  .regex(
    IMPORT_ID_PATTERN,
    "importId must be a UUID returned by bulk_import_orders.",
  )
  .transform((value) => value.toLowerCase());

/** One data row carried in a queue message. */
export type OrderImportRow = {
  /** The line number in the CSV file; the header is line 1. */
  rowNumber: number;
  line: string;
};

/** A slice of rows sent together in one queue message. */
export type OrderImportBatch = {
  batchNumber: number;
  totalBatches: number;
  rows: OrderImportRow[];
};

/** One queue message: a batch of rows plus the tenant envelope. */
export type OrderImportMessage = {
  kind: typeof IMPORT_MESSAGE_KIND;
  importId: string;
  batchNumber: number;
  totalBatches: number;
  envelope: TenantEnvelope;
  rows: OrderImportRow[];
};

/** A row that parsed cleanly into the four CSV columns. */
export type OrderImportRowData = {
  orderDate: string;
  customerId: string;
  productId: string;
  quantity: number;
};

export type OrderImportRowValidation =
  | { ok: true; data: OrderImportRowData }
  | { ok: false; reason: string };

/** The result of checking and splitting the CSV; no database call yet. */
export type PreparedOrderImport = {
  totalRows: number;
  batchCount: number;
  batches: OrderImportBatch[];
};

/** A parsed CSV line. Errors explain what is wrong without echoing content. */
export type CsvLineParse =
  | { ok: true; fields: string[] }
  | { ok: false; reason: string };

/**
 * Parses one CSV line with comma separators and double-quote quoting.
 *
 * Quoted fields may contain commas and doubled quotes (`""`). A quoted field
 * may not contain a line break: the tool splits the upload into lines before
 * batching, so each row stays on one line. Fields are trimmed after parsing.
 */
export function parseCsvLine(line: string): CsvLineParse {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  let quotedField = false;
  let fieldStart = true;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];

    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
      continue;
    }

    if (char === ",") {
      fields.push(current.trim());
      current = "";
      fieldStart = true;
      quotedField = false;
      continue;
    }

    if (char === '"') {
      if (!fieldStart || current.trim() !== "" || quotedField) {
        return {
          ok: false,
          reason: 'A quote appears inside an unquoted field. Wrap the whole field in quotes and double any quote inside it.',
        };
      }
      inQuotes = true;
      quotedField = true;
      fieldStart = false;
      continue;
    }

    if (char !== " " && char !== "\t") {
      if (quotedField) {
        return {
          ok: false,
          reason: "A quoted field has text after its closing quote before the comma.",
        };
      }
      fieldStart = false;
    }

    current += char;
  }

  if (inQuotes) {
    return { ok: false, reason: "A quoted field is missing its closing quote." };
  }

  fields.push(current.trim());
  return { ok: true, fields };
}

/** Removes a leading UTF-8 byte order mark, if a spreadsheet added one. */
function stripBom(text: string): string {
  return text.startsWith("\uFEFF") ? text.slice(1) : text;
}

function sameHeader(fields: string[]): boolean {
  if (fields.length !== IMPORT_HEADER.length) return false;
  return fields.every(
    (field, index) => field.trim().toLowerCase() === IMPORT_HEADER[index],
  );
}

/**
 * Checks the CSV header and limits, then splits data rows into batches.
 *
 * The row count limit is checked before any queue message is built, and the
 * byte limit is measured on the UTF-8 text so multi-byte characters cannot
 * slip past the character limit.
 */
export function prepareOrderImport(csv: string): PreparedOrderImport {
  if (typeof csv !== "string" || csv.trim() === "") {
    throw new ToolInputError("The CSV text is empty. Provide a header and at least one row.");
  }

  const bytes = new TextEncoder().encode(csv).length;
  if (bytes > IMPORT_MAX_CSV_BYTES) {
    throw new ToolInputError(
      `The CSV is too large (${bytes} bytes). The limit is ${IMPORT_MAX_CSV_BYTES} bytes ` +
        `(at most ${IMPORT_MAX_ROWS} rows). Split the file and import it in smaller parts.`,
    );
  }

  const normalized = stripBom(csv);
  const lines = normalized.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  if (lines.length === 0) {
    throw new ToolInputError(
      "The CSV text is empty. The first line must be the header " +
        `${IMPORT_HEADER_LINE} followed by at least one data row.`,
    );
  }

  const header = parseCsvLine(lines[0] ?? "");
  if (!header.ok || !sameHeader(header.fields)) {
    throw new ToolInputError(
      `The first line must be the header ${IMPORT_HEADER_LINE}. ` +
        "Use those four columns in that order, and put the header on line 1.",
    );
  }

  const dataLines = lines.slice(1);
  if (dataLines.length === 0) {
    throw new ToolInputError(
      "The CSV has no data rows after the header. Add at least one order row.",
    );
  }
  if (dataLines.length > IMPORT_MAX_ROWS) {
    throw new ToolInputError(
      `The CSV has ${dataLines.length} data rows. The limit is ${IMPORT_MAX_ROWS} rows per import. ` +
        "Split the file and import it in smaller parts.",
    );
  }

  const rows: OrderImportRow[] = dataLines.map((line, index) => ({
    rowNumber: index + 2,
    line,
  }));

  const batches: OrderImportBatch[] = [];
  for (let start = 0; start < rows.length; start += IMPORT_BATCH_SIZE) {
    const slice = rows.slice(start, start + IMPORT_BATCH_SIZE);
    batches.push({
      batchNumber: batches.length + 1,
      totalBatches: Math.ceil(rows.length / IMPORT_BATCH_SIZE),
      rows: slice,
    });
  }

  return {
    totalRows: rows.length,
    batchCount: batches.length,
    batches,
  };
}

/**
 * Validates one CSV line before any database lookup.
 *
 * The same checks run in the consumer for every message, because the queue
 * can deliver a message produced by an older version of the tool or by a bug.
 */
export function validateOrderImportRow(line: string): OrderImportRowValidation {
  if (line.trim() === "") {
    return { ok: false, reason: "The row is empty." };
  }

  const parsed = parseCsvLine(line);
  if (!parsed.ok) {
    return { ok: false, reason: `Could not read the row as CSV: ${parsed.reason}` };
  }

  const fields = parsed.fields;
  if (fields.length !== IMPORT_HEADER.length) {
    return {
      ok: false,
      reason:
        `Expected ${IMPORT_HEADER.length} columns (${IMPORT_HEADER_LINE}) ` +
        `but found ${fields.length}.`,
    };
  }

  const [orderDate, customerId, productId, quantityText] = fields;

  if (!isIsoDate(orderDate ?? "")) {
    return {
      ok: false,
      reason: "order_date must be a real date in YYYY-MM-DD form.",
    };
  }

  if ((customerId ?? "") === "") {
    return { ok: false, reason: "customer_id is required." };
  }
  if ((customerId ?? "").length > IDENTIFIER_MAX) {
    return {
      ok: false,
      reason: `customer_id must be ${IDENTIFIER_MAX} characters or fewer.`,
    };
  }

  if ((productId ?? "") === "") {
    return { ok: false, reason: "product_id is required." };
  }
  if ((productId ?? "").length > IDENTIFIER_MAX) {
    return {
      ok: false,
      reason: `product_id must be ${IDENTIFIER_MAX} characters or fewer.`,
    };
  }

  if (!/^[1-9][0-9]*$/.test(quantityText ?? "")) {
    return {
      ok: false,
      reason: `quantity must be a whole number from 1 to ${IMPORT_MAX_QUANTITY}.`,
    };
  }
  const quantity = Number(quantityText);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > IMPORT_MAX_QUANTITY) {
    return {
      ok: false,
      reason: `quantity must be a whole number from 1 to ${IMPORT_MAX_QUANTITY}.`,
    };
  }

  return {
    ok: true,
    data: {
      orderDate: orderDate ?? "",
      customerId: customerId ?? "",
      productId: productId ?? "",
      quantity,
    },
  };
}

/** Builds the queue messages for one import, wrapping each batch in the envelope. */
export function buildImportBatchMessages(
  importId: string,
  envelope: TenantEnvelope,
  batches: readonly OrderImportBatch[],
): OrderImportMessage[] {
  return batches.map((batch) => ({
    kind: IMPORT_MESSAGE_KIND,
    importId,
    batchNumber: batch.batchNumber,
    totalBatches: batch.totalBatches,
    envelope: { ...envelope },
    rows: batch.rows.map((row) => ({ ...row })),
  }));
}

/** A message that is not a valid order-import batch. Never retried. */
export class InvalidImportMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidImportMessageError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown, maxLength = 512): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > maxLength) return undefined;
  return value;
}

/**
 * Validates one queue message body before the consumer touches the database.
 *
 * The envelope fields are only trusted after the consumer re-checks membership
 * and the import row; this function just proves the message has the shape the
 * producer promised. A malformed message can never be fixed by retrying, so it
 * raises `InvalidImportMessageError` and the handler acknowledges it.
 */
export function parseImportMessage(body: unknown): OrderImportMessage {
  if (!isRecord(body)) {
    throw new InvalidImportMessageError("The queue message is not an object.");
  }
  if (body.kind !== IMPORT_MESSAGE_KIND) {
    throw new InvalidImportMessageError("The queue message has an unknown kind.");
  }

  const importId =
    typeof body.importId === "string" && IMPORT_ID_PATTERN.test(body.importId)
      ? body.importId.toLowerCase()
      : undefined;
  if (importId === undefined) {
    throw new InvalidImportMessageError("The queue message has no valid import ID.");
  }

  const batchNumber = body.batchNumber;
  const totalBatches = body.totalBatches;
  if (
    typeof batchNumber !== "number" ||
    !Number.isInteger(batchNumber) ||
    batchNumber < 1 ||
    typeof totalBatches !== "number" ||
    !Number.isInteger(totalBatches) ||
    totalBatches < 1 ||
    batchNumber > totalBatches
  ) {
    throw new InvalidImportMessageError("The queue message has no valid batch number.");
  }

  const envelope = body.envelope;
  if (!isRecord(envelope)) {
    throw new InvalidImportMessageError("The queue message has no tenant envelope.");
  }
  const orgId = nonEmptyString(envelope.orgId);
  const userId = nonEmptyString(envelope.userId);
  const requestId = nonEmptyString(envelope.requestId);
  if (orgId === undefined || userId === undefined || requestId === undefined) {
    throw new InvalidImportMessageError("The queue message's tenant envelope is incomplete.");
  }

  const rows = body.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > IMPORT_BATCH_SIZE) {
    throw new InvalidImportMessageError("The queue message has no valid row batch.");
  }

  const seen = new Set<number>();
  const parsedRows: OrderImportRow[] = [];
  for (const row of rows) {
    if (!isRecord(row)) {
      throw new InvalidImportMessageError("A queue message row is not an object.");
    }
    const rowNumber = row.rowNumber;
    const line = row.line;
    if (
      typeof rowNumber !== "number" ||
      !Number.isInteger(rowNumber) ||
      rowNumber < 2 ||
      typeof line !== "string" ||
      line.length > IMPORT_MAX_CSV_BYTES ||
      seen.has(rowNumber)
    ) {
      throw new InvalidImportMessageError("A queue message row is malformed.");
    }
    seen.add(rowNumber);
    parsedRows.push({ rowNumber, line });
  }

  return {
    kind: IMPORT_MESSAGE_KIND,
    importId,
    batchNumber,
    totalBatches,
    envelope: { orgId, userId, requestId },
    rows: parsedRows,
  };
}

/** The deterministic order ID for one CSV row of one import. */
export function importOrderId(importId: string, rowNumber: number): string {
  return `IMP-${importId.toLowerCase()}-${rowNumber}`;
}
