/**
 * `generate_sales_report`: the durable Cloudflare Workflow behind
 * `start_sales_report`, `get_report_status` and `approve_report`.
 *
 * One run reads a year of order lines from Neon in deterministic pages,
 * computes totals by month, product and customer, saves the report, waits for
 * an approval event, re-checks the approver's role and the starter's
 * membership in D1 right before publishing, and publishes only when both
 * still hold. Every step's result is saved by Workflows, so a crash or
 * redeploy resumes from the last finished step instead of starting over.
 *
 * Every step takes the company from the Workflow's params (the tenant
 * envelope built from the verified request) and reaches Neon only through
 * the tenant router and transaction helper. No step accepts a company ID
 * from anywhere else.
 */

import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
  type WorkflowStepConfig,
} from "cloudflare:workers";
import {
  canManageMembers,
  parseRole,
  readMemberRole,
  type Role,
} from "./identity.ts";
import type { Queryable } from "./sales-db.ts";
import {
  computeSalesReport,
  loadReportPage,
  markReportFailed,
  markReportRefused,
  publishSalesReport,
  REPORT_APPROVAL_EVENT,
  REPORT_APPROVAL_TIMEOUT,
  REPORT_MAX_PAGES,
  REPORT_PAGE_SIZE,
  salesReportParamsSchema,
  saveSalesReport,
  setReportStep,
  type ReportLine,
  type SalesReport,
  type SalesReportParams,
} from "./sales-report.ts";
import { forTenant, type TenantDatabaseContext } from "./tenant-db.ts";
import {
  readTenantRoutingRecord,
  TenantRoutingError,
  type TenantRoutingRecord,
} from "./tenant-router.ts";

/** Retry policy for the database steps: a brief outage is retried, not lost. */
const DB_STEP_CONFIG: WorkflowStepConfig = {
  retries: {
    limit: 3,
    delay: "10 seconds",
    backoff: "exponential",
  },
  timeout: "1 minute",
};

/** The result of the fresh authority check before publishing. */
export type ReportAuthorityResult =
  | { allowed: true }
  | { allowed: false; reason: string };

/**
 * Re-checks, straight from D1, the two rights publishing depends on:
 *
 * 1. The approver is still an owner or admin of the company.
 * 2. The person who started the run is still a member of the company.
 *
 * A role captured when the job began is never trusted: both reads happen
 * right before the publish step, so a demotion or removal since then stops
 * the report. D1 errors throw so the Workflow retries instead of guessing.
 */
export async function verifyReportAuthority(
  authDb: D1Database,
  params: { orgId: string; approverId: string; starterId: string },
): Promise<ReportAuthorityResult> {
  const approverRow = await readMemberRole(
    authDb,
    params.orgId,
    params.approverId,
  );
  const approverRole: Role | undefined =
    approverRow === null ? undefined : parseRole(approverRow.role);

  if (approverRole === undefined || !canManageMembers(approverRole)) {
    return {
      allowed: false,
      reason:
        "The approver is no longer an owner or admin of this company, " +
        "so the report was not published.",
    };
  }

  const starterRow = await readMemberRole(
    authDb,
    params.orgId,
    params.starterId,
  );
  const starterRole: Role | undefined =
    starterRow === null ? undefined : parseRole(starterRow.role);

  if (starterRole === undefined) {
    return {
      allowed: false,
      reason:
        "The person who started this report is no longer a member of this " +
        "company, so the report was not published.",
    };
  }

  return { allowed: true };
}

/**
 * The Workflow's side-effect seams, injectable so tests can run `run()`
 * against an in-memory database and a fake step object.
 */
export type SalesReportWorkflowDeps = {
  forTenant: <T>(
    ctx: TenantDatabaseContext,
    run: (queryable: Queryable) => Promise<T>,
    options?: { readOnly?: boolean },
  ) => Promise<T>;
  readRouting: (
    authDb: D1Database,
    orgId: string,
  ) => Promise<TenantRoutingRecord | null>;
  verifyAuthority: (
    authDb: D1Database,
    params: { orgId: string; approverId: string; starterId: string },
  ) => Promise<ReportAuthorityResult>;
};

const FIXED_FAILURE_REASON =
  "The report job failed before it could finish. Start a new report.";

/** The production seams, wired to the real D1 database and tenant router. */
export function defaultSalesReportWorkflowDeps(
  env: Env,
): SalesReportWorkflowDeps {
  return {
    forTenant: (dbCtx, run, options) =>
      forTenant(dbCtx, run, { ...options, bindings: env }),
    readRouting: readTenantRoutingRecord,
    verifyAuthority: verifyReportAuthority,
  };
}

/**
 * The body of the Workflow, kept outside the class so tests can run it with
 * an in-memory database and a fake step object without constructing the
 * runtime-only `WorkflowEntrypoint` class.
 */
export async function runSalesReport(
  env: Pick<Env, "AUTH_DB">,
  deps: SalesReportWorkflowDeps,
  event: WorkflowEvent<SalesReportParams>,
  step: WorkflowStep,
): Promise<unknown> {
  const { orgId, userId, year } = salesReportParamsSchema.parse(event.payload);
  const runId = event.instanceId;

  const tenantContext = async (
    targetOrgId: string,
  ): Promise<TenantDatabaseContext> => {
    const routing = await deps.readRouting(env.AUTH_DB, targetOrgId);
    if (routing === null) {
      throw new TenantRoutingError(
        "The company has no database routing record, so the report job was refused.",
      );
    }
    return { orgId: targetOrgId, routing };
  };

  const refuseReport = async (
    targetOrgId: string,
    targetRunId: string,
    reason: string,
  ): Promise<void> => {
    const ctx = await tenantContext(targetOrgId);
    await deps.forTenant(
      ctx,
      (db) => markReportRefused(db, targetOrgId, targetRunId, reason),
      { readOnly: false },
    );
  };

  try {
    // Read the year's order lines in deterministic pages. Each page's step
    // name depends only on its page number, so a replay finds the saved
    // page instead of loading it again.
    const lines: ReportLine[] = [];
    for (let page = 1; page <= REPORT_MAX_PAGES; page++) {
      const pageLines = await step.do(
        `load-orders-page-${page}`,
        DB_STEP_CONFIG,
        async (): Promise<ReportLine[]> => {
          const ctx = await tenantContext(orgId);
          return deps.forTenant(
            ctx,
            async (db) => {
              const rows = await loadReportPage(db, orgId, year, page);
              await setReportStep(
                db,
                orgId,
                runId,
                `loading-orders-page-${page}`,
              );
              return rows;
            },
            { readOnly: false },
          );
        },
      );
      lines.push(...pageLines);
      if (pageLines.length < REPORT_PAGE_SIZE) break;
    }

    // Pure computation: the same cached pages always give the same report.
    const report: SalesReport = await step.do("compute-report", async () =>
      computeSalesReport(year, lines),
    );

    // Save the report, which moves the run to "waiting for approval".
    await step.do("save-report", DB_STEP_CONFIG, async () => {
      const ctx = await tenantContext(orgId);
      await deps.forTenant(
        ctx,
        (db) => saveSalesReport(db, orgId, runId, report),
        { readOnly: false },
      );
      return { saved: true };
    });

    // Wait for the approval event. A timeout throws inside waitForEvent, so
    // catch it here and end the run as refused instead of failing it.
    let approvedBy: string | null = null;
    let timedOut = false;
    try {
      const approvalEvent = await step.waitForEvent<{
        approvedBy?: string;
      }>("wait-for-approval", {
        type: REPORT_APPROVAL_EVENT,
        timeout: REPORT_APPROVAL_TIMEOUT,
      });
      const rawApprover = approvalEvent?.payload?.approvedBy;
      approvedBy =
        typeof rawApprover === "string" && rawApprover.trim() !== ""
          ? rawApprover
          : null;
    } catch {
      timedOut = true;
    }

    if (timedOut) {
      const reason =
        "No approval was received within 7 days, so the report was not published.";
      await step.do("refuse-report-timeout", DB_STEP_CONFIG, async () => {
        await refuseReport(orgId, runId, reason);
        return { refused: true };
      });
      return { runId, status: "refused", reason };
    }

    if (approvedBy === null) {
      const reason =
        "The approval event did not name an approver, so the report was not published.";
      await step.do("refuse-report-invalid-approval", DB_STEP_CONFIG, async () => {
        await refuseReport(orgId, runId, reason);
        return { refused: true };
      });
      return { runId, status: "refused", reason };
    }

    const approverId = approvedBy;

    // Re-check both rights fresh, right before publishing.
    const authority = await step.do(
      "verify-approval-authority",
      DB_STEP_CONFIG,
      async () =>
        deps.verifyAuthority(env.AUTH_DB, {
          orgId,
          approverId,
          starterId: userId,
        }),
    );

    if (!authority.allowed) {
      const reason = authority.reason;
      await step.do("refuse-report-authority", DB_STEP_CONFIG, async () => {
        await refuseReport(orgId, runId, reason);
        return { refused: true };
      });
      return { runId, status: "refused", reason };
    }

    await step.do("publish-report", DB_STEP_CONFIG, async () => {
      const ctx = await tenantContext(orgId);
      await deps.forTenant(
        ctx,
        (db) => publishSalesReport(db, orgId, runId, approverId),
        { readOnly: false },
      );
      return { published: true };
    });

    return { runId, status: "completed" };
  } catch (error) {
    // Leave a clear, safe reason on the report row so the status tool can
    // explain the failure, then rethrow so the Workflow marks itself errored.
    try {
      await step.do("mark-report-failed", DB_STEP_CONFIG, async () => {
        const ctx = await tenantContext(orgId);
        await deps.forTenant(
          ctx,
          (db) => markReportFailed(db, orgId, runId, FIXED_FAILURE_REASON),
          { readOnly: false },
        );
        return { failed: true };
      });
    } catch {
      console.error("sales_report_workflow could not record the failure");
    }
    throw error;
  }
}

export class SalesReportWorkflow extends WorkflowEntrypoint<
  Env,
  SalesReportParams
> {
  private readonly deps: SalesReportWorkflowDeps;

  constructor(
    ctx: ExecutionContext,
    env: Env,
    deps?: SalesReportWorkflowDeps,
  ) {
    super(ctx, env);
    this.deps = deps ?? defaultSalesReportWorkflowDeps(env);
  }

  async run(
    event: WorkflowEvent<SalesReportParams>,
    step: WorkflowStep,
  ): Promise<unknown> {
    return runSalesReport(this.env, this.deps, event, step);
  }
}
