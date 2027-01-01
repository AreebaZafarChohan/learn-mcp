# Step 12 - Background Work with Queues

**Deployed Worker:** https://learn-mcp-step-12.princesschohan755.workers.dev
**MCP endpoint:** https://learn-mcp-step-12.princesschohan755.workers.dev/mcp
**Deployed version ID:** `edd86c9a-5b4e-40ed-8fbd-4ff7ea1b33f4`

Route: On my own
Hours: in class ___ - at home ___ - total ___

## What I built and how to run it

- `src/order-imports.ts` - shared CSV parser and validator (header `order_date,customer_id,product_id,quantity`, up to 500 rows and 32 KB per import), batch splitter (50 rows per message), tenant-envelope message builder/parser, and the deterministic order ID `IMP-<importId>-<rowNumber>`.
- `src/import-tools.ts` - `bulk_import_orders` producer SQL (record the import, mark it failed when queueing fails, send batch messages) and `get_import_status` status SQL plus small text/structured renderers (at most 10 failed rows listed, failures grouped into at most 5 reasons).
- `src/import-consumer.ts` - main queue consumer and dead-letter queue consumer. Every batch is processed inside `forTenant` (tenant router + RLS), reads the company/user from the message's envelope, proves the import belongs to that company and user, re-checks the user's current membership and role in D1 before writing (marks the import `refused` with a reason if lost), validates each row, records failed rows with a reason, and writes valid orders/order items. `import_rows` key `(org_id, import_id, row_number)` makes redelivery idempotent. Transient database/routing/D1 failures call `message.retry()`, malformed or non-owned messages are acknowledged.
- `src/index.ts` - `queue()` handler dispatches by `batch.queue`: `learn-mcp-step-12-order-imports` runs the main consumer, `learn-mcp-step-12-order-imports-dlq` runs the dead-letter consumer (marks pending rows failed with the DLQ reason so the import finishes).
- `cloudflare.config.ts` - `ORDER_IMPORTS` queue producer binding; consumer triggers for the main queue (batch size 10 messages, max concurrency 2, max retries 4, retry delay 30 s, dead-letter queue `learn-mcp-step-12-order-imports-dlq`) and the DLQ (max retries 5, retry delay 60 s).
- `src/server.ts` - registered `bulk_import_orders` (write tool, write rate limit checked, `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: false`) and `get_import_status` (`readOnlyHint: true`).
- `src/identity.ts` - `parseRole`, `canImportOrders`, and `readMemberRole` (reads current role from D1 for the background re-check).
- `src/tenant-db.ts` - `forTenant` accepts a `TenantDatabaseContext` (org ID plus routing record) so the consumer uses the same tenant router and RLS transaction helper as tools.
- `db/migrations/0011_order_imports.sql` - `public.imports` and `public.import_rows`, forced row-level security with `tenant_isolation` using/with-check against `app.tenant_id`, connector grants SELECT/INSERT/UPDATE, and a self-check block. Applied to the `step-12` Neon branch (`neondb` shared and `stockroom_enterprise`).
- `test/order-imports.test.ts` - header, limits (rows and UTF-8 bytes), CSV quoting, row validation, batching, message parsing, deterministic order IDs.
- `test/import-consumer.test.ts` - 100-row batch with one bad row (99 saved, 1 reported), idempotent redelivery, removed-user mid-import refusal, non-import role refusal, cross-tenant/foreign import skips, retry vs non-retry behaviour, dead-letter queue completion and idempotency, status ownership and small responses.
- `sample-order-import.csv` - sample CSV with 6 valid rows and 4 deliberately bad rows for the live client test.
- Run locally: `npm install`, `npm run dev`; verify: `npm run typecheck`, `npm test`; deploy: `npm run deploy`.

## Verification done

- `npm run typecheck` - PASS.
- `npm test` (local Workers runtime Vitest) - new Step 12 test files PASS (49 tests); `test/stateless.test.ts` (tool list and annotations) PASS; `test/tenancy/identity.test.ts` (identity fields and company isolation) PASS; `test/deploy-preflight.test.ts` PASS.
- `npm run test:ci` - 62 of 63 test files and 1024 tests passed; `test/stateless.test.ts` worker exited unexpectedly once under parallel load and then passed when run alone. Rerun `npm test` for final evidence before commit.
- `npm run deploy:preflight` - READY=true (Worker name, compatibility date, D1, KV, Hyperdrive IDs, Durable Object export, queue binding `ORDER_IMPORTS` = `learn-mcp-step-12-order-imports`, auth URLs, secret bindings).
- `npm run deploy` - deployed `learn-mcp-step-12` with producer and two consumers:
  - `https://learn-mcp-step-12.princesschohan755.workers.dev`
  - Producer for `learn-mcp-step-12-order-imports`
  - Consumer for `learn-mcp-step-12-order-imports`
  - Consumer for `learn-mcp-step-12-order-imports-dlq`
- Deployed `BETTER_AUTH_SECRET` set via a temporary `--secrets-file` during the first deploy (secret file deleted afterwards; never printed).
- `POST /mcp` without a token returns `401` and `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/mcp"`; the protected-resource metadata returns `200`.
- `npx cf queues metrics get 83843658c2794784a105cb0e5383102a` - backlog 0, backlog bytes 0 (before the live test); `npx cf queues metrics get de49175883c542e59d01054c2a0227f3` for the DLQ.

## File uploads note (README looking ahead)

Right now the CSV text travels inside the `bulk_import_orders` tool call, so it passes through the model's context and has to stay small (32 KB / 500 rows). Once clients support the MCP File Uploads extension, the server would give the client an upload target (for example a pre-signed URL to Cloudflare R2 under an `org:<orgId>:` key built with the tenant helper), the client would upload the CSV bytes directly over HTTPS so they never pass through the model, and `bulk_import_orders` would take the uploaded file ID instead of CSV text. The Worker would then read the object from R2, validate the same header and row limit server-side, and queue the same tenant-enveloped batches; the size limit and tenant checks stay.

## Client evidence

- Live setup: signed in through Claude and ChatGPT to `https://learn-mcp-step-12.princesschohan755.workers.dev/mcp`, company `Sara Chohan's company` (org ID `0GePr4Uk10i3xQeYloBokBY9twGmwNKH`), then seeded the demo company data into that org from the `step-12` Neon branch: `npm run db:seed -- 0GePr4Uk10i3xQeYloBokBY9twGmwNKH` (14 customers, 12 products, 50 orders, 77 order items).
- Sample CSV: `sample-order-import.csv` (10 data rows: 5 valid, 5 deliberately bad).
- **Claude (claude.png):**
  - Before seeding, the same CSV returned import `52e42853-960f-495e-b213-4caf98098cad`, completed with 0 saved / 10 failed (all customer lookups failed), proving the queue, consumer, failed-row reporting and status path work end to end.
  - After seeding, returned import `9ca85c82-6d64-44c3-ad97-bcb70e94bc77`, completed with 5 saved (rows 2, 3, 8, 9, 11) and 5 failed: row 4 invalid date, row 5 customer `C-999` not found, row 6 product `P-999` not found, row 7 quantity 0, row 10 quantity column missing.
- **ChatGPT (chatgpt.png):**
  - Before seeding, import `9faaa791-6ac2-46d0-b39e-e5f3d27f93cd`, completed with 0 saved / 10 failed.
  - After seeding, import `d8b5c258-af85-42b0-bda3-7f0f754d3a15`, completed with 5 saved (rows 2, 3, 8, 9, 11) and 5 failed with the same reasons: row 4 invalid date, row 5 customer `C-999` not found, row 6 product `P-999` not found, row 7 quantity 0, row 10 missing quantity.
- Database check after the live tests (`imports` and `orders` for the signed-in org on the `step-12` Neon branch): four imports all `completed` (two with 0 done/10 failed, two with 5 done/5 failed); 10 imported orders (`IMP-%`) with 10 order items, and 60 orders total (50 seeded + 10 imported).
- Queue backlog after the live tests: `npx cf queues metrics get 83843658c2794784a105cb0e5383102a` -> backlog 0; `npx cf queues metrics get de49175883c542e59d01054c2a0227f3` -> DLQ backlog 0.

## My decisions

1. I used Cloudflare Queues to move bulk imports off the MCP request: `bulk_import_orders` only validates the CSV, records the import and queues batches of 50 rows, then returns the import ID right away.
2. I made every queue message carry the tenant envelope (`orgId`, `userId`, `requestId`) and never read a company or user from the CSV. The consumer routes through the Step 7 tenant router and RLS transaction helper, so every write is scoped to the envelope's company.
3. I re-check the user's current membership and role in D1 before writing each batch, because a background job runs after the request and the user may have been removed or demoted. If authority is gone, the import is marked `refused` with a reason and later messages do nothing.
4. I used `(org_id, import_id, row_number)` in `import_rows` as the idempotency key and derived the order ID from the import ID and row number (`IMP-<importId>-<rowNumber>`), so at-least-once delivery can never create a duplicate order.
5. I validate each row and record failed rows with a reason rather than failing the whole batch: one bad row in a batch of 100 still leaves the other 99 saved.
6. I distinguished retryable errors (database, routing metadata or D1 unavailable) from non-retryable ones (malformed message, missing or foreign import, handled batch): transient errors call `message.retry()`, the rest are acknowledged. A dead-letter consumer marks the remaining rows failed with a reason so the import finishes instead of staying `in_progress` forever.
7. I limited `get_import_status` to the signed-in user's own imports, listed at most 10 failed rows and grouped many failures into at most 5 reasons, so large imports still return a small response.

## Practice

Practice: [your answers, given before you saw the key]

## Reflection

- **What I learned:** I learned how Cloudflare Queues help process large tasks in the background without making users wait. I understood batching, retries, dead-letter queues and idempotency, and how to keep imports safe with tenant isolation and permission checks.

- **What was hard, and how I got past it:** The hardest part was setting up the queues and making sure failed or repeated messages did not create duplicate orders. I also faced a compatibility-date issue with the Cloudflare runtime. I fixed it by using a supported date, improving the consumer logic and running the full test suite again.

- **What I will learn next on my own:** I want to learn how Cloudflare Workflows manage longer jobs with multiple steps, waits and progress tracking.
