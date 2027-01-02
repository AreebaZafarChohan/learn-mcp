import { describe, expect, it } from "vitest";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import {
  approveReportInputSchema,
  computeSalesReport,
  getReportStatusOutputSchema,
  markReportFailed,
  markReportRefused,
  publishSalesReport,
  readSalesReport,
  recordSalesReport,
  REPORT_APPROVAL_EVENT,
  requireReportRecord,
  saveSalesReport,
  startSalesReportInputSchema,
  summarizeReport,
  toStatusResult,
  type ReportLine,
  type SalesReport,
  type SalesReportParams,
} from "../src/sales-report";
import {
  runSalesReport,
  verifyReportAuthority,
  type SalesReportWorkflowDeps,
} from "../src/sales-report-workflow";
import type { Queryable, SqlRow } from "../src/sales-db";
import type { TenantDatabaseContext } from "../src/tenant-db";
import type { TenantRoutingRecord } from "../src/tenant-router";

/* -------------------------------------------------------------------------- */
/* In-memory stand-ins                                                        */
/* -------------------------------------------------------------------------- */

type FakeStatus = "in_progress" | "waiting_for_approval" | "completed" | "refused" | "failed";

type FakeReportRow = {
  orgId: string;
  reportId: string;
  runId: string;
  createdBy: string;
  requestId: string;
  year: number;
  status: FakeStatus;
  currentStep: string;
  report: SalesReport | null;
  stopReason: string | null;
  approvedBy: string | null;
  lines: ReportLine[];
};

function normalize(sql: string): string {
  return sql.replace(/\s+/g, " ").trim();
}

class FakeWorkflowDb implements Queryable {
  readonly rows = new Map<string, FakeReportRow>();
  readonly queries: string[] = [];

  private key(orgId: string, runId: string): string {
    return `${orgId}|${runId}`;
  }

  seed(
    params: { orgId: string; runId: string; createdBy: string; year: number; lines: ReportLine[] },
  ): FakeReportRow {
    const row: FakeReportRow = {
      orgId: params.orgId,
      reportId: `report-${params.runId}`,
      runId: params.runId,
      createdBy: params.createdBy,
      requestId: "req-1",
      year: params.year,
      status: "in_progress",
      currentStep: "queued",
      report: null,
      stopReason: null,
      approvedBy: null,
      lines: params.lines,
    };
    this.rows.set(this.key(row.orgId, row.runId), row);
    return row;
  }

  get(orgId: string, runId: string): FakeReportRow | undefined {
    return this.rows.get(this.key(orgId, runId));
  }

  async query(sql: string, params: unknown[] = []): Promise<{ rows: SqlRow[] }> {
    const text = normalize(sql);
    this.queries.push(text);

    if (text.startsWith("INSERT INTO public.sales_reports")) {
      const [orgId, reportId, runId, createdBy, requestId, year] = params as [
        string,
        string,
        string,
        string,
        string,
        number,
      ];
      if ([...this.rows.values()].some((row) => row.runId === runId)) {
        throw Object.assign(new Error("duplicate key value violates unique constraint"), {
          code: "23505",
        });
      }
      this.rows.set(this.key(orgId, runId), {
        orgId,
        reportId,
        runId,
        createdBy,
        requestId,
        year,
        status: "in_progress",
        currentStep: "queued",
        report: null,
        stopReason: null,
        approvedBy: null,
        lines: [],
      });
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.sales_reports SET current_step = $3")) {
      const [orgId, runId, nextStep] = params as [string, string, string];
      const row = this.get(orgId, runId);
      if (row !== undefined && row.status === "in_progress") {
        row.currentStep = nextStep;
      }
      return { rows: [] };
    }

    if (text.includes("FROM public.order_items oi")) {
      const [orgId, year, limit, offset] = params as [string, number, number, number];
      const row = [...this.rows.values()].find((candidate) => candidate.orgId === orgId);
      if (row === undefined) return { rows: [] };
      const lines = row.lines.filter((line) =>
        line.month.startsWith(`${year}-`),
      );
      return {
        rows: lines.slice(offset, offset + limit).map((line) => ({
          orderId: line.orderId,
          month: line.month,
          customerId: line.customerId,
          customer: line.customer,
          productId: line.productId,
          product: line.product,
          quantity: line.quantity,
          revenue: (line.revenueCents / 100).toFixed(2),
        })),
      };
    }

    if (text.startsWith("UPDATE public.sales_reports SET report = $3::jsonb")) {
      const [orgId, runId, reportJson] = params as [string, string, string];
      const row = this.get(orgId, runId);
      if (
        row !== undefined &&
        (row.status === "in_progress" || row.status === "waiting_for_approval")
      ) {
        row.report = JSON.parse(reportJson) as SalesReport;
        row.status = "waiting_for_approval";
        row.currentStep = "waiting_for_approval";
      }
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.sales_reports SET status = 'refused'")) {
      const [orgId, runId, reason] = params as [string, string, string];
      const row = this.get(orgId, runId);
      if (
        row !== undefined &&
        (row.status === "in_progress" || row.status === "waiting_for_approval")
      ) {
        row.status = "refused";
        row.stopReason = reason;
        row.currentStep = "refused";
      }
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.sales_reports SET status = 'failed'")) {
      const [reason, orgId, runId] = params as [string, string, string];
      const row = this.get(orgId, runId);
      if (
        row !== undefined &&
        (row.status === "in_progress" || row.status === "waiting_for_approval")
      ) {
        row.status = "failed";
        row.stopReason = reason;
        row.currentStep = "failed";
      }
      return { rows: [] };
    }

    if (text.startsWith("UPDATE public.sales_reports SET status = 'completed'")) {
      const [orgId, runId, approverId] = params as [string, string, string];
      const row = this.get(orgId, runId);
      if (
        row !== undefined &&
        (row.status === "waiting_for_approval" || row.status === "completed")
      ) {
        row.status = "completed";
        row.currentStep = "completed";
        row.approvedBy = row.approvedBy ?? approverId;
        row.stopReason = null;
      }
      return { rows: [] };
    }

    if (text.startsWith('SELECT run_id AS "runId"')) {
      const [orgId, runId] = params as [string, string];
      const row = this.get(orgId, runId);
      if (row === undefined || row.orgId !== orgId) return { rows: [] };
      return {
        rows: [
          {
            runId: row.runId,
            year: row.year,
            status: row.status,
            currentStep: row.currentStep,
            stopReason: row.stopReason,
            report: row.report === null ? null : JSON.stringify(row.report),
            approvedBy: row.approvedBy,
          },
        ],
      };
    }

    throw new Error(`Unexpected SQL in fake database: ${text.slice(0, 80)}`);
  }
}

type RoleMap = Map<string, string>;

function roleKey(orgId: string, userId: string): string {
  return `${orgId}|${userId}`;
}

function fakeAuthDb(roles: RoleMap): D1Database {
  return {
    prepare() {
      return {
        bind(orgId: string, userId: string) {
          return {
            async first() {
              const role = roles.get(roleKey(orgId, userId));
              return role === undefined ? null : { role };
            },
          };
        },
      };
    },
  } as unknown as D1Database;
}

type StepLog = { done: string[]; waited: string[] };

function fakeStep(options: {
  log: StepLog;
  onWait?: () => Promise<{ payload: { approvedBy?: string } }> | Promise<never>;
}): WorkflowStep {
  const step = {
    do: async (
      name: string,
      configOrCallback: unknown,
      maybeCallback?: unknown,
    ): Promise<unknown> => {
      options.log.done.push(name);
      const callback =
        typeof configOrCallback === "function"
          ? (configOrCallback as () => Promise<unknown>)
          : (maybeCallback as () => Promise<unknown>);
      return await callback();
    },
    waitForEvent: async (name: string): Promise<unknown> => {
      options.log.waited.push(name);
      if (options.onWait === undefined) {
        throw new Error("waitForEvent timed out");
      }
      return await options.onWait();
    },
    sleep: async () => {},
    sleepUntil: async () => {},
  };
  return step as unknown as WorkflowStep;
}

function makeLines(): ReportLine[] {
  return [
    {
      orderId: "SO-1",
      month: "2026-01",
      customerId: "C-1",
      customer: "Ayesha Khan",
      productId: "P-1",
      product: "Green Tea 250g",
      quantity: 2,
      revenueCents: 124000,
    },
    {
      orderId: "SO-2",
      month: "2026-01",
      customerId: "C-2",
      customer: "Bilal Ahmed",
      productId: "P-2",
      product: "Sugar 1kg",
      quantity: 1,
      revenueCents: 14500,
    },
    {
      orderId: "SO-3",
      month: "2026-03",
      customerId: "C-1",
      customer: "Ayesha Khan",
      productId: "P-1",
      product: "Green Tea 250g",
      quantity: 1,
      revenueCents: 62000,
    },
  ];
}

const PARAMS: SalesReportParams = {
  orgId: "org-a",
  userId: "starter-1",
  requestId: "req-1",
  year: 2026,
};

function makeDeps(store: FakeWorkflowDb, roles: RoleMap): SalesReportWorkflowDeps {
  return {
    forTenant: async <T>(
      _ctx: TenantDatabaseContext,
      run: (queryable: Queryable) => Promise<T>,
    ): Promise<T> => run(store),
    readRouting: async (_authDb, orgId): Promise<TenantRoutingRecord | null> => ({
      orgId,
      tier: "shared",
      databaseBinding: "SHARED_DB",
    }),
    verifyAuthority: (authDb, params) => verifyReportAuthority(authDb, params),
  };
}

function workflowEvent(instanceId: string): WorkflowEvent<SalesReportParams> {
  return {
    payload: PARAMS,
    timestamp: new Date("2027-01-01T00:00:00.000Z"),
    instanceId,
    workflowName: "learn-mcp-step-13-sales-report",
  };
}

/* -------------------------------------------------------------------------- */
/* Computation and schemas                                                    */
/* -------------------------------------------------------------------------- */

describe("computeSalesReport", () => {
  it("totals revenue by month, product and customer in cents", () => {
    const report = computeSalesReport(2026, makeLines());

    expect(report.year).toBe(2026);
    expect(report.orderCount).toBe(3);
    expect(report.lineCount).toBe(3);
    expect(report.totalRevenue).toBe("2005.00");
    expect(report.byMonth).toHaveLength(12);
    expect(report.byMonth[0]).toEqual({
      month: "2026-01",
      revenue: "1385.00",
      orders: 2,
    });
    expect(report.byMonth[1]).toEqual({
      month: "2026-02",
      revenue: "0.00",
      orders: 0,
    });
    expect(report.byMonth[2]).toEqual({
      month: "2026-03",
      revenue: "620.00",
      orders: 1,
    });
    expect(report.byProduct[0]).toEqual({
      product: "Green Tea 250g",
      revenue: "1860.00",
      units: 3,
    });
    expect(report.byCustomer[0]).toEqual({
      customerId: "C-1",
      customer: "Ayesha Khan",
      revenue: "1860.00",
      orders: 2,
    });
  });

  it("is deterministic and returns an empty year cleanly", () => {
    expect(computeSalesReport(2026, [])).toEqual(computeSalesReport(2026, []));
    const empty = computeSalesReport(2026, []);
    expect(empty.totalRevenue).toBe("0.00");
    expect(empty.orderCount).toBe(0);
    expect(empty.byProduct).toEqual([]);
    expect(empty.byCustomer).toEqual([]);
  });

  it("summarizes the report for the status tool", () => {
    const summary = summarizeReport(computeSalesReport(2026, makeLines()));
    expect(summary.totalRevenue).toBe("2005.00");
    expect(summary.topProducts).toHaveLength(2);
    expect(summary.topCustomers).toHaveLength(2);
  });
});

describe("tool input schemas", () => {
  it("rejects a company or user ID passed by the model", () => {
    expect(
      startSalesReportInputSchema.safeParse({ year: 2026, orgId: "org-b" }).success,
    ).toBe(false);
    expect(
      startSalesReportInputSchema.safeParse({ year: 2026, userId: "other" }).success,
    ).toBe(false);
    expect(approveReportInputSchema.safeParse({ runId: "r1", orgId: "org-b" }).success).toBe(
      false,
    );
  });

  it("accepts a valid year and rejects out-of-range years", () => {
    expect(startSalesReportInputSchema.safeParse({ year: 2026 }).success).toBe(true);
    expect(startSalesReportInputSchema.safeParse({ year: 1999 }).success).toBe(false);
    expect(startSalesReportInputSchema.safeParse({ year: 2026.5 }).success).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Database helpers and tenant scoping                                        */
/* -------------------------------------------------------------------------- */

describe("sales report rows are scoped to the company", () => {
  it("records a report and cannot be read by another company", async () => {
    const store = new FakeWorkflowDb();
    await recordSalesReport(store, {
      orgId: "org-a",
      reportId: "report-1",
      runId: "run-1",
      userId: "starter-1",
      requestId: "req-1",
      year: 2026,
    });

    const own = await readSalesReport(store, "org-a", "run-1");
    expect(own?.status).toBe("in_progress");
    expect(own?.year).toBe(2026);

    const otherCompany = await readSalesReport(store, "org-b", "run-1");
    expect(otherCompany).toBeNull();
    expect(() => requireReportRecord(otherCompany, "run-1")).toThrow(
      /was not found for your account/,
    );
  });

  it("only publishes a waiting report and keeps the first approval", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });
    const report = computeSalesReport(2026, makeLines());
    await saveSalesReport(store, "org-a", "run-1", report);

    const waiting = await readSalesReport(store, "org-a", "run-1");
    expect(waiting?.status).toBe("waiting_for_approval");
    expect(waiting?.report?.totalRevenue).toBe("2005.00");

    await publishSalesReport(store, "org-a", "run-1", "admin-1");
    await publishSalesReport(store, "org-a", "run-1", "admin-2");

    const completed = await readSalesReport(store, "org-a", "run-1");
    expect(completed?.status).toBe("completed");
    expect(completed?.approvedBy).toBe("admin-1");

    const status = getReportStatusOutputSchema.parse(toStatusResult(completed!));
    expect(status.finished).toBe(true);
    expect(status.error).toBeNull();
    expect(status.reportSummary?.totalRevenue).toBe("2005.00");
  });

  it("refuses a run with a clear reason and never publishes a refused run", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });
    const report = computeSalesReport(2026, makeLines());
    await saveSalesReport(store, "org-a", "run-1", report);
    await markReportRefused(store, "org-a", "run-1", "The approver lost the right.");
    await publishSalesReport(store, "org-a", "run-1", "admin-1");

    const refused = await readSalesReport(store, "org-a", "run-1");
    expect(refused?.status).toBe("refused");
    expect(refused?.stopReason).toBe("The approver lost the right.");
    expect(refused?.approvedBy).toBeNull();

    const status = toStatusResult(refused!);
    expect(status.finished).toBe(true);
    expect(status.error).toBe("The approver lost the right.");
  });

  it("marks a failed run with the fixed reason", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: [],
    });
    await markReportFailed(store, "org-a", "run-1", "The report job failed.");
    const failed = await readSalesReport(store, "org-a", "run-1");
    expect(failed?.status).toBe("failed");
    expect(failed?.stopReason).toBe("The report job failed.");
  });
});

/* -------------------------------------------------------------------------- */
/* Authority at run time                                                      */
/* -------------------------------------------------------------------------- */

describe("verifyReportAuthority", () => {
  it("allows an owner or admin approver while the starter is still a member", async () => {
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
      [roleKey("org-a", "starter-1"), "member"],
    ]);
    const result = await verifyReportAuthority(fakeAuthDb(roles), {
      orgId: "org-a",
      approverId: "admin-1",
      starterId: "starter-1",
    });
    expect(result).toEqual({ allowed: true });
  });

  it("refuses an approver demoted to member", async () => {
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "member"],
      [roleKey("org-a", "starter-1"), "member"],
    ]);
    const result = await verifyReportAuthority(fakeAuthDb(roles), {
      orgId: "org-a",
      approverId: "admin-1",
      starterId: "starter-1",
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toMatch(/no longer an owner or admin/);
    }
  });

  it("refuses when the starter is no longer a member", async () => {
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
    ]);
    const result = await verifyReportAuthority(fakeAuthDb(roles), {
      orgId: "org-a",
      approverId: "admin-1",
      starterId: "starter-1",
    });
    expect(result.allowed).toBe(false);
    if (!result.allowed) {
      expect(result.reason).toMatch(/no longer a member/);
    }
  });
});

describe("SalesReportWorkflow", () => {
  it("demotes the approver between approval and publish, and the report is not published", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });

    // At approval time the approver is an admin. The wait step then demotes
    // them before the Workflow's fresh authority check runs.
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
      [roleKey("org-a", "starter-1"), "member"],
    ]);
    const log: StepLog = { done: [], waited: [] };
    const step = fakeStep({
      log,
      onWait: async () => {
        roles.set(roleKey("org-a", "admin-1"), "member");
        return { payload: { approvedBy: "admin-1" } };
      },
    });

    await runSalesReport(
      { AUTH_DB: fakeAuthDb(roles) },
      makeDeps(store, roles),
      workflowEvent("run-1"),
      step,
    );

    const row = store.get("org-a", "run-1");
    expect(row?.status).toBe("refused");
    expect(row?.approvedBy).toBeNull();
    expect(row?.stopReason).toMatch(/no longer an owner or admin/);
    expect(log.done).toContain("verify-approval-authority");
    expect(log.done).toContain("refuse-report-authority");
    expect(log.done).not.toContain("publish-report");
    expect(log.waited).toEqual(["wait-for-approval"]);
  });

  it("publishes when authority still holds at publish time", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
      [roleKey("org-a", "starter-1"), "member"],
    ]);
    const log: StepLog = { done: [], waited: [] };
    const step = fakeStep({
      log,
      onWait: async () => ({ payload: { approvedBy: "admin-1" } }),
    });

    await runSalesReport(
      { AUTH_DB: fakeAuthDb(roles) },
      makeDeps(store, roles),
      workflowEvent("run-1"),
      step,
    );

    const row = store.get("org-a", "run-1");
    expect(row?.status).toBe("completed");
    expect(row?.approvedBy).toBe("admin-1");
    expect(row?.stopReason).toBeNull();
    expect(log.done).toContain("publish-report");
    expect(log.done.indexOf("verify-approval-authority")).toBeLessThan(
      log.done.indexOf("publish-report"),
    );
  });

  it("refuses the run when approval times out", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
      [roleKey("org-a", "starter-1"), "member"],
    ]);
    const log: StepLog = { done: [], waited: [] };
    const step = fakeStep({ log });

    await runSalesReport(
      { AUTH_DB: fakeAuthDb(roles) },
      makeDeps(store, roles),
      workflowEvent("run-1"),
      step,
    );

    const row = store.get("org-a", "run-1");
    expect(row?.status).toBe("refused");
    expect(row?.stopReason).toMatch(/No approval was received within 7 days/);
    expect(log.done).toContain("refuse-report-timeout");
    expect(log.done).not.toContain("publish-report");
  });

  it("refuses the run when the starter has been removed before approval", async () => {
    const store = new FakeWorkflowDb();
    store.seed({
      orgId: "org-a",
      runId: "run-1",
      createdBy: "starter-1",
      year: 2026,
      lines: makeLines(),
    });
    const roles: RoleMap = new Map([
      [roleKey("org-a", "admin-1"), "admin"],
    ]);
    const log: StepLog = { done: [], waited: [] };
    const step = fakeStep({
      log,
      onWait: async () => ({ payload: { approvedBy: "admin-1" } }),
    });

    await runSalesReport(
      { AUTH_DB: fakeAuthDb(roles) },
      makeDeps(store, roles),
      workflowEvent("run-1"),
      step,
    );

    const row = store.get("org-a", "run-1");
    expect(row?.status).toBe("refused");
    expect(row?.stopReason).toMatch(/no longer a member/);
    expect(log.done).not.toContain("publish-report");
  });

  it("uses the approval event type the approve tool sends", async () => {
    expect(REPORT_APPROVAL_EVENT).toBe("report-approval");
  });
});
