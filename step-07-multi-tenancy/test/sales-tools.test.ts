import type { Client } from "pg";
import { describe, expect, it } from "vitest";
import { CONNECTED_ROLE_RLS_SQL } from "../src/connector-role";
import { buildSchemaTables, SCHEMA_TABLES } from "../src/schema-catalog";
import {
  databaseFailureMessage,
  failureForLog,
  READ_ONLY_TRANSACTION,
  runReadOnly,
  withBusinessDatabase,
  type Queryable,
  type SqlRow,
} from "../src/sales-db";
import {
  BUSINESS_QUESTIONS,
  BUSINESS_QUESTION_IDS,
  COMBINED_CELL_COUNT_SQL,
  FLAT_ROW_COUNT_SQL,
} from "../src/sales-questions";
import {
  answerBusinessQuestion,
  compareDesigns,
  describeSchema,
  describeSchemaInputSchema,
  formatMoney,
  NO_FLAT_COPY_NOTE,
  questionInputSchema,
  toMinorUnits,
} from "../src/sales-tools";

/**
 * Unit tests for the three read-only tools.
 *
 * Everything here runs against a fake `Queryable`, so it proves the code around
 * the SQL: the transaction order, the tenant parameter, the shaping, the money
 * arithmetic, the comparison and the error messages. It proves nothing about
 * whether PostgreSQL accepts the statements or returns the expected numbers.
 * That proof needs a real database, and is recorded as a deferred `it.todo`
 * below and planned in `test-integration/sales-sql.test.ts`.
 */

type Call = { sql: string; params: unknown[] };

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[] = () => [],
): Queryable & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

/** A `pg.Client` stand-in that records the lifecycle, not the SQL's meaning. */
function fakeClient(events: string[], failOn?: string): Client {
  const client = {
    async connect() {
      events.push("connect");
    },
    async query(text: string) {
      events.push(text);
      if (failOn !== undefined && text === failOn) {
        throw Object.assign(new Error("simulated failure"), { code: "25006" });
      }
      if (text === CONNECTED_ROLE_RLS_SQL) {
        return {
          rows: [{ rolname: "stockroom_app", rolbypassrls: false, rolsuper: false }],
        };
      }
      return { rows: [] };
    },
    async end() {
      events.push("end");
    },
  };

  // The factory only ever calls these three members, so the rest of `Client`
  // is irrelevant to the lifecycle under test.
  return client as unknown as Client;
}

const ORG = "org-under-test";

describe("the read-only transaction", () => {
  it("runs BEGIN, SET TRANSACTION READ ONLY, the query, then ROLLBACK", async () => {
    const db = fakeQueryable();

    const value = await runReadOnly(db, async (queryable) => {
      await queryable.query("SELECT 1", [ORG]);
      return "done";
    });

    expect(value).toBe("done");
    expect(db.calls.map((call) => call.sql)).toEqual([
      READ_ONLY_TRANSACTION.begin,
      READ_ONLY_TRANSACTION.readOnly,
      "SELECT 1",
      READ_ONLY_TRANSACTION.rollback,
    ]);
    expect(db.calls[2]?.params).toEqual([ORG]);
  });

  it("rolls back and rethrows when the tool's work fails", async () => {
    const db = fakeQueryable();

    await expect(
      runReadOnly(db, async () => {
        throw new Error("query failed");
      }),
    ).rejects.toThrow("query failed");

    expect(db.calls.at(-1)?.sql).toBe(READ_ONLY_TRANSACTION.rollback);
    expect(db.calls.map((call) => call.sql)).not.toContain("COMMIT");
  });

  it("rejects when the rollback itself fails, because the end is unknown", async () => {
    const db: Queryable = {
      async query(sql) {
        if (sql === READ_ONLY_TRANSACTION.rollback) {
          throw new Error("connection lost");
        }
        return { rows: [] };
      },
    };

    await expect(runReadOnly(db, async () => "ok")).rejects.toThrow(
      "connection lost",
    );
  });
});

describe("the request-scoped database client", () => {
  it("connects once, reads inside the transaction, and closes in finally", async () => {
    const events: string[] = [];

    const value = await withBusinessDatabase(
      {
        bindingName: "SHARED_DB",
        hyperdrive: {
          connectionString: "postgres://example/test",
        } as Hyperdrive,
      },
      async (queryable) => {
        await queryable.query("SELECT 1");
        return "value";
      },
      (bindings) => {
        // The factory is never given a real connection string in tests; the
        // fake ignores it and records the lifecycle instead.
        expect(bindings.HYPERDRIVE?.connectionString).toBe(
          "postgres://example/test",
        );
        return fakeClient(events);
      },
    );

    expect(value).toBe("value");
    expect(events[0]).toBe("connect");
    expect(events).toContain(READ_ONLY_TRANSACTION.readOnly);
    expect(events.at(-1)).toBe("end");
  });

  it("still closes the client when the read fails", async () => {
    const events: string[] = [];

    await expect(
      withBusinessDatabase(
        {
          bindingName: "SHARED_DB",
          hyperdrive: {
            connectionString: "postgres://example/test",
          } as Hyperdrive,
        },
        async (queryable) => {
          await queryable.query("SELECT broken");
          return "never";
        },
        () => fakeClient(events, "SELECT broken"),
      ),
    ).rejects.toMatchObject({ code: "25006" });

    expect(events.at(-1)).toBe("end");
  });
});

describe("safe error messages", () => {
  it("maps known SQLSTATE and socket codes to action, not internals", () => {
    const readOnly = Object.assign(new Error("cannot execute INSERT"), {
      code: "25006",
    });
    const message = databaseFailureMessage(readOnly);

    expect(message).toContain("read-only");
    expect(message).not.toContain("INSERT");
    expect(message).not.toContain("cannot execute");
  });

  it("maps a missing table to the migration command", () => {
    const missing = Object.assign(new Error('relation "orders" does not exist'), {
      code: "42P01",
    });

    expect(databaseFailureMessage(missing)).toContain("db:migrate");
    expect(databaseFailureMessage(missing)).not.toContain("orders");
  });

  it("falls back to a generic message that names nothing", () => {
    const unknown = Object.assign(
      new Error("password authentication failed for user admin"),
      { code: "28P01" },
    );

    const message = databaseFailureMessage(unknown);
    expect(message).not.toContain("password");
    expect(message).not.toContain("admin");
    expect(message).not.toContain("postgres://");
  });

  it("reduces a failure to a class name and code for logging", () => {
    const failure = Object.assign(new Error("no such host db.example"), {
      code: "ENOTFOUND",
    });

    expect(failureForLog(failure)).toEqual({
      name: "Error",
      code: "ENOTFOUND",
    });
    expect(JSON.stringify(failureForLog(failure))).not.toContain("db.example");
  });
});

describe("money stays a fixed-scale string", () => {
  it("reads and writes minor units without floating point", () => {
    expect(toMinorUnits("88118.00")).toBe(8_811_800n);
    expect(toMinorUnits("145.5")).toBe(14_550n);
    expect(toMinorUnits("-0.50")).toBe(-50n);
    expect(toMinorUnits("not a number")).toBeNull();
    expect(formatMoney(8_811_800n)).toBe("88118.00");
    expect(formatMoney(-50n)).toBe("-0.50");
  });
});

describe("the approved question set", () => {
  it("is exactly the ten approved identifiers, in order", () => {
    expect([...BUSINESS_QUESTION_IDS]).toEqual([
      "monthly_revenue",
      "top_products",
      "best_customers",
      "revenue_by_category",
      "revenue_by_city",
      "monthly_order_count",
      "units_sold_by_product",
      "average_order_value",
      "repeat_customers",
      "customers_with_multiple_cities",
    ]);
    expect(Object.keys(BUSINESS_QUESTIONS).sort()).toEqual(
      [...BUSINESS_QUESTION_IDS].sort(),
    );
  });

  it("accepts any approved question and refuses everything else", () => {
    for (const id of BUSINESS_QUESTION_IDS) {
      expect(questionInputSchema.safeParse({ question: id }).success).toBe(true);
    }

    for (const bad of [
      {},
      { question: "drop_tables" },
      { question: "MONTHLY_REVENUE" },
      { question: "monthly_revenue", sql: "SELECT 1" },
      { question: "monthly_revenue", orgId: "org-b" },
      { question: "monthly_revenue", limit: 5 },
      { question: 7 },
    ]) {
      expect(questionInputSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("gives describe_schema no input and refuses any that is sent", () => {
    expect(describeSchemaInputSchema.safeParse({}).success).toBe(true);
    expect(
      describeSchemaInputSchema.safeParse({ orgId: "org-b" }).success,
    ).toBe(false);
    expect(
      describeSchemaInputSchema.safeParse({ table: "orders" }).success,
    ).toBe(false);
  });
});

describe("the fixed SQL", () => {
  const statements = Object.values(BUSINESS_QUESTIONS).flatMap((definition) => [
    definition.sql,
    definition.comparison.flatSql,
    definition.comparison.normalizedSql,
  ]);

  it("takes exactly one parameter: the company", () => {
    for (const sql of statements) {
      expect(sql).toContain("org_id = $1");
      expect(sql).not.toMatch(/\$\d*[2-9]/);
      expect((sql.match(/\$/g) ?? []).length).toBe(1);
    }
  });

  it("repeats org_id on every join", () => {
    for (const sql of statements) {
      const joins = sql.split(/\bJOIN\b/).slice(1);
      for (const join of joins) {
        expect(join).toContain("org_id");
      }
    }
  });

  it("contains no write statement, no second statement and no interpolation", () => {
    for (const sql of statements) {
      expect(sql).not.toMatch(
        /\b(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|DROP|ALTER|CREATE|GRANT|COPY|VACUUM)\b/i,
      );
      expect(sql).not.toContain(";");
      expect(sql).not.toContain("${");
    }
  });

  it("declares the columns its output promises", () => {
    const declares = (sql: string, column: string) =>
      new RegExp(`AS\\s+"?${column}"?\\b`).test(sql);

    for (const definition of Object.values(BUSINESS_QUESTIONS)) {
      for (const column of definition.answerColumns) {
        expect(declares(definition.sql, column)).toBe(true);
      }
      for (const column of definition.comparison.flatColumns) {
        expect(declares(definition.comparison.flatSql, column)).toBe(true);
      }
      for (const column of definition.comparison.normalizedColumns) {
        expect(declares(definition.comparison.normalizedSql, column)).toBe(true);
      }
    }
  });

  it("reads the historical sale price, never the catalog price", () => {
    for (const definition of Object.values(BUSINESS_QUESTIONS)) {
      for (const column of definition.moneyColumns) {
        expect(column.length).toBeGreaterThan(0);
      }
    }

    // `products.price` names the current catalog price; only `unit_price` may
    // rebuild a past sale.
    for (const sql of statements) {
      expect(sql).not.toMatch(/\bp\.price\b/);
      expect(sql).not.toMatch(/\bprice\s*\*/);
    }
  });
});

describe("answer_business_question", () => {
  it("passes the signed-in company as the only parameter", async () => {
    const db = fakeQueryable(() => [
      { month: "2026-11", revenue: "88118.00" },
    ]);

    const result = await answerBusinessQuestion(db, ORG, "monthly_revenue");

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.params).toEqual([ORG]);
    expect(db.calls[0]?.sql).toBe(BUSINESS_QUESTIONS.monthly_revenue.sql);
    expect(result.rows).toEqual([{ month: "2026-11", revenue: "88118.00" }]);
    expect(result.rowCount).toBe(1);
    expect(result.moneyColumns).toEqual(["revenue"]);
    expect(result.note).toBeNull();
  });

  it("returns an honest empty answer, never another company's rows", async () => {
    const db = fakeQueryable(() => []);

    const result = await answerBusinessQuestion(db, ORG, "top_products");

    expect(result.rows).toEqual([]);
    expect(result.rowCount).toBe(0);
    expect(result.note).toContain("No rows match this question");
  });

  it("says there is no flat copy instead of answering from elsewhere", async () => {
    const db = fakeQueryable((sql) =>
      sql === FLAT_ROW_COUNT_SQL ? [{ value: 0 }] : [{ email: "leak@example" }],
    );

    const result = await answerBusinessQuestion(
      db,
      ORG,
      "customers_with_multiple_cities",
    );

    expect(result.rows).toEqual([]);
    expect(result.note).toBe(NO_FLAT_COPY_NOTE);
    expect(db.calls.map((call) => call.sql)).not.toContain(
      BUSINESS_QUESTIONS.customers_with_multiple_cities.sql,
    );
  });
});

describe("compare_designs", () => {
  it("refuses to present a one-sided answer when the company has no flat copy", async () => {
    const db = fakeQueryable((sql) =>
      sql === FLAT_ROW_COUNT_SQL ? [{ value: 0 }] : [{ month: "2026-11" }],
    );

    const result = await compareDesigns(db, ORG, "monthly_revenue");

    expect(result.compared).toBe(false);
    expect(result.flatAvailable).toBe(false);
    expect(result.flat).toBeNull();
    expect(result.normalized).toBeNull();
    expect(result.note).toBe(NO_FLAT_COPY_NOTE);
    expect(db.calls.map((call) => call.sql)).toEqual([FLAT_ROW_COUNT_SQL]);
  });

  it("reports a money gap and names the anomaly that explains it", async () => {
    const db = fakeQueryable((sql, params) => {
      expect(params).toEqual([ORG]);
      if (sql === FLAT_ROW_COUNT_SQL) return [{ value: 73 }];
      if (sql === COMBINED_CELL_COUNT_SQL) return [{ value: 3 }];
      if (sql === BUSINESS_QUESTIONS.monthly_revenue.comparison.flatSql) {
        return [
          { month: "2026-05", revenue: "10000.00" },
          { month: "2026-04", revenue: "500.00" },
        ];
      }
      if (sql === BUSINESS_QUESTIONS.monthly_revenue.comparison.normalizedSql) {
        return [
          { month: "2026-05", revenue: "9000.00" },
          { month: "2026-04", revenue: "500.00" },
        ];
      }
      return [];
    });

    const result = await compareDesigns(db, ORG, "monthly_revenue");

    expect(result.compared).toBe(true);
    expect(result.flatAvailable).toBe(true);
    expect(result.flat?.rowCount).toBe(2);
    expect(result.normalized?.rowCount).toBe(2);

    // Only the month that differs is reported, as a fixed-scale string.
    expect(result.differences).toHaveLength(1);
    expect(result.differences[0]).toMatchObject({
      key: "2026-05",
      flatValue: "10000.00",
      normalizedValue: "9000.00",
      difference: "1000.00",
    });
    expect(result.differences[0]?.note).toContain("higher");

    expect(result.anomalies[0]).toBe(
      BUSINESS_QUESTIONS.monthly_revenue.comparison.cause,
    );
    expect(result.anomalies[1]).toContain("3 flat row(s)");
  });

  it("reports agreement plainly, as the control questions expect", async () => {
    const db = fakeQueryable((sql) => {
      if (sql === FLAT_ROW_COUNT_SQL) return [{ value: 73 }];
      if (sql === BUSINESS_QUESTIONS.monthly_order_count.comparison.flatSql) {
        return [{ month: "2026-11", orders: 5 }];
      }
      if (
        sql === BUSINESS_QUESTIONS.monthly_order_count.comparison.normalizedSql
      ) {
        return [{ month: "2026-11", orders: 5 }];
      }
      return [];
    });

    const result = await compareDesigns(db, ORG, "monthly_order_count");

    expect(result.compared).toBe(true);
    expect(result.differences).toEqual([]);
    expect(result.anomalies).toEqual([]);
    expect(result.note).toContain("agree");
  });

  it("compares a whole-company aggregate that returns one row", async () => {
    const db = fakeQueryable((sql) => {
      if (sql === FLAT_ROW_COUNT_SQL) return [{ value: 73 }];
      if (sql === BUSINESS_QUESTIONS.average_order_value.comparison.flatSql) {
        return [{ revenue: "93738.00", orders: 50, averageOrderValue: "1874.76" }];
      }
      if (
        sql === BUSINESS_QUESTIONS.average_order_value.comparison.normalizedSql
      ) {
        return [{ revenue: "88118.00", orders: 50, averageOrderValue: "1762.36" }];
      }
      return [];
    });

    const result = await compareDesigns(db, ORG, "average_order_value");

    expect(result.differences).toHaveLength(1);
    expect(result.differences[0]?.key).toBe("all orders");
    expect(result.differences[0]?.difference).toBe("112.40");
  });

  it("reports a row that only one design returns", async () => {
    const db = fakeQueryable((sql) => {
      if (sql === FLAT_ROW_COUNT_SQL) return [{ value: 73 }];
      if (sql === BUSINESS_QUESTIONS.top_products.comparison.flatSql) {
        return [{ product: "Green Tea; Biscuits", revenue: "100.00", units: 2 }];
      }
      if (sql === BUSINESS_QUESTIONS.top_products.comparison.normalizedSql) {
        return [{ product: "Green Tea", revenue: "100.00", units: 2 }];
      }
      return [];
    });

    const result = await compareDesigns(db, ORG, "top_products");

    expect(result.differences).toHaveLength(2);
    const notes = result.differences.map((difference) => difference.note).sort();
    expect(notes).toEqual([
      "Only the flat design returns this row.",
      "Only the normalized design returns this row.",
    ]);
  });

  it("explains each flat city conflict for the multiple-city question", async () => {
    const flat = BUSINESS_QUESTIONS.customers_with_multiple_cities.comparison
      .flatSql;
    const normalized =
      BUSINESS_QUESTIONS.customers_with_multiple_cities.comparison.normalizedSql;

    const db = fakeQueryable((sql) => {
      if (sql === FLAT_ROW_COUNT_SQL) return [{ value: 73 }];
      if (sql === flat) return [{ email: "a@example.com", cityCount: 2 }];
      if (sql === normalized) return [];
      if (sql === BUSINESS_QUESTIONS.customers_with_multiple_cities.sql) {
        return [
          {
            email: "a@example.com",
            customer: "Ayesha Khan",
            normalizedCity: "Lahore",
            flatCities: "Karachi, Lahore",
            flatCityCount: 2,
          },
        ];
      }
      return [];
    });

    const result = await compareDesigns(
      db,
      ORG,
      "customers_with_multiple_cities",
    );

    expect(result.differences[0]?.note).toBe(
      "Only the flat design returns this row.",
    );
    expect(result.anomalies.join(" ")).toContain(
      "Ayesha Khan (a@example.com): the flat table has Karachi, Lahore; " +
        "customers holds Lahore.",
    );
  });
});

describe("describe_schema", () => {
  const column = (
    table_schema: string,
    table_name: string,
    column_name: string,
    data_type = "text",
    is_nullable = "NO",
  ) => ({
    table_schema,
    table_name,
    column_name,
    data_type,
    is_nullable,
    column_default: null,
  });

  it("groups columns and composite keys per table, in the declared order", () => {
    const tables = buildSchemaTables(
      [
        column("public", "orders", "org_id"),
        column("public", "orders", "order_id"),
        column("public", "orders", "order_date", "date"),
        column("public", "orders", "customer_id"),
        column("staging", "flat_sales", "org_id"),
      ],
      [
        {
          table_schema: "public",
          table_name: "orders",
          constraint_name: "orders_pkey",
          constraint_type: "PRIMARY KEY",
          column_name: "org_id",
          referenced_schema: null,
          referenced_table: null,
          referenced_column: null,
        },
        {
          table_schema: "public",
          table_name: "orders",
          constraint_name: "orders_pkey",
          constraint_type: "PRIMARY KEY",
          column_name: "order_id",
          referenced_schema: null,
          referenced_table: null,
          referenced_column: null,
        },
        {
          table_schema: "public",
          table_name: "orders",
          constraint_name: "orders_customer_fk",
          constraint_type: "FOREIGN KEY",
          column_name: "org_id",
          referenced_schema: "public",
          referenced_table: "customers",
          referenced_column: "org_id",
        },
        {
          table_schema: "public",
          table_name: "orders",
          constraint_name: "orders_customer_fk",
          constraint_type: "FOREIGN KEY",
          column_name: "customer_id",
          referenced_schema: "public",
          referenced_table: "customers",
          referenced_column: "customer_id",
        },
      ],
    );

    expect(tables.map((table) => `${table.schema}.${table.name}`)).toEqual(
      SCHEMA_TABLES.map((table) => `${table.schema}.${table.name}`),
    );

    const orders = tables.find((table) => table.name === "orders");
    expect(orders?.columns.map((entry) => entry.name)).toEqual([
      "org_id",
      "order_id",
      "order_date",
      "customer_id",
    ]);
    expect(orders?.primaryKey).toEqual(["org_id", "order_id"]);
    expect(orders?.foreignKeys[0]).toMatchObject({
      columns: ["org_id", "customer_id"],
      referencedSchema: "public",
      referencedTable: "customers",
      referencedColumns: ["org_id", "customer_id"],
    });

    // A table with no rows in the catalog still appears, empty, so the model
    // can say the migrations have not run rather than losing it silently.
    const items = tables.find((table) => table.name === "order_items");
    expect(items?.columns).toEqual([]);
    expect(items?.primaryKey).toEqual([]);
  });

  it("reads the catalog with literal parameters and returns no rows", async () => {
    const db = fakeQueryable((sql) => {
      if (sql.includes("information_schema.columns")) {
        return [
          {
            table_schema: "public",
            table_name: "customers",
            column_name: "org_id",
            data_type: "text",
            is_nullable: "NO",
            column_default: null,
            ordinal_position: 1,
          },
        ];
      }
      return [];
    });

    const result = await describeSchema(db);

    expect(db.calls).toHaveLength(2);
    for (const call of db.calls) {
      // Schema and table names are data, not SQL text.
      expect(call.params[0]).toContain("staging");
      expect(call.sql).not.toContain("staging.flat_sales");
    }
    expect(result.tables).toHaveLength(SCHEMA_TABLES.length);
  });
});

describe("deferred until a real PostgreSQL database is available", () => {
  it.todo(
    "returns the planted figures from the real schema " +
      "(needs a test-owned PostgreSQL database; see " +
      "test-integration/sales-sql.test.ts)",
  );

  it.todo(
    "proves a real tenant cannot read another tenant's rows " +
      "(needs two seeded companies in a test-owned PostgreSQL database)",
  );

  it.todo(
    "proves the server refuses a write against real PostgreSQL " +
      "(needs a test-owned PostgreSQL database)",
  );
});
