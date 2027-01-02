https://learn-mcp-step-13.princesschohan755.workers.dev/mcp

# Step 13 - Durable Jobs with Cloudflare Workflows

**Deployed Worker:** https://learn-mcp-step-13.princesschohan755.workers.dev
**MCP endpoint:** https://learn-mcp-step-13.princesschohan755.workers.dev/mcp
**Deployed version ID:** `2d5db9dc-99f5-4d34-8857-a87d86d8fa49`

Route: On my own
Hours: in class ___ • at home ___ • total ___

## What I built and how to run it

- `src/sales-report.ts` - Zod schemas for the report, run parameters, tool inputs/outputs and summaries; SQL for creating, reading, stepping, saving, refusing, failing and publishing a report; the pure `computeSalesReport` function (month, product and customer totals from loaded order lines); and short text renderers. `REPORT_PAGE_SIZE` is 500, `REPORT_MAX_PAGES` is 20, approval waits up to 7 days, and stored reports keep the top 10 products and customers while the status summary shows the top 5.
- `src/sales-report-workflow.ts` - `SalesReportWorkflow` (the Workflow class) and `runSalesReport`, the testable body it delegates to. Steps are `load-orders-page-N` (deterministic paged reads, update `current_step`), `compute-report`, `save-report`, `wait-for-approval` (waits for a `report-approval` event for 7 days), `verify-approval-authority` (fresh D1 re-check right before publishing) and `publish-report`; timeout, invalid approval, lost authority and errors end as `refused` or `failed` with a safe reason. `verifyReportAuthority` requires the approver to still be an owner or admin and the starter to still be a member.
- `src/workflow-names.ts` - `SALES_REPORT_WORKFLOW_NAME = "learn-mcp-step-13-sales-report"`.
- `cloudflare.config.ts` - `exports.SalesReportWorkflow` and the `SALES_REPORT_WORKFLOW` binding (`bindings.workflow` with `exportName: "SalesReportWorkflow"`); Step 13's own D1 (`learn-mcp-step-13-auth`), KV (`learn-mcp-step-13-tenants`), queues (`learn-mcp-step-13-order-imports` and `-dlq`) and both Hyperdrive configs (`learn-mcp-step-13-shared` and `-enterprise`, query caching disabled). `compatibilityDate` is `2026-12-31`.
- `src/index.ts` - re-exports `SalesReportWorkflow` so the Workflow export is found.
- `src/server.ts` - registered `start_sales_report` (write tool, write rate limit checked, inserts the report row, creates the Workflow instance with id `runId` and returns it right away), `get_report_status` (company-scoped read of status, step, error/stop reason and summary) and `approve_report` (owner/admin only, company-scoped, sends the `report-approval` event with `approvedBy` through `env.SALES_REPORT_WORKFLOW.get(runId).sendEvent`).
- `src/db-config.ts` - Step 13 Hyperdrive ID constants for the shared and enterprise bindings.
- `db/migrations/0012_sales_reports.sql` - `public.sales_reports` with `run_id` unique, status/approval/report consistency checks, forced row-level security with `tenant_isolation` using/with-check against `app.tenant_id`, connector grants SELECT/INSERT/UPDATE, and a self-check block. Applied to the `step-13` Neon branch (`neondb` shared and `stockroom_enterprise`).
- `test/sales-report.test.ts` - 17 tests: report totals, schemas, company scoping, refusal and failure paths, approval timeout, approver demotion between approval and publish, removed starter, and successful publish.
- `test/stateless.test.ts` and `test/tenancy/identity.test.ts` - updated the expected tool lists and write-tool annotations for the three new tools.
- Run locally: `npm install`, `npm run dev`; verify: `npm run typecheck`, `npm test`; deploy: `npm run deploy`.

## Verification done

- `npm run typecheck` - PASS.
- `npm run build` - PASS.
- `npm test` (local Workers runtime Vitest) - full suite PASS: 64 test files, 1048 tests passed, 6 skipped, 10 todo; `test/sales-report.test.ts` PASS (17 tests); `test/stateless.test.ts` and `test/tenancy/identity.test.ts` PASS.
- `npx cf deploy --dry-run` - config accepted; `env.SALES_REPORT_WORKFLOW (SalesReportWorkflow (defined in learn-mcp-step-13))` listed as a Workflow binding.
- Neon migration `0012_sales_reports.sql` applied on the `step-13` branch; `public.sales_reports` exists with RLS enabled/forced and `stockroom_app` grants.
- New resources created on the `second-account` profile (the default account was at its 10-Hyperdrive limit): D1 `learn-mcp-step-13-auth` (all auth migrations applied remotely), KV `learn-mcp-step-13-tenants`, queues `learn-mcp-step-13-order-imports` and `learn-mcp-step-13-order-imports-dlq`, Hyperdrive `learn-mcp-step-13-shared` (`02eb270fca604626a5d0792516302a95`) and `learn-mcp-step-13-enterprise` (`0b9a374071be4b7f9650e559f0a4efbc`), both on the `step-13` Neon host with query caching disabled.
- `npm run deploy` - deployed `learn-mcp-step-13` with the Workflow trigger:
  - `https://learn-mcp-step-13.princesschohan755.workers.dev`
  - Consumer/producer for `learn-mcp-step-13-order-imports` and consumer for `learn-mcp-step-13-order-imports-dlq`
  - workflow: `learn-mcp-step-13-sales-report`
- Deployed `BETTER_AUTH_SECRET` set via a temporary `--secrets-file` during deploy (secret file deleted afterwards; never printed).
- `POST /mcp` without a token returns `401`.
- `npx cf workflows instances list --workflow-name learn-mcp-step-13-sales-report` - 4 runs, all `complete` after the client tests.
- `npx cf workflows instances get fed55d20-cf2a-42d0-990b-8b0aa6e12281 --workflow-name learn-mcp-step-13-sales-report` - `success: true`, `step_count: 6`: `load-orders-page-1-1`, `compute-report-1`, `save-report-1`, `wait-for-approval-1` (event `report-approval`), `verify-approval-authority-1` (`{"allowed":true}`), `publish-report-1` (`{"published":true}`).
- Retry drill: a temporary throw in `load-orders-page-1` (guarded by a 300-second KV key) showed in run `b9b81e8e-6f8d-459f-95d1-32615989cbbd` the first attempt `"success": false` with `"message": "retry drill"` and the second attempt `"success": true` 10 seconds later; the drill was removed and the clean Worker redeployed (`2d5db9dc-99f5-4d34-8857-a87d86d8fa49`).

## Client evidence

- Live setup: signed in through Claude and ChatGPT to `https://learn-mcp-step-13.princesschohan755.workers.dev/mcp`; the signed-in company is org ID `uv46uHLEt4FNRxQdZa5wfcBrVqmM0xJq`. Seeded its 2026 data on the `step-13` Neon branch: 6 customers, 8 products (3 categories), 24 orders and 48 order lines from `2026-01-08` to `2026-12-20`, total revenue `152,385.00`.
- Prompt used in both clients:

```text
Start a 2026 year-end sales report with start_sales_report. Then call get_report_status with the returned runId until it shows waiting_for_approval, and show me the report summary. Then call approve_report with that runId, and call get_report_status again until it shows completed.
```

- **Claude (claude.png):**
  - Before seeding, run `78c89924-49be-4e82-b915-fc7557259d02` completed with 0 orders and 0.00 revenue (an honest empty report; the signed-in company had no orders yet).
  - After seeding, run `7b0fb759-aab0-4d5e-a2eb-306fb3dae2cc` completed and published with 24 orders and 152,385.00 revenue, matching the monthly/product/customer summary.
- **ChatGPT (chatgpt.png):**
  - Before seeding, run `ad50361e-e154-448f-9bd2-6d1f51447d2d` completed with 0 orders and 0.00 revenue.
  - After seeding, run `fed55d20-cf2a-42d0-990b-8b0aa6e12281` completed with 24 orders, 152,385.00 revenue, all 12 monthly totals, the top 5 products and the top 5 customers.
- Retry evidence runs (waiting for approval, not approved during the drill): Claude run `b9b81e8e-6f8d-459f-95d1-32615989cbbd` showed the failed first attempt and successful retry; ChatGPT run `7965a75b-d5fc-477d-b82a-5ab544e1513e` succeeded on its first attempt because the Claude run had already set the drill key.

## My decisions

1. I used a Cloudflare Workflow instead of building the report inside one tool call: `start_sales_report` records the report row and creates the instance with `runId`, then returns right away so the client can poll with `get_report_status`.
2. I split the read into deterministic pages (`load-orders-page-N`, page size 500, max 20 pages) with ordered queries, so every step is named, cached by Workflows on replay, and cannot duplicate or skip lines. The report save and publish update the same `run_id` row, so retries are idempotent.
3. I put the tenant envelope (`orgId`, `userId`, `requestId`) in the Workflow params and made every database step go through the tenant router and `forTenant` (RLS per transaction). The tools never take a company or user ID as input, and status/approval reads are scoped to the caller's company, so another company's `runId` is "not found".
4. I used `step.waitForEvent` for approval with a 7-day timeout and a typed event payload (`report-approval` with `approvedBy`). A timeout or an event without an approver ends as `refused` with a clear reason instead of publishing or failing silently.
5. I re-check authority fresh from D1 right before publishing: the approver must still be an owner/admin and the starter must still be a member. A demotion or removal since the job started stops the report as `refused` and the publish step never runs.
6. I re-check the write rate limit only on `start_sales_report`, mark failures with a fixed safe reason (`markReportFailed`) while rethrowing so the Workflow shows an error, and never expose internal database details in status output.
7. I created separate Step 13 Hyperdrive configs with query caching disabled, separate D1, KV and queues on the second Cloudflare account, and set `compatibilityDate` to `2026-12-31` because the installed runtime rejected `2027-01-01`.

## Practice

Practice: [your answers, given before you saw the key]

## Reflection

- What I learned: I learned how Cloudflare Workflows run a long job as separate steps and save each step's result, so a retry continues from where it stopped instead of starting again. I also understood how `step.waitForEvent` pauses a run for approval, and why the tenant and role check must happen again before publishing.
- What was hard, and how I got past it: Setting up new Hyperdrive configs was the hardest part because my first account had reached its 10-config limit, so I moved the Step 13 resources to my second account. I also hit the compatibility-date error, and had trouble testing the Workflow class because its constructor only works in the Workers runtime. I moved the logic into `runSalesReport` with injectable dependencies, fixed the date, and reran typecheck, build and the full test suite.
- What I will learn next on my own: Next I want to learn how MCP Tasks sit on top of a Workflow and how clients use them to follow long-running work.
