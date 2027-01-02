import { describe, expect, it } from "vitest";
import {
  buildImportBatchMessages,
  IMPORT_BATCH_SIZE,
  IMPORT_HEADER_LINE,
  IMPORT_MAX_CSV_BYTES,
  IMPORT_MAX_QUANTITY,
  IMPORT_MAX_ROWS,
  IMPORT_MESSAGE_KIND,
  importIdSchema,
  importOrderId,
  InvalidImportMessageError,
  parseCsvLine,
  parseImportMessage,
  prepareOrderImport,
  validateOrderImportRow,
  type OrderImportMessage,
} from "../src/order-imports";
import type { TenantEnvelope } from "../src/tenancy";

const ENVELOPE: TenantEnvelope = {
  orgId: "org-a",
  userId: "user-a",
  requestId: "req-1",
};

function csvOf(rows: string[]): string {
  return [IMPORT_HEADER_LINE, ...rows].join("\n");
}

function row(index: number): string {
  return `2027-01-0${(index % 8) + 1},C-${index},P-${index},${(index % 5) + 1}`;
}

describe("parseCsvLine", () => {
  it("splits plain fields and trims surrounding spaces", () => {
    expect(parseCsvLine(" 2027-01-01 , C-1 , P-1 , 2 ")).toEqual({
      ok: true,
      fields: ["2027-01-01", "C-1", "P-1", "2"],
    });
  });

  it("keeps commas and doubled quotes inside quoted fields", () => {
    expect(parseCsvLine('2027-01-01,"C,1","P ""big""",2')).toEqual({
      ok: true,
      fields: ["2027-01-01", "C,1", 'P "big"', "2"],
    });
  });

  it("refuses a quote inside an unquoted field or after a closing quote", () => {
    expect(parseCsvLine('2027-01-01,C"1,P-1,2').ok).toBe(false);
    expect(parseCsvLine('2027-01-01,"C-1"x,P-1,2').ok).toBe(false);
  });

  it("refuses an unclosed quoted field", () => {
    expect(parseCsvLine('2027-01-01,"C-1,P-1,2')).toEqual({
      ok: false,
      reason: "A quoted field is missing its closing quote.",
    });
  });
});

describe("prepareOrderImport header and limits", () => {
  it("accepts the exact header, a BOM and CRLF line endings", () => {
    const prepared = prepareOrderImport(
      `\uFEFF${IMPORT_HEADER_LINE}\r\n2027-01-01,C-1,P-1,2\r\n2027-01-02,C-2,P-2,3\r\n\r\n`,
    );

    expect(prepared.totalRows).toBe(2);
    expect(prepared.batchCount).toBe(1);
    expect(prepared.batches[0]?.rows).toEqual([
      { rowNumber: 2, line: "2027-01-01,C-1,P-1,2" },
      { rowNumber: 3, line: "2027-01-02,C-2,P-2,3" },
    ]);
  });

  it("refuses a wrong, reordered or missing header", () => {
    for (const csv of [
      "date,customer,product,qty\n2027-01-01,C-1,P-1,2",
      "customer_id,order_date,product_id,quantity\n2027-01-01,C-1,P-1,2",
      "order_date,customer_id,product_id\n2027-01-01,C-1,P-1",
    ]) {
      expect(() => prepareOrderImport(csv)).toThrow(/first line must be the header/i);
    }
  });

  it("refuses empty text and a header with no data rows", () => {
    expect(() => prepareOrderImport("")).toThrow(/empty/i);
    expect(() => prepareOrderImport(IMPORT_HEADER_LINE)).toThrow(/no data rows/i);
    expect(() => prepareOrderImport(`${IMPORT_HEADER_LINE}\n\n`)).toThrow(/no data rows/i);
  });

  it("refuses more than the row limit", () => {
    const rows = Array.from({ length: IMPORT_MAX_ROWS + 1 }, (_, index) =>
      row(index),
    );
    expect(() => prepareOrderImport(csvOf(rows))).toThrow(
      new RegExp(`${IMPORT_MAX_ROWS} rows`),
    );
  });

  it("refuses more than the byte limit, counting UTF-8 bytes", () => {
    // Multi-byte characters count heavier than their character length.
    const bigLine = `2027-01-01,C-1,${"é".repeat(400)},1`;
    const rows = Array.from({ length: 60 }, () => bigLine);
    const csv = csvOf(rows);
    expect(csv.length).toBeLessThan(IMPORT_MAX_CSV_BYTES);
    expect(new TextEncoder().encode(csv).length).toBeGreaterThan(
      IMPORT_MAX_CSV_BYTES,
    );
    expect(() => prepareOrderImport(csv)).toThrow(/too large/i);
  });
});

describe("prepareOrderImport batching", () => {
  it("splits 100 rows into two batches of 50 and keeps file row numbers", () => {
    const rows = Array.from({ length: 100 }, (_, index) =>
      `2027-01-01,C-${index},P-${index},1`,
    );
    const prepared = prepareOrderImport(csvOf(rows));

    expect(prepared.totalRows).toBe(100);
    expect(prepared.batchCount).toBe(2);
    expect(prepared.batches[0]?.batchNumber).toBe(1);
    expect(prepared.batches[0]?.totalBatches).toBe(2);
    expect(prepared.batches[0]?.rows).toHaveLength(IMPORT_BATCH_SIZE);
    expect(prepared.batches[0]?.rows[0]?.rowNumber).toBe(2);
    expect(prepared.batches[0]?.rows[49]?.rowNumber).toBe(51);
    expect(prepared.batches[1]?.batchNumber).toBe(2);
    expect(prepared.batches[1]?.rows[0]?.rowNumber).toBe(52);
    expect(prepared.batches[1]?.rows[49]?.rowNumber).toBe(101);
  });

  it("wraps each batch in a message that carries the tenant envelope", () => {
    const prepared = prepareOrderImport(
      csvOf(["2027-01-01,C-1,P-1,1", "2027-01-01,C-2,P-2,2"]),
    );
    const messages = buildImportBatchMessages("import-1", ENVELOPE, prepared.batches);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toEqual({
      kind: IMPORT_MESSAGE_KIND,
      importId: "import-1",
      batchNumber: 1,
      totalBatches: 1,
      envelope: ENVELOPE,
      rows: prepared.batches[0]?.rows,
    });
    // Each message gets its own copy of the envelope.
    expect(messages[0]?.envelope).not.toBe(ENVELOPE);
  });
});

describe("validateOrderImportRow", () => {
  it("parses a valid row", () => {
    expect(validateOrderImportRow("2027-01-31,C-1,P-2,5")).toEqual({
      ok: true,
      data: {
        orderDate: "2027-01-31",
        customerId: "C-1",
        productId: "P-2",
        quantity: 5,
      },
    });
  });

  it("rejects an empty row, wrong column count or bad date", () => {
    expect(validateOrderImportRow("   ").ok).toBe(false);
    expect(validateOrderImportRow("2027-01-01,C-1,P-1").ok).toBe(false);
    expect(validateOrderImportRow("2027-01-01,C-1,P-1,1,extra").ok).toBe(false);
    expect(validateOrderImportRow("2027-02-30,C-1,P-1,1").ok).toBe(false);
    expect(validateOrderImportRow("01/02/2027,C-1,P-1,1").ok).toBe(false);
  });

  it("rejects missing identifiers and oversized identifiers", () => {
    expect(validateOrderImportRow("2027-01-01,,P-1,1").ok).toBe(false);
    expect(validateOrderImportRow("2027-01-01,C-1,,1").ok).toBe(false);
    expect(
      validateOrderImportRow(`2027-01-01,${"C".repeat(129)},P-1,1`).ok,
    ).toBe(false);
  });

  it("rejects non-integer, zero, negative and over-limit quantities", () => {
    for (const quantity of ["0", "-1", "1.5", "abc", `${IMPORT_MAX_QUANTITY + 1}`]) {
      expect(
        validateOrderImportRow(`2027-01-01,C-1,P-1,${quantity}`).ok,
      ).toBe(false);
    }
  });

  it("accepts CSV-quoted fields in a valid row", () => {
    expect(validateOrderImportRow('2027-01-01,"C,1","P ""A""",2')).toEqual({
      ok: true,
      data: {
        orderDate: "2027-01-01",
        customerId: "C,1",
        productId: 'P "A"',
        quantity: 2,
      },
    });
  });
});

function validMessage(): OrderImportMessage {
  return {
    kind: IMPORT_MESSAGE_KIND,
    importId: "11111111-1111-4111-8111-111111111111",
    batchNumber: 1,
    totalBatches: 2,
    envelope: ENVELOPE,
    rows: [
      { rowNumber: 2, line: "2027-01-01,C-1,P-1,1" },
      { rowNumber: 3, line: "2027-01-01,C-2,P-2,2" },
    ],
  };
}

describe("parseImportMessage", () => {
  it("accepts a complete message", () => {
    expect(parseImportMessage(validMessage())).toEqual(validMessage());
  });

  it("normalizes an uppercase import ID", () => {
    const message = validMessage();
    message.importId = message.importId.toUpperCase();
    expect(parseImportMessage(message).importId).toBe(validMessage().importId);
  });

  it("rejects anything that is not the expected shape", () => {
    const cases: Array<[string, unknown]> = [
      ["not an object", "hello"],
      ["array", []],
      ["unknown kind", { ...validMessage(), kind: "other" }],
      ["bad import ID", { ...validMessage(), importId: "nope" }],
      ["zero batch", { ...validMessage(), batchNumber: 0 }],
      ["batch beyond total", { ...validMessage(), batchNumber: 3 }],
      ["missing envelope", { ...validMessage(), envelope: undefined }],
      [
        "envelope missing user",
        { ...validMessage(), envelope: { orgId: "org-a", requestId: "r" } },
      ],
      [
        "envelope with empty company",
        { ...validMessage(), envelope: { ...ENVELOPE, orgId: "   " } },
      ],
      ["no rows", { ...validMessage(), rows: [] }],
      [
        "too many rows",
        {
          ...validMessage(),
          rows: Array.from({ length: IMPORT_BATCH_SIZE + 1 }, (_, index) => ({
            rowNumber: index + 2,
            line: "2027-01-01,C-1,P-1,1",
          })),
        },
      ],
      [
        "duplicate row numbers",
        {
          ...validMessage(),
          rows: [
            { rowNumber: 2, line: "2027-01-01,C-1,P-1,1" },
            { rowNumber: 2, line: "2027-01-01,C-2,P-2,2" },
          ],
        },
      ],
      [
        "row number 1 (the header)",
        { ...validMessage(), rows: [{ rowNumber: 1, line: "x" }] },
      ],
    ];

    for (const [label, body] of cases) {
      expect(() => parseImportMessage(body), label).toThrow(
        InvalidImportMessageError,
      );
    }
  });
});

describe("import IDs", () => {
  it("accepts a UUID and lowercases it", () => {
    const parsed = importIdSchema.parse(
      "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
    );
    expect(parsed).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(importIdSchema.safeParse("import-1").success).toBe(false);
  });

  it("derives a deterministic order ID from the import and row number", () => {
    const id = "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA";
    expect(importOrderId(id, 2)).toBe(
      "IMP-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa-2",
    );
    expect(importOrderId(id, 2)).toBe(importOrderId(id, 2));
    expect(importOrderId(id, 3)).not.toBe(importOrderId(id, 2));
  });
});
