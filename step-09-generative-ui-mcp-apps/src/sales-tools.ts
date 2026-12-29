/**
 * The three read-only tools' logic, detached from the MCP server.
 *
 * Keeping the work here means it can be exercised with a fake `Queryable`
 * (input schemas, shaping, money formatting, the comparison) without a database,
 * while the server module only registers tools and turns failures into safe
 * errors.
 *
 * Nothing in this module accepts SQL, a table name, a column name, a filter or a
 * company ID. The only variable a query receives is the company from the
 * verified token, and the only choice a caller makes is one of ten question IDs.
 */

import { z } from "zod";
import {
  buildSchemaTables,
  COLUMNS_SQL,
  CONSTRAINTS_SQL,
  SCHEMA_CATALOG_PARAMETERS,
  type SchemaTable,
} from "./schema-catalog.ts";
import type { Queryable, SqlRow, SqlValue } from "./sales-db.ts";
import {
  BUSINESS_QUESTIONS,
  BUSINESS_QUESTION_IDS,
  COMBINED_CELL_COUNT_SQL,
  FLAT_ROW_COUNT_SQL,
  type BusinessQuestion,
  type BusinessQuestionDefinition,
  type MeasureKind,
} from "./sales-questions.ts";

/** The approved question IDs, as a schema the model sees. */
export const businessQuestionSchema = z.enum(BUSINESS_QUESTION_IDS);

/** `describe_schema` takes no input at all, and rejects any that is supplied. */
export const describeSchemaInputSchema = z.object({}).strict();

/** Both question tools take exactly one field and refuse everything else. */
export const questionInputSchema = z
  .object({ question: businessQuestionSchema })
  .strict();

const rowSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.null()]),
);

const sideSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(rowSchema),
  rowCount: z.number().int(),
});

export const answerOutputSchema = z.object({
  question: businessQuestionSchema,
  title: z.string(),
  columns: z.array(z.string()),
  rows: z.array(rowSchema),
  rowCount: z.number().int(),
  resultCap: z.number().int().nullable(),
  moneyColumns: z.array(z.string()),
  note: z.string().nullable(),
});

export const compareOutputSchema = z.object({
  question: businessQuestionSchema,
  title: z.string(),
  compared: z.boolean(),
  flatAvailable: z.boolean(),
  flat: sideSchema.nullable(),
  normalized: sideSchema.nullable(),
  differences: z.array(
    z.object({
      key: z.string(),
      flatValue: z.string().nullable(),
      normalizedValue: z.string().nullable(),
      difference: z.string().nullable(),
      note: z.string(),
    }),
  ),
  anomalies: z.array(z.string()),
  note: z.string().nullable(),
});

const schemaColumnSchema = z.object({
  name: z.string(),
  dataType: z.string(),
  nullable: z.boolean(),
  defaultValue: z.string().nullable(),
});

const schemaUniqueSchema = z.object({
  name: z.string(),
  columns: z.array(z.string()),
});

const schemaForeignKeySchema = z.object({
  name: z.string(),
  columns: z.array(z.string()),
  referencedSchema: z.string(),
  referencedTable: z.string(),
  referencedColumns: z.array(z.string()),
});

const schemaTableSchema = z.object({
  schema: z.string(),
  name: z.string(),
  design: z.enum(["staging", "normalized"]),
  columns: z.array(schemaColumnSchema),
  primaryKey: z.array(z.string()),
  uniqueConstraints: z.array(schemaUniqueSchema),
  foreignKeys: z.array(schemaForeignKeySchema),
});

export const describeSchemaOutputSchema = z.object({
  tables: z.array(schemaTableSchema),
});

/** Explains an empty answer honestly; it never falls back to another company. */
export const NO_FLAT_COPY_NOTE =
  "This company has no rows in staging.flat_sales, so there is no flat data " +
  "to inspect. Run the seed script or import a spreadsheet first.";

/** The most differences one comparison reports. */
export const DIFFERENCE_CAP = 20;

const DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;

/**
 * Reads a fixed-scale decimal string as whole minor units.
 *
 * Money never passes through a JavaScript float: "145.50" becomes 14550n, and
 * subtraction happens on the integers. A value the SQL did not format as a
 * plain decimal is refused rather than guessed at.
 */
export function toMinorUnits(value: string): bigint | null {
  const trimmed = value.trim();
  if (!DECIMAL_PATTERN.test(trimmed)) return null;

  const negative = trimmed.startsWith("-");
  const digits = negative ? trimmed.slice(1) : trimmed;
  const [whole = "0", fraction = ""] = digits.split(".");
  const minor = (fraction + "00").slice(0, 2);

  return (negative ? -1n : 1n) * (BigInt(whole) * 100n + BigInt(minor));
}

/** Renders whole minor units as a fixed-scale decimal string. */
export function formatMoney(minor: bigint): string {
  const negative = minor < 0n;
  const absolute = negative ? -minor : minor;
  const whole = absolute / 100n;
  const fraction = absolute % 100n;
  return (
    (negative ? "-" : "") +
    whole.toString() +
    "." +
    fraction.toString().padStart(2, "0")
  );
}

function isZero(value: string): boolean {
  return /^-?0(?:\.0+)?$/.test(value);
}

/** The flat value minus the normalized value, as text, or null if unreadable. */
function differenceOf(
  kind: MeasureKind,
  flatValue: string,
  normalizedValue: string,
): string | null {
  if (kind === "money") {
    const flat = toMinorUnits(flatValue);
    const normalized = toMinorUnits(normalizedValue);
    if (flat === null || normalized === null) return null;
    return formatMoney(flat - normalized);
  }

  const flat = Number(flatValue);
  const normalized = Number(normalizedValue);
  if (!Number.isFinite(flat) || !Number.isFinite(normalized)) return null;
  return String(flat - normalized);
}

/** A magnitude used only for sorting differences, never for output. */
function magnitudeOf(kind: MeasureKind, difference: string): number {
  if (kind === "money") {
    const minor = toMinorUnits(difference);
    return minor === null ? 0 : Number(minor < 0n ? -minor : minor);
  }
  const value = Number(difference);
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

function textOrNull(value: SqlValue | undefined): string | null {
  if (value === undefined || value === null) return null;
  return String(value);
}

export type AnswerResult = {
  question: BusinessQuestion;
  title: string;
  columns: string[];
  rows: SqlRow[];
  rowCount: number;
  resultCap: number | null;
  moneyColumns: string[];
  note: string | null;
};

export type CompareSide = {
  columns: string[];
  rows: SqlRow[];
  rowCount: number;
};

export type Difference = {
  key: string;
  flatValue: string | null;
  normalizedValue: string | null;
  difference: string | null;
  note: string;
};

export type CompareResult = {
  question: BusinessQuestion;
  title: string;
  compared: boolean;
  flatAvailable: boolean;
  flat: CompareSide | null;
  normalized: CompareSide | null;
  differences: Difference[];
  anomalies: string[];
  note: string | null;
};

export type SchemaResult = {
  tables: SchemaTable[];
};

async function readCount(
  queryable: Queryable,
  sql: string,
  orgId: string,
): Promise<number> {
  const result = await queryable.query(sql, [orgId]);
  const value = result.rows[0]?.value;
  const count = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(count) ? count : 0;
}

function toSide(columns: readonly string[], rows: SqlRow[]): CompareSide {
  return { columns: [...columns], rows, rowCount: rows.length };
}

/**
 * Pairs two keyed result sets and reports only the rows that disagree.
 *
 * Matching is by the question's own key (month, product, customer email, city,
 * category). A key present on one side only is reported as such; the two sides
 * are never silently truncated to their intersection.
 */
function keyedDifferences(
  flat: CompareSide,
  normalized: CompareSide,
  definition: BusinessQuestionDefinition,
): Difference[] {
  const { keyColumn, measureColumn, measureKind } = definition.comparison.spec;
  if (keyColumn === null) return [];

  const index = (rows: SqlRow[]): Map<string, string> => {
    const map = new Map<string, string>();
    for (const row of rows) {
      const key = textOrNull(row[keyColumn]);
      const measure = textOrNull(row[measureColumn]);
      if (key === null || measure === null) continue;
      map.set(key, measure);
    }
    return map;
  };

  const flatByKey = index(flat.rows);
  const normalizedByKey = index(normalized.rows);
  const keys = [
    ...new Set([...flatByKey.keys(), ...normalizedByKey.keys()]),
  ].sort();

  const differences: Array<Difference & { magnitude: number }> = [];

  for (const key of keys) {
    const flatValue = flatByKey.get(key) ?? null;
    const normalizedValue = normalizedByKey.get(key) ?? null;

    if (flatValue !== null && normalizedValue !== null) {
      const difference = differenceOf(measureKind, flatValue, normalizedValue);
      if (difference === null) {
        differences.push({
          key,
          flatValue,
          normalizedValue,
          difference: null,
          note: "The two values could not be compared as numbers.",
          magnitude: 0,
        });
        continue;
      }
      if (isZero(difference)) continue;

      differences.push({
        key,
        flatValue,
        normalizedValue,
        difference,
        note: differenceNote(measureKind, flatValue, normalizedValue, difference),
        magnitude: magnitudeOf(measureKind, difference),
      });
      continue;
    }

    differences.push({
      key,
      flatValue,
      normalizedValue,
      difference: null,
      note:
        normalizedValue === null
          ? "Only the flat design returns this row."
          : "Only the normalized design returns this row.",
      magnitude: 0,
    });
  }

  differences.sort(
    (left, right) =>
      right.magnitude - left.magnitude || left.key.localeCompare(right.key),
  );

  return differences.slice(0, DIFFERENCE_CAP).map(({ magnitude: _m, ...rest }) => rest);
}

/** Compares the single row of a whole-company aggregate. */
function singleRowDifferences(
  flat: CompareSide,
  normalized: CompareSide,
  definition: BusinessQuestionDefinition,
): Difference[] {
  const { measureColumn, measureKind } = definition.comparison.spec;

  const flatValue = textOrNull(flat.rows[0]?.[measureColumn]);
  const normalizedValue = textOrNull(normalized.rows[0]?.[measureColumn]);

  if (flatValue === null && normalizedValue === null) return [];

  if (flatValue !== null && normalizedValue !== null) {
    const difference = differenceOf(measureKind, flatValue, normalizedValue);
    if (difference !== null && isZero(difference)) return [];

    return [
      {
        key: "all orders",
        flatValue,
        normalizedValue,
        difference,
        note:
          difference === null
            ? "The two values could not be compared as numbers."
            : differenceNote(measureKind, flatValue, normalizedValue, difference),
      },
    ];
  }

  return [
    {
      key: "all orders",
      flatValue,
      normalizedValue,
      difference: null,
      note:
        normalizedValue === null
          ? "Only the flat design returns a value."
          : "Only the normalized design returns a value.",
    },
  ];
}

function differenceNote(
  kind: MeasureKind,
  flatValue: string,
  normalizedValue: string,
  difference: string,
): string {
  const negative = difference.startsWith("-");
  const absolute = negative ? difference.slice(1) : difference;
  const direction = negative ? "lower" : "higher";

  return kind === "money"
    ? `The flat value is ${absolute} ${direction} than the normalized value.`
    : `The flat count is ${absolute} ${direction} than the normalized count.`;
}

/**
 * Answers one approved question for the signed-in company.
 *
 * `orgId` comes from the verified tenant, never from the caller. It is passed as
 * `$1`, so the company is data to Postgres, not part of the statement.
 */
export async function answerBusinessQuestion(
  queryable: Queryable,
  orgId: string,
  question: BusinessQuestion,
): Promise<AnswerResult> {
  const definition = BUSINESS_QUESTIONS[question];

  const flatRowCount = definition.needsFlatCopy
    ? await readCount(queryable, FLAT_ROW_COUNT_SQL, orgId)
    : null;

  if (flatRowCount === 0) {
    return {
      question,
      title: definition.title,
      columns: [...definition.answerColumns],
      rows: [],
      rowCount: 0,
      resultCap: definition.resultCap,
      moneyColumns: [...definition.moneyColumns],
      note: NO_FLAT_COPY_NOTE,
    };
  }

  const { rows } = await queryable.query(definition.sql, [orgId]);

  let note: string | null = null;
  if (rows.length === 0) {
    note =
      question === "customers_with_multiple_cities"
        ? "No customer appears with more than one city in this company's flat data."
        : "No rows match this question for the signed-in company.";
  }

  return {
    question,
    title: definition.title,
    columns: [...definition.answerColumns],
    rows,
    rowCount: rows.length,
    resultCap: definition.resultCap,
    moneyColumns: [...definition.moneyColumns],
    note,
  };
}

/** Describes one flat-versus-normalized city conflict in a sentence. */
function cityConflictNote(row: SqlRow): string {
  const email = textOrNull(row.email) ?? "unknown customer";
  const customer = textOrNull(row.customer);
  const label = customer === null ? email : `${customer} (${email})`;
  const flatCities = textOrNull(row.flatCities) ?? "no city";
  const normalizedCity = textOrNull(row.normalizedCity);

  const normalized =
    normalizedCity === null
      ? "customers has no row for this email"
      : `customers holds ${normalizedCity}`;

  return `${label}: the flat table has ${flatCities}; ${normalized}.`;
}

/**
 * Runs the same question against both designs for one company.
 *
 * Both sides run inside the caller's single read-only transaction, so they read
 * one snapshot. If the company has no flat copy, the tool says so and does not
 * present one side as a comparison.
 */
export async function compareDesigns(
  queryable: Queryable,
  orgId: string,
  question: BusinessQuestion,
): Promise<CompareResult> {
  const definition = BUSINESS_QUESTIONS[question];
  const comparison = definition.comparison;

  const flatRowCount = await readCount(queryable, FLAT_ROW_COUNT_SQL, orgId);

  if (flatRowCount === 0) {
    return {
      question,
      title: definition.title,
      compared: false,
      flatAvailable: false,
      flat: null,
      normalized: null,
      differences: [],
      anomalies: [],
      note: NO_FLAT_COPY_NOTE,
    };
  }

  const flat = toSide(
    comparison.flatColumns,
    (await queryable.query(comparison.flatSql, [orgId])).rows,
  );
  const normalized = toSide(
    comparison.normalizedColumns,
    (await queryable.query(comparison.normalizedSql, [orgId])).rows,
  );

  const differences =
    comparison.spec.keyColumn === null
      ? singleRowDifferences(flat, normalized, definition)
      : keyedDifferences(flat, normalized, definition);

  const anomalies: string[] = [];

  if (differences.length > 0) {
    anomalies.push(comparison.cause);

    if (comparison.combinedCellsRelevant) {
      const cells = await readCount(queryable, COMBINED_CELL_COUNT_SQL, orgId);
      if (cells > 0) {
        anomalies.push(
          `${cells} flat row(s) name several products in one cell; on those ` +
            "rows unit_price is the cell's combined line total, not a " +
            "per-unit price.",
        );
      }
    }

    if (question === "customers_with_multiple_cities") {
      const { rows } = await queryable.query(definition.sql, [orgId]);
      for (const row of rows) anomalies.push(cityConflictNote(row));
    }
  }

  return {
    question,
    title: definition.title,
    compared: true,
    flatAvailable: true,
    flat,
    normalized,
    differences,
    anomalies,
    note:
      differences.length === 0
        ? "The two designs agree for this question on this company's data."
        : null,
  };
}

/**
 * Reads the seven-table catalog for `describe_schema`.
 *
 * The queries are fixed; the schema and table names ride along as literal
 * arrays, so no identifier is ever built from text.
 */
export async function describeSchema(
  queryable: Queryable,
): Promise<SchemaResult> {
  const columns = await queryable.query(
    COLUMNS_SQL,
    [...SCHEMA_CATALOG_PARAMETERS],
  );
  const constraints = await queryable.query(
    CONSTRAINTS_SQL,
    [...SCHEMA_CATALOG_PARAMETERS],
  );

  return {
    tables: buildSchemaTables(
      columns.rows as unknown as Parameters<typeof buildSchemaTables>[0],
      constraints.rows as unknown as Parameters<typeof buildSchemaTables>[1],
    ),
  };
}

/** A compact text summary beside the structured answer. */
export function renderAnswerText(result: AnswerResult): string {
  const definition = BUSINESS_QUESTIONS[result.question];
  const lines = [
    `${result.title} (${result.question}). ${definition.summary}`,
    "The company is the one in the signed-in connection.",
  ];

  if (result.rows.length === 0) {
    lines.push(result.note ?? "No rows match this question.");
    return lines.join("\n");
  }

  for (const row of result.rows) {
    const values = result.columns.map((column) => {
      const value = textOrNull(row[column]);
      return value ?? "—";
    });
    lines.push(`- ${values.join(" | ")}`);
  }

  lines.push(`(${result.rowCount} row(s); columns: ${result.columns.join(", ")}.)`);

  if (result.moneyColumns.length > 0) {
    lines.push(
      `Money columns are fixed-scale decimals: ${result.moneyColumns.join(", ")}.`,
    );
  }
  if (result.resultCap !== null) {
    lines.push(`The query returns at most ${result.resultCap} row(s).`);
  }

  return lines.join("\n");
}

/** A compact text summary of the comparison beside its structured result. */
export function renderCompareText(result: CompareResult): string {
  const lines = [`Comparison of ${result.title} (${result.question}).`];

  if (!result.compared || result.flat === null || result.normalized === null) {
    lines.push(result.note ?? "The comparison could not run.");
    return lines.join("\n");
  }

  lines.push(
    `Flat design (staging.flat_sales): ${result.flat.rowCount} row(s).`,
  );
  lines.push(`Normalized design: ${result.normalized.rowCount} row(s).`);

  if (result.differences.length === 0) {
    lines.push(
      result.note ?? "The two designs agree for this question.",
    );
    return lines.join("\n");
  }

  lines.push(`Differences (${result.differences.length}), largest first:`);
  for (const difference of result.differences) {
    const flat = difference.flatValue ?? "no row";
    const normalized = difference.normalizedValue ?? "no row";
    lines.push(
      `- ${difference.key}: flat ${flat}, normalized ${normalized}. ` +
        difference.note,
    );
  }

  if (result.differences.length >= DIFFERENCE_CAP) {
    lines.push(`Only the ${DIFFERENCE_CAP} largest differences are shown.`);
  }

  if (result.anomalies.length > 0) {
    lines.push("Anomalies shown by this data:");
    for (const anomaly of result.anomalies) lines.push(`- ${anomaly}`);
  }

  return lines.join("\n");
}

/** A compact text summary of the schema beside its structured result. */
export function renderSchemaText(result: SchemaResult): string {
  const lines = [
    "The business database has two designs. staging holds the client's " +
      "spreadsheet exactly as it arrived, deliberately un-normalized. public " +
      "holds the third-normal-form design the sales tools read.",
  ];

  for (const table of result.tables) {
    const name = `${table.schema}.${table.name}`;
    if (table.columns.length === 0) {
      lines.push(
        `- ${name} (${table.design}): no columns found. Have the migrations ` +
          "been applied?",
      );
      continue;
    }

    const key =
      table.primaryKey.length === 0
        ? "no primary key"
        : `primary key (${table.primaryKey.join(", ")})`;
    const foreignKeys =
      table.foreignKeys.length === 0
        ? "no foreign keys"
        : `${table.foreignKeys.length} foreign key(s)`;
    const uniques =
      table.uniqueConstraints.length === 0
        ? "no unique constraints"
        : `${table.uniqueConstraints.length} unique constraint(s)`;

    lines.push(
      `- ${name} (${table.design}): ${table.columns.length} column(s); ` +
        `${key}; ${uniques}; ${foreignKeys}.`,
    );
  }

  return lines.join("\n");
}
