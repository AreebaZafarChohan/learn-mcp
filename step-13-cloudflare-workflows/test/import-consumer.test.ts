import { describe, expect, it } from "vitest";
import {
  consumeImportDeadLetterBatch,
  consumeOrderImportBatch,
  IMPORT_RETRY_DELAY_SECONDS,
  type ImportConsumerDeps,
  type QueueMessageLike,
} from "../src/import-consumer";
import {
  getImportStatusOutputSchema,
  IMPORT_FAILURE_DETAIL_LIMIT,
  IMPORT_FAILURE_SUMMARY_LIMIT,
  markImportFailed,
  newImportId,
  readImportStatus,
  recordOrderImport,
  renderImportStartedText,
  renderImportStatusText,
} from "../src/import-tools";
import {
  buildImportBatchMessages,
  IMPORT_DLQ_FAILURE_REASON,
  IMPORT_HEADER_LINE,
  IMPORT_MESSAGE_KIND,
  IMPORT_REFUSED_MEMBER_REASON,
  IMPORT_REFUSED_ROLE_REASON,
  importOrderId,
  prepareOrderImport,
  type OrderImportMessage,
} from "../src/order-imports";
import type { Queryable, SqlRow } from "../src/sales-db";
import type { TenantEnvelope } from "../src/tenancy";

/* -------------------------------------------------------------------------- */
/* In-memory stand-in for the tenant database                                 */
/* -------------------------------------------------------------------------- */

type Job = {
  orgId: string;
  importId: string;
  createdBy: string;
  requestId: string;
  status: "in_progress" | "completed" | "refused" | "failed";
  totalRows: number;
  stopReason: string | null;
};

type RowResult = {
  orgId: string;
  importId: string;
  rowNumber: number;
  outcome: "done" | "failed";
  orderId: string | null;
  reason: string | null;
};

function normalize(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

function duplicateKey(): Error {
  return Object.assign(new Error("duplicate key value violates unique constraint"), {
    code: "23505",
  });
}

class FakeStore implements Queryable {
  readonly jobs = new Map<string, Job>();
  readonly rows = new Map<string, RowResult>();
  readonly customers = new Set<string>();
  readonly products = new Map<string, string>();
  readonly orders = new Map<string, { orgId: string; orderId: string; orderDate: string; customerId: string }>();
  readonly items = new Map<string, { orgId: string; orderId: string; productId: string; quantity: number; unitPrice: string }>();
  readonly queries: string[] = [];

  private jobKey(orgId: string, importId: string): string {
    return `${orgId}|${importId}`;
  }

  private rowKey(orgId: string, importId: string, rowNumber: number): string {
    return `${orgId}|${importId}|${rowNumber}`;
  }

  addCustomer(orgId: string, customerId: string): void {
    this.customers.add(`${orgId}|${customerId}`);
  }

  addProduct(orgId: string, productId: string, price = "10.00"): void {
    this.products.set(`${orgId}|${productId}`, price);
  }

  addJob(job: Partial<Job> & { orgId: string; importId: string; totalRows: number }): Job {
    const full: Job = {
      createdBy: "user-a",
      requestId: "req-1",
      status: "in_progress",
      stopReason: null,
      ...job,
    };
    this.jobs.set(this.jobKey(full.orgId, full.importId), full);
    return full;
  }

  countRows(orgId: string, importId: string): RowResult[] {
    return [...this.rows.values()].filter(
      (row) => row.orgId === orgId && row.importId === importId,
    );
  }

  async query(sql: string, params: unknown[] = []): Promise<{ rows: SqlRow[] }> {
    const text = normalize(sql);
    this.queries.push(text);

    if (text.startsWith("INSERT INTO public.imports (")) {
      const [orgId, importId, createdBy, requestId, totalRows] = params as [
        string,
        string,
        string,
        string,
        number,
      ];
      if (this.jobs.has(this.jobKey(orgId, importId))) throw duplicateKey();
      this.jobs.set(this.jobKey(orgId, importId), {
        orgId,
        importId,
        createdBy,
        requestId,
        status: "in_progress",
        totalRows,
        stopReason: null,
      });
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.imports SET status = 'failed'")) {
      const [orgId, importId, reason] = params as [string, string, string];
      const job = this.jobs.get(this.jobKey(orgId, importId));
      if (job?.status === "in_progress") {
        job.status = "failed";
        job.stopReason = reason;
      }
      return { rows: [] };
    }

    if (text.includes("FROM public.imports") && text.includes("created_by = $3")) {
      const [orgId, importId, userId] = params as [string, string, string];
      const job = this.jobs.get(this.jobKey(orgId, importId));
      if (job === undefined || job.createdBy !== userId) return { rows: [] };
      return {
        rows: [
          {
            importId: job.importId,
            status: job.status,
            totalRows: job.totalRows,
            stopReason: job.stopReason,
          },
        ],
      };
    }

    if (text.startsWith("SELECT count(*) FILTER (WHERE outcome = 'done')")) {
      const [orgId, importId] = params as [string, string];
      const rows = this.countRows(orgId, importId);
      return {
        rows: [
          {
            rowsDone: rows.filter((row) => row.outcome === "done").length,
            rowsFailed: rows.filter((row) => row.outcome === "failed").length,
          },
        ],
      };
    }

    if (text.startsWith("SELECT row_number::int AS \"rowNumber\", reason")) {
      const [orgId, importId, limit] = params as [string, string, number];
      const rows = this.countRows(orgId, importId)
        .filter((row) => row.outcome === "failed")
        .sort((left, right) => left.rowNumber - right.rowNumber)
        .slice(0, limit)
        .map((row) => ({ rowNumber: row.rowNumber, reason: row.reason ?? "" }));
      return { rows };
    }

    if (text.startsWith("SELECT reason, count(*)::int AS count")) {
      const [orgId, importId, limit] = params as [string, string, number];
      const counts = new Map<string, number>();
      for (const row of this.countRows(orgId, importId)) {
        if (row.outcome !== "failed") continue;
        const reason = row.reason ?? "";
        counts.set(reason, (counts.get(reason) ?? 0) + 1);
      }
      const rows = [...counts.entries()]
        .map(([reason, count]) => ({ reason, count }))
        .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason))
        .slice(0, limit);
      return { rows };
    }

    if (text.startsWith("SELECT import_id::text AS \"importId\", created_by AS \"createdBy\"")) {
      const [orgId, importId] = params as [string, string];
      const job = this.jobs.get(this.jobKey(orgId, importId));
      if (job === undefined) return { rows: [] };
      return {
        rows: [
          {
            importId: job.importId,
            createdBy: job.createdBy,
            status: job.status,
            totalRows: job.totalRows,
            stopReason: job.stopReason,
          },
        ],
      };
    }

    if (text.startsWith("UPDATE public.imports SET status = 'refused'")) {
      const [orgId, importId, reason] = params as [string, string, string];
      const job = this.jobs.get(this.jobKey(orgId, importId));
      if (job?.status === "in_progress") {
        job.status = "refused";
        job.stopReason = reason;
      }
      return { rows: [] };
    }

    if (text.startsWith("SELECT row_number::int AS \"rowNumber\" FROM public.import_rows")) {
      const [orgId, importId, rowNumber] = params as [string, string, number];
      const row = this.rows.get(this.rowKey(orgId, importId, rowNumber));
      return { rows: row === undefined ? [] : [{ rowNumber }] };
    }

    if (text.startsWith("SELECT customer_id AS \"customerId\"")) {
      const [orgId, customerId] = params as [string, string];
      return {
        rows: this.customers.has(`${orgId}|${customerId}`)
          ? [{ customerId }]
          : [],
      };
    }

    if (text.startsWith("SELECT price::numeric(10, 2)::text AS price")) {
      const [orgId, productId] = params as [string, string];
      const price = this.products.get(`${orgId}|${productId}`);
      return { rows: price === undefined ? [] : [{ price }] };
    }

    if (text.startsWith("INSERT INTO public.orders")) {
      const [orgId, orderId, orderDate, customerId] = params as [
        string,
        string,
        string,
        string,
      ];
      const key = `${orgId}|${orderId}`;
      if (this.orders.has(key)) throw duplicateKey();
      this.orders.set(key, { orgId, orderId, orderDate, customerId });
      return { rows: [] };
    }

    if (text.startsWith("INSERT INTO public.order_items")) {
      const [orgId, orderId, productId, quantity, unitPrice] = params as [
        string,
        string,
        string,
        number,
        string,
      ];
      const key = `${orgId}|${orderId}|${productId}`;
      if (this.items.has(key)) throw duplicateKey();
      this.items.set(key, { orgId, orderId, productId, quantity, unitPrice });
      return { rows: [] };
    }

    if (text.startsWith("INSERT INTO public.import_rows") && text.includes("'done'")) {
      const [orgId, importId, rowNumber, orderId] = params as [
        string,
        string,
        number,
        string,
      ];
      const key = this.rowKey(orgId, importId, rowNumber);
      if (this.rows.has(key)) throw duplicateKey();
      this.rows.set(key, {
        orgId,
        importId,
        rowNumber,
        outcome: "done",
        orderId,
        reason: null,
      });
      return { rows: [] };
    }

    if (text.startsWith("INSERT INTO public.import_rows") && text.includes("'failed'")) {
      const [orgId, importId, rowNumber, reason] = params as [
        string,
        string,
        number,
        string,
      ];
      const key = this.rowKey(orgId, importId, rowNumber);
      if (this.rows.has(key)) throw duplicateKey();
      this.rows.set(key, {
        orgId,
        importId,
        rowNumber,
        outcome: "failed",
        orderId: null,
        reason,
      });
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.imports AS i SET status = 'completed'")) {
      const [orgId, importId] = params as [string, string];
      const job = this.jobs.get(this.jobKey(orgId, importId));
      if (job === undefined || job.status !== "in_progress") return { rows: [] };
      const total = this.countRows(orgId, importId).length;
      if (total < job.totalRows) return { rows: [] };
      job.status = "completed";
      return { rows: [{ importId: job.importId }] };
    }

    throw new Error(`Unexpected SQL in fake store: ${text.slice(0, 80)}`);
  }
}

/* -------------------------------------------------------------------------- */
/* Fake D1 for routing and membership                                         */
/* -------------------------------------------------------------------------- */

type AuthOptions = {
  members?: Record<string, string | null>;
  routing?: Record<string, { tier: string; databaseBinding: string } | null>;
  fail?: boolean;
};

function fakeAuthDb(options: AuthOptions = {}): D1Database {
  const members = options.members ?? { "org-a|user-a": "owner" };
  const routing = options.routing ?? {
    "org-a": { tier: "shared", databaseBinding: "SHARED_DB" },
    "org-b": { tier: "shared", databaseBinding: "SHARED_DB" },
  };

  return {
    prepare(sql: string) {
      const text = normalize(sql);
      return {
        bind(...params: unknown[]) {
          return {
            async first() {
              if (options.fail === true) {
                throw new Error("D1_ERROR: connection reset");
              }
              if (text.includes("FROM tenants")) {
                const orgId = params[0] as string;
                const record = routing[orgId];
                return record == null ? null : { orgId, ...record };
              }
              if (text.includes("FROM member")) {
                const [orgId, userId] = params as [string, string];
                const role = members[`${orgId}|${userId}`];
                return role == null ? null : { role };
              }
              throw new Error(`Unexpected D1 SQL: ${text}`);
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

/* -------------------------------------------------------------------------- */
/* Harness                                                                    */
/* -------------------------------------------------------------------------- */

class FakeMessage implements QueueMessageLike {
  readonly body: unknown;
  ackCount = 0;
  retryCount = 0;
  retryOptions: { delaySeconds?: number } | undefined;

  constructor(body: unknown) {
    this.body = body;
  }

  ack(): void {
    this.ackCount += 1;
  }

  retry(options?: { delaySeconds?: number }): void {
    this.retryCount += 1;
    this.retryOptions = options;
  }
}

function harness(
  store: FakeStore,
  options: {
    auth?: AuthOptions;
    failTenant?: Error;
    logs?: Array<{ message: string; fields?: Record<string, unknown> }>;
  } = {},
) {
  const contexts: Array<{ orgId: string; routing: unknown }> = [];
  const logs = options.logs ?? [];
  const deps: ImportConsumerDeps = {
    authDb: fakeAuthDb(options.auth),
    forTenant: async (ctx, run) => {
      contexts.push(ctx);
      if (options.failTenant !== undefined) throw options.failTenant;
      return run(store);
    },
    log: (message, fields) => {
      logs.push({ message, fields });
    },
  };
  return { deps, contexts, logs };
}

const ORG = "org-a";
const USER = "user-a";

function envelope(overrides: Partial<TenantEnvelope> = {}): TenantEnvelope {
  return { orgId: ORG, userId: USER, requestId: "req-1", ...overrides };
}

function messageFor(
  importId: string,
  rows: string[],
  env: TenantEnvelope = envelope(),
): OrderImportMessage {
  const prepared = prepareOrderImport(
    [IMPORT_HEADER_LINE, ...rows].join("\n"),
  );
  return buildImportBatchMessages(importId, env, prepared.batches)[0]!;
}

function seedCatalog(store: FakeStore, orgId = ORG): void {
  store.addCustomer(orgId, "C-1");
  store.addCustomer(orgId, "C-2");
  store.addCustomer(orgId, "C-3");
  store.addProduct(orgId, "P-1", "12.50");
  store.addProduct(orgId, "P-2", "4.00");
  store.addProduct(orgId, "P-3", "99.99");
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                      */
/* -------------------------------------------------------------------------- */

describe("order import consumer: happy path", () => {
  it("writes each valid row as an order and completes the import", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 2 });
    const { deps, contexts } = harness(store);

    const message = new FakeMessage(
      messageFor(importId, [
        "2027-01-01,C-1,P-1,2",
        "2027-01-02,C-2,P-2,5",
      ]),
    );

    const summary = await consumeOrderImportBatch([message], deps);

    expect(summary).toEqual({
      acknowledged: 1,
      retried: 0,
      ordersWritten: 2,
      rowsFailed: 0,
      refused: 0,
    });
    expect(message.ackCount).toBe(1);
    expect(message.retryCount).toBe(0);
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.orgId).toBe(ORG);

    expect(store.orders.size).toBe(2);
    const firstOrderId = importOrderId(importId, 2);
    expect(store.orders.get(`${ORG}|${firstOrderId}`)).toEqual({
      orgId: ORG,
      orderId: firstOrderId,
      orderDate: "2027-01-01",
      customerId: "C-1",
    });
    expect(store.items.get(`${ORG}|${firstOrderId}|P-1`)).toEqual({
      orgId: ORG,
      orderId: firstOrderId,
      productId: "P-1",
      quantity: 2,
      unitPrice: "12.50",
    });
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
    expect(store.countRows(ORG, importId)).toHaveLength(2);
  });

  it("passes the routing record from D1 into the tenant context", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps, contexts } = harness(store);

    await consumeOrderImportBatch(
      [new FakeMessage(messageFor(importId, ["2027-01-01,C-1,P-1,1"]))],
      deps,
    );

    expect(contexts[0]?.routing).toEqual({
      orgId: ORG,
      tier: "shared",
      databaseBinding: "SHARED_DB",
    });
  });
});

describe("order import consumer: bad rows and batching", () => {
  it("in a batch of 100 rows with one bad row, saves 99 and reports the bad one", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    const rows = Array.from(
      { length: 100 },
      (_, index) => `2027-01-01,C-${(index % 3) + 1},P-${(index % 3) + 1},1`,
    );
    // Row 75 (line 76: header is line 1) has an impossible quantity.
    rows[74] = "2027-01-01,C-1,P-1,0";
    store.addJob({ orgId: ORG, importId, totalRows: rows.length });
    const { deps } = harness(store);

    const prepared = prepareOrderImport([IMPORT_HEADER_LINE, ...rows].join("\n"));
    expect(prepared.batchCount).toBe(2);
    const messages = buildImportBatchMessages(importId, envelope(), prepared.batches).map(
      (body) => new FakeMessage(body),
    );

    const first = await consumeOrderImportBatch([messages[0]!], deps);
    expect(first.ordersWritten).toBe(50);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("in_progress");

    const second = await consumeOrderImportBatch([messages[1]!], deps);
    expect(second.ordersWritten).toBe(49);
    expect(second.rowsFailed).toBe(1);

    expect(store.orders.size).toBe(99);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");

    const results = store.countRows(ORG, importId);
    expect(results).toHaveLength(100);
    expect(results.filter((row) => row.outcome === "done")).toHaveLength(99);
    const failed = results.filter((row) => row.outcome === "failed");
    expect(failed).toHaveLength(1);
    expect(failed[0]?.rowNumber).toBe(76);
    expect(failed[0]?.reason).toContain("quantity");
  });

  it("records a row with an unknown customer or product as failed and keeps the rest", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 4 });
    const { deps } = harness(store);

    const message = new FakeMessage(
      messageFor(importId, [
        "2027-01-01,C-1,P-1,1",
        "2027-01-01,C-404,P-1,1",
        "2027-01-01,C-1,P-404,1",
        "bad-date,C-1,P-1,1",
      ]),
    );

    const summary = await consumeOrderImportBatch([message], deps);

    expect(summary.ordersWritten).toBe(1);
    expect(summary.rowsFailed).toBe(3);
    expect(store.orders.size).toBe(1);
    const failed = store
      .countRows(ORG, importId)
      .filter((row) => row.outcome === "failed")
      .sort((left, right) => left.rowNumber - right.rowNumber);
    expect(failed.map((row) => row.rowNumber)).toEqual([3, 4, 5]);
    expect(failed[0]?.reason).toContain('Customer "C-404"');
    expect(failed[1]?.reason).toContain('Product "P-404"');
    expect(failed[2]?.reason).toContain("order_date");
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
  });
});

describe("order import consumer: idempotency", () => {
  it("does not create a second order when the same message is delivered twice", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 2 });
    const { deps } = harness(store);

    const body = messageFor(importId, [
      "2027-01-01,C-1,P-1,2",
      "2027-01-02,C-2,P-2,3",
    ]);

    const first = new FakeMessage(body);
    await consumeOrderImportBatch([first], deps);
    expect(store.orders.size).toBe(2);

    // A second delivery (at least once) is acknowledged without new writes.
    const second = new FakeMessage(body);
    const summary = await consumeOrderImportBatch([second], deps);

    expect(second.ackCount).toBe(1);
    expect(second.retryCount).toBe(0);
    expect(summary.ordersWritten).toBe(0);
    expect(summary.rowsFailed).toBe(0);
    expect(store.orders.size).toBe(2);
    expect(store.countRows(ORG, importId)).toHaveLength(2);
  });

  it("skips rows that already have a result but still processes the new rows", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 2 });
    const { deps } = harness(store);

    const message = messageFor(importId, [
      "2027-01-01,C-1,P-1,1",
      "2027-01-01,C-2,P-2,1",
    ]);
    message.rows = [message.rows[0]!];

    await consumeOrderImportBatch([new FakeMessage(message)], deps);
    expect(store.orders.size).toBe(1);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("in_progress");

    // A message that now includes a row already done plus the missing row.
    const redelivered = messageFor(importId, [
      "2027-01-01,C-1,P-1,1",
      "2027-01-01,C-2,P-2,1",
    ]);
    await consumeOrderImportBatch([new FakeMessage(redelivered)], deps);

    expect(store.orders.size).toBe(2);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
  });
});

describe("order import consumer: authority is re-checked", () => {
  it("stops an import and marks it refused when the user was removed mid-import", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 4 });
    const members: Record<string, string | null> = { "org-a|user-a": "owner" };
    const { deps } = harness(store, { auth: { members } });

    const rows = [
      "2027-01-01,C-1,P-1,1",
      "2027-01-01,C-2,P-2,1",
      "2027-01-01,C-3,P-3,1",
      "2027-01-01,C-1,P-2,1",
    ];
    const prepared = prepareOrderImport([IMPORT_HEADER_LINE, ...rows].join("\n"));
    const batches = buildImportBatchMessages(importId, envelope(), prepared.batches);
    // Make two messages of two rows each for this test.
    const first = { ...batches[0]!, rows: batches[0]!.rows.slice(0, 2), batchNumber: 1, totalBatches: 2 };
    const second = { ...batches[0]!, rows: batches[0]!.rows.slice(2), batchNumber: 2, totalBatches: 2 };

    const firstMessage = new FakeMessage(first);
    await consumeOrderImportBatch([firstMessage], deps);
    expect(store.orders.size).toBe(2);

    // The user is removed from the company between the two batches.
    members["org-a|user-a"] = null;

    const secondMessage = new FakeMessage(second);
    const summary = await consumeOrderImportBatch([secondMessage], deps);

    expect(secondMessage.ackCount).toBe(1);
    expect(secondMessage.retryCount).toBe(0);
    expect(summary.refused).toBe(1);
    expect(summary.ordersWritten).toBe(0);

    expect(store.orders.size).toBe(2);
    // The remaining rows were not marked failed: they were never attempted.
    expect(store.countRows(ORG, importId)).toHaveLength(2);

    const job = store.jobs.get(`${ORG}|${importId}`);
    expect(job?.status).toBe("refused");
    expect(job?.stopReason).toBe(IMPORT_REFUSED_MEMBER_REASON);
  });

  it("refuses an import when the user's role is not one that may import", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps } = harness(store, {
      auth: { members: { "org-a|user-a": "guest" } },
    });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(summary.refused).toBe(1);
    expect(store.orders.size).toBe(0);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("refused");
    expect(store.jobs.get(`${ORG}|${importId}`)?.stopReason).toBe(
      IMPORT_REFUSED_ROLE_REASON,
    );
  });

  it("acknowledges later messages of an already refused import without writing", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({
      orgId: ORG,
      importId,
      totalRows: 2,
      status: "refused",
      stopReason: IMPORT_REFUSED_MEMBER_REASON,
    });
    const { deps } = harness(store, {
      auth: { members: { "org-a|user-a": null } },
    });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(summary.refused).toBe(0);
    expect(store.orders.size).toBe(0);
    expect(store.countRows(ORG, importId)).toHaveLength(0);
  });
});

describe("order import consumer: tenant isolation", () => {
  it("does not write into another company when a message names a foreign import", async () => {
    const store = new FakeStore();
    seedCatalog(store, ORG);
    seedCatalog(store, "org-b");
    const importId = newImportId();
    // The import exists in org-a, created by user-a.
    store.addJob({ orgId: ORG, importId, totalRows: 1, createdBy: USER });
    const { deps, contexts } = harness(store);

    // A forged message claims org-b and user-b.
    const forged = new FakeMessage(
      messageFor(
        importId,
        ["2027-01-01,C-1,P-1,1"],
        envelope({ orgId: "org-b", userId: "user-b" }),
      ),
    );
    const summary = await consumeOrderImportBatch([forged], deps);

    expect(forged.ackCount).toBe(1);
    expect(summary.ordersWritten).toBe(0);
    expect(contexts[0]?.orgId).toBe("org-b");
    expect(store.orders.size).toBe(0);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("in_progress");
    expect(store.countRows(ORG, importId)).toHaveLength(0);
  });

  it("does not continue another user's import in the same company", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({
      orgId: ORG,
      importId,
      totalRows: 1,
      createdBy: "user-other",
    });
    const { deps } = harness(store, {
      auth: { members: { "org-a|user-a": "owner", "org-a|user-other": "owner" } },
    });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(summary.ordersWritten).toBe(0);
    expect(store.orders.size).toBe(0);
    expect(store.countRows(ORG, importId)).toHaveLength(0);
  });

  it("does not resolve a customer or product from another company", async () => {
    const store = new FakeStore();
    // Catalog exists only in org-b.
    seedCatalog(store, "org-b");
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 2 });
    const { deps } = harness(store);

    const message = new FakeMessage(
      messageFor(importId, [
        "2027-01-01,C-1,P-1,1",
        "2027-01-01,C-1,P-1,1",
      ]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(summary.ordersWritten).toBe(0);
    expect(summary.rowsFailed).toBe(2);
    expect(store.orders.size).toBe(0);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
  });
});

describe("order import consumer: retries and dead letters", () => {
  it("retries the message on a transient database failure", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps, logs } = harness(store, {
      failTenant: new Error("connection reset"),
    });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.retryCount).toBe(1);
    expect(message.ackCount).toBe(0);
    expect(message.retryOptions).toEqual({
      delaySeconds: IMPORT_RETRY_DELAY_SECONDS,
    });
    expect(summary.retried).toBe(1);
    expect(summary.acknowledged).toBe(0);
    expect(logs.map((entry) => entry.message)).toContain(
      "order_import_message_retry",
    );
  });

  it("retries when the company has no routing record", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps } = harness(store, { auth: { routing: {} } });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.retryCount).toBe(1);
    expect(summary.retried).toBe(1);
    expect(store.orders.size).toBe(0);
  });

  it("retries when D1 cannot be read", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps } = harness(store, { auth: { fail: true } });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    await consumeOrderImportBatch([message], deps);

    expect(message.retryCount).toBe(1);
    expect(message.ackCount).toBe(0);
  });

  it("acknowledges a malformed message without retrying it", async () => {
    const store = new FakeStore();
    const { deps, logs } = harness(store);

    const message = new FakeMessage({ kind: "not-an-import", rows: [] });
    const summary = await consumeOrderImportBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(message.retryCount).toBe(0);
    expect(summary.acknowledged).toBe(1);
    expect(store.orders.size).toBe(0);
    expect(logs.map((entry) => entry.message)).toContain(
      "order_import_message_invalid",
    );
  });

  it("handles a mix in one batch: one retried, one acknowledged", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const goodImport = newImportId();
    const failingImport = newImportId();
    store.addJob({ orgId: ORG, importId: goodImport, totalRows: 1 });
    store.addJob({ orgId: ORG, importId: failingImport, totalRows: 1 });

    let shouldFail = true;
    const storeProxy: Queryable = {
      query(sql, params) {
        if (shouldFail && params?.[1] === failingImport) {
          return Promise.reject(new Error("connection reset"));
        }
        return store.query(sql, params);
      },
    };
    const deps: ImportConsumerDeps = {
      authDb: fakeAuthDb(),
      forTenant: async (_ctx, run) => run(storeProxy),
    };

    const failing = new FakeMessage(
      messageFor(failingImport, ["2027-01-01,C-1,P-1,1"]),
    );
    const good = new FakeMessage(
      messageFor(goodImport, ["2027-01-01,C-1,P-1,1"]),
    );

    const summary = await consumeOrderImportBatch([failing, good], deps);

    expect(failing.retryCount).toBe(1);
    expect(good.ackCount).toBe(1);
    expect(summary.acknowledged).toBe(1);
    expect(summary.retried).toBe(1);
    expect(store.orders.size).toBe(1);

    shouldFail = false;
  });
});

describe("dead-letter queue consumer", () => {
  it("marks pending rows failed with the DLQ reason so the import finishes", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 3 });
    const { deps } = harness(store);

    // Row 2 was recorded before the batch kept failing; rows 3 and 4 were not.
    await store.query(
      "INSERT INTO public.import_rows (org_id, import_id, row_number, outcome, order_id) VALUES ($1, $2, $3, 'done', $4)",
      [ORG, importId, 2, importOrderId(importId, 2)],
    );

    const message = new FakeMessage(
      messageFor(importId, [
        "2027-01-01,C-1,P-1,1",
        "2027-01-01,C-2,P-2,1",
        "2027-01-01,C-3,P-3,1",
      ]),
    );
    const summary = await consumeImportDeadLetterBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(message.retryCount).toBe(0);
    expect(summary.acknowledged).toBe(1);
    expect(summary.rowsFailed).toBe(2);
    expect(store.orders.size).toBe(0);

    const results = store
      .countRows(ORG, importId)
      .sort((left, right) => left.rowNumber - right.rowNumber);
    expect(results.map((row) => row.outcome)).toEqual([
      "done",
      "failed",
      "failed",
    ]);
    expect(results[1]?.reason).toBe(IMPORT_DLQ_FAILURE_REASON);
    expect(results[2]?.reason).toBe(IMPORT_DLQ_FAILURE_REASON);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
  });

  it("is idempotent when the dead-letter message is redelivered", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps } = harness(store);

    const body = messageFor(importId, ["2027-01-01,C-1,P-1,1"]);
    await consumeImportDeadLetterBatch([new FakeMessage(body)], deps);
    const summary = await consumeImportDeadLetterBatch(
      [new FakeMessage(body)],
      deps,
    );

    expect(summary.rowsFailed).toBe(0);
    expect(store.countRows(ORG, importId)).toHaveLength(1);
  });

  it("acknowledges a dead-letter message for a finished or foreign import", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({
      orgId: ORG,
      importId,
      totalRows: 1,
      status: "completed",
      createdBy: "user-other",
    });
    const { deps } = harness(store, {
      auth: { members: { "org-a|user-a": "owner", "org-a|user-other": "owner" } },
    });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    await consumeImportDeadLetterBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(store.countRows(ORG, importId)).toHaveLength(0);
  });

  it("retries a dead-letter message when the database is unavailable", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 1 });
    const { deps } = harness(store, { failTenant: new Error("connection reset") });

    const message = new FakeMessage(
      messageFor(importId, ["2027-01-01,C-1,P-1,1"]),
    );
    await consumeImportDeadLetterBatch([message], deps);

    expect(message.retryCount).toBe(1);
    expect(message.ackCount).toBe(0);
    expect(message.retryOptions?.delaySeconds).toBeGreaterThan(0);
  });

  it("acknowledges a malformed dead-letter message", async () => {
    const store = new FakeStore();
    const { deps } = harness(store);
    const message = new FakeMessage({ kind: "bad" });

    await consumeImportDeadLetterBatch([message], deps);

    expect(message.ackCount).toBe(1);
    expect(message.retryCount).toBe(0);
  });
});

describe("import records and status", () => {
  it("records an import and reports it in progress, owned only by its creator", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    await recordOrderImport(store, {
      orgId: ORG,
      importId,
      userId: USER,
      requestId: "req-9",
      totalRows: 2,
    });

    const status = await readImportStatus(store, ORG, USER, importId);
    expect(getImportStatusOutputSchema.parse(status)).toMatchObject({
      importId,
      status: "in_progress",
      finished: false,
      totalRows: 2,
      rowsDone: 0,
      rowsFailed: 0,
      rowsPending: 2,
      stopReason: null,
      failures: [],
      failuresTruncated: false,
    });

    await expect(
      readImportStatus(store, ORG, "another-user", importId),
    ).rejects.toThrow(/not found/i);
    await expect(
      readImportStatus(store, "org-b", USER, importId),
    ).rejects.toThrow(/not found/i);
  });

  it("marks an import failed when it could not be queued and shows the reason", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    await recordOrderImport(store, {
      orgId: ORG,
      importId,
      userId: USER,
      requestId: "req-9",
      totalRows: 1,
    });
    await markImportFailed(store, ORG, importId, "Queue unavailable.");

    const status = await readImportStatus(store, ORG, USER, importId);
    expect(status.status).toBe("failed");
    expect(status.finished).toBe(true);
    expect(status.stopReason).toBe("Queue unavailable.");
  });

  it("keeps the status response small when many rows fail", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    const total = 100;
    store.addJob({ orgId: ORG, importId, totalRows: total });
    const rows = Array.from(
      { length: total },
      (_, index) => `2027-01-01,C-404,P-404,${index + 1}`,
    );
    const prepared = prepareOrderImport([IMPORT_HEADER_LINE, ...rows].join("\n"));
    const { deps } = harness(store);
    for (const batch of prepared.batches) {
      await consumeOrderImportBatch(
        [new FakeMessage({ ...buildImportBatchMessages(importId, envelope(), [batch])[0]! })],
        deps,
      );
    }

    const status = await readImportStatus(store, ORG, USER, importId);

    expect(status.status).toBe("completed");
    expect(status.rowsDone).toBe(0);
    expect(status.rowsFailed).toBe(total);
    expect(status.rowsPending).toBe(0);
    expect(status.failures).toHaveLength(IMPORT_FAILURE_DETAIL_LIMIT);
    expect(status.failuresTruncated).toBe(true);
    expect(status.failureSummary.length).toBeLessThanOrEqual(
      IMPORT_FAILURE_SUMMARY_LIMIT,
    );

    const text = renderImportStatusText(status);
    expect(text).toContain("100 failed");
    expect(text.split("\n").length).toBeLessThan(30);
  });

  it("reports the pending count accurately while batches are pending", async () => {
    const store = new FakeStore();
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 5 });
    await store.query(
      "INSERT INTO public.import_rows (org_id, import_id, row_number, outcome, reason) VALUES ($1, $2, $3, 'failed', $4)",
      [ORG, importId, 2, "The row is empty."],
    );

    const status = await readImportStatus(store, ORG, USER, importId);
    expect(status.rowsDone).toBe(0);
    expect(status.rowsFailed).toBe(1);
    expect(status.rowsPending).toBe(4);
    expect(status.failures).toEqual([
      { rowNumber: 2, reason: "The row is empty." },
    ]);
  });

  it("renders a short started message naming the import ID", () => {
    const text = renderImportStartedText({
      importId: "11111111-1111-4111-8111-111111111111",
      status: "in_progress",
      totalRows: 100,
      batchCount: 2,
      batchSize: 50,
    });
    expect(text).toContain("11111111-1111-4111-8111-111111111111");
    expect(text).toContain("100 row");
    expect(text).toContain("2 batch");
  });
});

describe("message redelivery after a partial failure", () => {
  it("a message retried after writing some rows never duplicates them", async () => {
    const store = new FakeStore();
    seedCatalog(store);
    const importId = newImportId();
    store.addJob({ orgId: ORG, importId, totalRows: 3 });
    const { deps } = harness(store);

    const body = messageFor(importId, [
      "2027-01-01,C-1,P-1,1",
      "2027-01-01,C-2,P-2,1",
      "2027-01-01,C-3,P-3,1",
    ]);

    // First attempt writes row 2 and 3, then the database fails before row 4.
    let failOnNextRow = true;
    const flaky: Queryable = {
      async query(sql, params) {
        if (
          failOnNextRow &&
          params?.[1] === importOrderId(importId, 4) &&
          normalize(sql).startsWith("INSERT INTO public.orders")
        ) {
          failOnNextRow = false;
          throw new Error("connection reset");
        }
        return store.query(sql, params);
      },
    };
    const flakyDeps: ImportConsumerDeps = {
      ...deps,
      forTenant: async (_ctx, run) => run(flaky),
    };

    const first = new FakeMessage(body);
    await consumeOrderImportBatch([first], flakyDeps);
    expect(first.retryCount).toBe(1);

    const writtenSoFar = store.orders.size;
    expect(writtenSoFar).toBeGreaterThan(0);

    // Second attempt skips the recorded rows and finishes the rest.
    const second = new FakeMessage(body);
    await consumeOrderImportBatch([second], flakyDeps);
    expect(second.ackCount).toBe(1);

    expect(store.orders.size).toBe(3);
    expect(store.jobs.get(`${ORG}|${importId}`)?.status).toBe("completed");
  });
});
