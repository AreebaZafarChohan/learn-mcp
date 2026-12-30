import type { Client } from "pg";
import { describe, expect, it } from "vitest";
import { CONNECTED_ROLE_RLS_SQL } from "../src/connector-role";
import {
  CREATE_ORDER_CUSTOMER_SQL,
  CREATE_ORDER_INSERT_ITEM_SQL,
  CREATE_ORDER_INSERT_ORDER_SQL,
  CREATE_ORDER_LOCK_SQL,
  CREATE_ORDER_MAX_LINES,
  CREATE_ORDER_MAX_QUANTITY,
  CREATE_ORDER_NEXT_ID_SQL,
  CREATE_ORDER_PRODUCTS_SQL,
  CREATE_ORDER_READBACK_SQL,
  createOrder,
  createOrderInputSchema,
  todayIsoDate,
  type CreateOrderInput,
} from "../src/orders-tools";
import {
  runInTransaction,
  withWritableBusinessDatabase,
  WRITE_TRANSACTION,
  type Queryable,
  type SqlRow,
} from "../src/sales-db";
import { ToolInputError } from "../src/tool-inputs";

/**
 * Unit tests for `create_order`.
 *
 * The fake `Queryable` proves the code around the SQL: strict input, tenant
 * parameters on every statement, the order of statements, the price taken from
 * the product row, the transaction's commit/rollback, and safe errors. It
 * proves nothing about whether PostgreSQL accepts the statements; that needs a
 * real database and lives in `test-integration/sales-sql.test.ts`.
 */

type Call = { sql: string; params: unknown[] };

const ORG = "org-under-test";
const OTHER_ORG = "org-someone-else";

const CUSTOMER_ID = "C-001";
const CUSTOMER: SqlRow = {
  customerId: CUSTOMER_ID,
  name: "Ayesha Khan",
  email: "ayesha.khan@example.com",
  city: "Lahore",
};

const PRODUCTS: SqlRow[] = [
  { productId: "P-001", name: "Sugar 1kg", price: "152.00" },
  { productId: "P-002", name: "Green Tea 250g", price: "620.00" },
];

const VALID: CreateOrderInput = {
  customerId: CUSTOMER_ID,
  orderDate: "2026-12-12",
  lines: [
    { productId: "P-001", quantity: 2 },
    { productId: "P-002", quantity: 1 },
  ],
};

/** What the database would return for VALID after the inserts. */
const READBACK: SqlRow[] = [
  {
    productId: "P-001",
    productName: "Sugar 1kg",
    quantity: 2,
    unitPrice: "152.00",
    lineTotal: "304.00",
    units: 3,
    total: "924.00",
  },
  {
    productId: "P-002",
    productName: "Green Tea 250g",
    quantity: 1,
    unitPrice: "620.00",
    lineTotal: "620.00",
    units: 3,
    total: "924.00",
  },
];

function defaultHandler(sql: string, params: unknown[]): SqlRow[] {
  if (sql === CREATE_ORDER_CUSTOMER_SQL) {
    return params[1] === CUSTOMER_ID ? [CUSTOMER] : [];
  }

  if (sql === CREATE_ORDER_PRODUCTS_SQL) {
    const ids = Array.isArray(params[1]) ? (params[1] as string[]) : [];
    return PRODUCTS.filter((product) =>
      ids.includes(String(product.productId)),
    );
  }

  if (sql === CREATE_ORDER_NEXT_ID_SQL) {
    return [{ orderId: "SO-2026-0051" }];
  }

  if (sql === CREATE_ORDER_READBACK_SQL) {
    return READBACK;
  }

  return [];
}

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[] = defaultHandler,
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

/** The statements a successful VALID run issues, in order. */
const EXPECTED_WRITE_SEQUENCE = [
  CREATE_ORDER_CUSTOMER_SQL,
  CREATE_ORDER_PRODUCTS_SQL,
  CREATE_ORDER_LOCK_SQL,
  CREATE_ORDER_NEXT_ID_SQL,
  CREATE_ORDER_INSERT_ORDER_SQL,
  CREATE_ORDER_INSERT_ITEM_SQL,
  CREATE_ORDER_INSERT_ITEM_SQL,
  CREATE_ORDER_READBACK_SQL,
];

describe("create_order input", () => {
  it("accepts a customer and one or more lines", () => {
    expect(createOrderInputSchema.safeParse(VALID).success).toBe(true);
    expect(
      createOrderInputSchema.safeParse({
        customerId: CUSTOMER_ID,
        lines: [{ productId: "P-001", quantity: 1 }],
      }).success,
    ).toBe(true);
  });

  it("refuses a company, user, price or total from the caller", () => {
    for (const forbidden of [
      { orgId: ORG },
      { company: ORG },
      { organizationId: ORG },
      { userId: "user-1" },
      { unit_price: "1.00" },
      { unitPrice: "1.00" },
      { total: "1.00" },
      { orderTotal: "1.00" },
      { orderId: "SO-2026-9999" },
    ]) {
      expect(createOrderInputSchema.safeParse({ ...VALID, ...forbidden }).success).toBe(
        false,
      );
    }
  });

  it("refuses an unknown field on a line too", () => {
    for (const extra of [
      { unitPrice: "1.00" },
      { price: "1.00" },
      { orgId: ORG },
      { lineTotal: "1.00" },
    ]) {
      expect(
        createOrderInputSchema.safeParse({
          customerId: CUSTOMER_ID,
          lines: [{ productId: "P-001", quantity: 1, ...extra }],
        }).success,
      ).toBe(false);
    }
  });

  it("refuses empty and oversized line arrays", () => {
    expect(
      createOrderInputSchema.safeParse({ customerId: CUSTOMER_ID, lines: [] })
        .success,
    ).toBe(false);

    const tooMany = Array.from({ length: CREATE_ORDER_MAX_LINES + 1 }, (_, index) => ({
      productId: `P-${index}`,
      quantity: 1,
    }));
    expect(
      createOrderInputSchema.safeParse({
        customerId: CUSTOMER_ID,
        lines: tooMany,
      }).success,
    ).toBe(false);
  });

  it("refuses zero, negative, fractional and excessive quantities", () => {
    for (const quantity of [0, -1, 1.5, CREATE_ORDER_MAX_QUANTITY + 1]) {
      expect(
        createOrderInputSchema.safeParse({
          customerId: CUSTOMER_ID,
          lines: [{ productId: "P-001", quantity }],
        }).success,
      ).toBe(false);
    }
  });

  it("refuses a malformed date, an empty customer and an empty product", () => {
    expect(
      createOrderInputSchema.safeParse({ ...VALID, orderDate: "2026-1-1" }).success,
    ).toBe(false);
    expect(
      createOrderInputSchema.safeParse({ ...VALID, customerId: "" }).success,
    ).toBe(false);
    expect(
      createOrderInputSchema.safeParse({
        customerId: CUSTOMER_ID,
        lines: [{ productId: "", quantity: 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("create_order checks before the database", () => {
  it("refuses a duplicate product line without querying", async () => {
    const db = fakeQueryable();

    await expect(
      createOrder(db, ORG, {
        customerId: CUSTOMER_ID,
        lines: [
          { productId: "P-001", quantity: 1 },
          { productId: "P-001", quantity: 2 },
        ],
      }),
    ).rejects.toThrow(ToolInputError);

    expect(db.calls).toHaveLength(0);
  });

  it("refuses an impossible date without querying", async () => {
    const db = fakeQueryable();

    await expect(
      createOrder(db, ORG, { ...VALID, orderDate: "2026-02-30" }),
    ).rejects.toThrow(ToolInputError);

    expect(db.calls).toHaveLength(0);
  });

  it("re-checks the limits even when the schema was bypassed", async () => {
    const db = fakeQueryable();

    await expect(
      createOrder(db, ORG, {
        customerId: CUSTOMER_ID,
        lines: [{ productId: "P-001", quantity: 0 }],
      }),
    ).rejects.toThrow(ToolInputError);

    await expect(
      createOrder(db, ORG, { customerId: CUSTOMER_ID, lines: [] }),
    ).rejects.toThrow(ToolInputError);

    expect(db.calls).toHaveLength(0);
  });

  it("defaults the order date to today in UTC", () => {
    expect(todayIsoDate(new Date("2026-12-12T23:30:00Z"))).toBe("2026-12-12");
    expect(todayIsoDate(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01-01");
  });
});

describe("create_order tenant scoping", () => {
  it("reports a missing customer", async () => {
    const db = fakeQueryable();

    await expect(
      createOrder(db, ORG, { ...VALID, customerId: "C-999" }),
    ).rejects.toThrow('Customer "C-999" was not found.');

    expect(db.calls).toHaveLength(1);
  });

  it("gives another company's customer the same answer as a missing one", async () => {
    const foreignId = "C-FOREIGN";
    // The row exists, but only for the other company. For ORG the lookup must
    // come back empty, exactly as it does for an ID that exists nowhere.
    const db = fakeQueryable((sql, params) => {
      if (
        sql === CREATE_ORDER_CUSTOMER_SQL &&
        params[0] === OTHER_ORG &&
        params[1] === foreignId
      ) {
        return [{ ...CUSTOMER, customerId: foreignId }];
      }
      return defaultHandler(sql, params);
    });

    const missing = await createOrder(db, ORG, {
      ...VALID,
      customerId: "C-999",
    }).catch((error: unknown) => error);
    const foreign = await createOrder(db, ORG, {
      ...VALID,
      customerId: foreignId,
    }).catch((error: unknown) => error);

    expect(missing).toBeInstanceOf(ToolInputError);
    expect(foreign).toBeInstanceOf(ToolInputError);
    expect((foreign as Error).message).toBe(
      `Customer "${foreignId}" was not found.`,
    );
    expect((missing as Error).message).toBe('Customer "C-999" was not found.');
    expect(db.calls[0]?.params[0]).toBe(ORG);
    expect(db.calls[0]?.sql).toContain("org_id = $1");
  });

  it("reports a missing product and never inserts", async () => {
    const db = fakeQueryable();

    await expect(
      createOrder(db, ORG, {
        customerId: CUSTOMER_ID,
        lines: [{ productId: "P-999", quantity: 1 }],
      }),
    ).rejects.toThrow("Product not found: P-999.");

    const statements = db.calls.map((call) => call.sql);
    expect(statements).not.toContain(CREATE_ORDER_INSERT_ORDER_SQL);
    expect(statements).not.toContain(CREATE_ORDER_INSERT_ITEM_SQL);
  });

  it("gives another company's product the same answer as a missing one", async () => {
    const foreignId = "P-FOREIGN";
    // As above: the product exists only for the other company.
    const db = fakeQueryable((sql, params) => {
      if (sql === CREATE_ORDER_PRODUCTS_SQL && params[0] === OTHER_ORG) {
        return [{ productId: foreignId, name: "Foreign Product", price: "10.00" }];
      }
      return defaultHandler(sql, params);
    });

    await expect(
      createOrder(db, ORG, {
        customerId: CUSTOMER_ID,
        lines: [{ productId: foreignId, quantity: 1 }],
      }),
    ).rejects.toThrow(`Product not found: ${foreignId}.`);
  });

  it("keeps org_id in every statement that touches business rows", () => {
    for (const sql of [
      CREATE_ORDER_CUSTOMER_SQL,
      CREATE_ORDER_PRODUCTS_SQL,
      CREATE_ORDER_NEXT_ID_SQL,
      CREATE_ORDER_INSERT_ORDER_SQL,
      CREATE_ORDER_INSERT_ITEM_SQL,
      CREATE_ORDER_READBACK_SQL,
    ]) {
      expect(sql).toContain("org_id");
    }

    expect(CREATE_ORDER_CUSTOMER_SQL).toContain("org_id = $1");
    expect(CREATE_ORDER_PRODUCTS_SQL).toContain("org_id = $1");
    expect(CREATE_ORDER_NEXT_ID_SQL).toContain("WHERE org_id = $1");
    expect(CREATE_ORDER_READBACK_SQL).toContain("oi.org_id = $1");
    expect(CREATE_ORDER_LOCK_SQL).toContain("$1");
  });
});

describe("create_order writes", () => {
  it("resolves, locks, inserts the header, each line and reads back", async () => {
    const db = fakeQueryable();

    const result = await createOrder(db, ORG, VALID);

    expect(db.calls.map((call) => call.sql)).toEqual(EXPECTED_WRITE_SEQUENCE);
    expect(result.orderId).toBe("SO-2026-0051");
    expect(result.orderDate).toBe("2026-12-12");
    expect(result.customerId).toBe(CUSTOMER_ID);
    expect(result.customerName).toBe("Ayesha Khan");
    expect(result.lineCount).toBe(2);
    expect(result.units).toBe(3);
    expect(result.total).toBe("924.00");
  });

  it("takes unit_price from the product row, never from the caller", async () => {
    const db = fakeQueryable();

    await createOrder(db, ORG, VALID);

    const inserts = db.calls.filter(
      (call) => call.sql === CREATE_ORDER_INSERT_ITEM_SQL,
    );
    expect(inserts.map((call) => call.params[4])).toEqual(["152.00", "620.00"]);
  });

  it("passes the company and every caller value as parameters", async () => {
    const db = fakeQueryable();

    await createOrder(db, ORG, VALID);

    for (const call of db.calls) {
      expect(call.params[0]).toBe(ORG);
      expect(call.sql).not.toContain(ORG);
      expect(call.sql).not.toContain(CUSTOMER_ID);
      expect(call.sql).not.toContain("P-001");
      expect(call.sql).not.toContain("152.00");
    }
  });

  it("returns the database's total, not one computed from the request", async () => {
    const db = fakeQueryable((sql, params) => {
      if (sql === CREATE_ORDER_READBACK_SQL) {
        return READBACK.map((row) => ({ ...row, total: "999.99" }));
      }
      return defaultHandler(sql, params);
    });

    const result = await createOrder(db, ORG, VALID);

    expect(result.total).toBe("999.99");
  });

  it("lets a database failure propagate so the server can map it", async () => {
    const db: Queryable = {
      async query() {
        throw Object.assign(new Error("boom"), { code: "23514" });
      },
    };

    await expect(createOrder(db, ORG, VALID)).rejects.toThrow("boom");
  });
});

describe("create_order transaction", () => {
  it("commits only after the whole order is saved", async () => {
    const db = fakeQueryable();

    const result = await runInTransaction(db, (queryable) =>
      createOrder(queryable, ORG, VALID),
    );

    expect(result.orderId).toBe("SO-2026-0051");
    expect(db.calls[0]?.sql).toBe(WRITE_TRANSACTION.begin);
    expect(db.calls.at(-1)?.sql).toBe(WRITE_TRANSACTION.commit);
  });

  it("rolls back the header and earlier lines when a line insert fails", async () => {
    let itemInserts = 0;
    const db = fakeQueryable((sql, params) => {
      if (sql === CREATE_ORDER_INSERT_ITEM_SQL) {
        itemInserts += 1;
        if (itemInserts === 2) throw new Error("line insert failed");
      }
      return defaultHandler(sql, params);
    });

    await expect(
      runInTransaction(db, (queryable) => createOrder(queryable, ORG, VALID)),
    ).rejects.toThrow("line insert failed");

    const statements = db.calls.map((call) => call.sql);
    expect(statements).toContain(CREATE_ORDER_INSERT_ORDER_SQL);
    expect(statements).toContain(CREATE_ORDER_INSERT_ITEM_SQL);
    expect(statements.at(-1)).toBe(WRITE_TRANSACTION.rollback);
    expect(statements).not.toContain(WRITE_TRANSACTION.commit);
  });

  it("opens and closes one client around the write", async () => {
    const events: string[] = [];

    const value = await withWritableBusinessDatabase(
      {
        bindingName: "SHARED_DB",
        hyperdrive: {
          connectionString: "postgres://example/test",
        } as Hyperdrive,
      },
      async (queryable) => {
        await queryable.query("SELECT 1");
        return "saved";
      },
      () => fakeClient(events),
    );

    expect(value).toBe("saved");
    expect(events).toEqual([
      "connect",
      CONNECTED_ROLE_RLS_SQL,
      WRITE_TRANSACTION.begin,
      "SELECT 1",
      WRITE_TRANSACTION.commit,
      "end",
    ]);
  });

  it("rolls back and still closes the client when the write fails", async () => {
    const events: string[] = [];

    await expect(
      withWritableBusinessDatabase(
        {
          bindingName: "SHARED_DB",
          hyperdrive: {
            connectionString: "postgres://example/test",
          } as Hyperdrive,
        },
        async (queryable) => {
          await queryable.query("SELECT broken");
        },
        () => fakeClient(events, "SELECT broken"),
      ),
    ).rejects.toThrow("simulated failure");

    expect(events).toEqual([
      "connect",
      CONNECTED_ROLE_RLS_SQL,
      WRITE_TRANSACTION.begin,
      "SELECT broken",
      WRITE_TRANSACTION.rollback,
      "end",
    ]);
    expect(events).not.toContain(WRITE_TRANSACTION.commit);
  });
});

/** A `pg.Client` stand-in that records the lifecycle, not the SQL's meaning. */
function fakeClient(events: string[], failOn?: string): Client {
  const client = {
    async connect() {
      events.push("connect");
    },
    async query(text: string) {
      events.push(text);
      if (failOn !== undefined && text === failOn) {
        throw Object.assign(new Error("simulated failure"), { code: "23514" });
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

  return client as unknown as Client;
}
