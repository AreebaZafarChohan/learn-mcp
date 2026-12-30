https://learn-mcp-step-09.areebazafar715.workers.dev/mcp

# Step 09 - Generative UI with MCP Apps

**Deployed Worker:** https://learn-mcp-step-09.areebazafar715.workers.dev
**MCP endpoint:** https://learn-mcp-step-09.areebazafar715.workers.dev/mcp

Route: FDE Hackathon
Hours: total 3
Defence video: not required for this step (step 9 is not a milestone step)

## What I built and how to run it

Step 09 adds three React widgets to Stockroom's MCP server:

- **OrdersTable** (`ui://stockroom/orders-table.html`) linked to `list_orders`.
- **SalesChart** (`ui://stockroom/sales-chart.html`) linked to `get_sales_summary`.
- **OrderForm** (`ui://stockroom/order-form.html`) linked to `open_order_form` and `create_order`; the form calls `create_order` back through the host with `app.callServerTool`.

The widgets are built from `widgets/` with esbuild (`npm run build:widgets`) into self-contained HTML pages. React, React DOM, `@modelcontextprotocol/ext-apps` and the CSS are inlined, so each `ui://` resource works in the sandboxed iframe with no network requests. The generated module `src/widgets/generated.ts` is git-ignored and rebuilt automatically before `dev`, `build`, `deploy`, `test` and `typecheck`.

Each tool still returns its short text answer and `structuredContent`, so a client that cannot render MCP Apps still works. Widgets read `structuredContent` and every field is checked before rendering; untrusted text is rendered as React text, never as HTML.

Run locally from this folder:

```bash
npm install
npm run build:widgets
npm run dev
npm test
npm run deploy
```

`open_order_form` is a read-only helper that loads the signed-in company's customers and products for the form, with optional prefilled customer, date or lines. `create_order` still validates everything and re-checks the caller's company and role on the server when the widget calls it. No tool input accepts a company or user ID.

## My decisions

During Step 09, I made the following project and testing decisions:

1. I chose to use my new Step 09 account and seed its own organization instead of reusing the Step 08 account. This helped ensure that the demo data belonged to the correct authenticated organization.
2. I requested a strict read-only investigation of the OrdersTable empty-result issue before making changes to the implementation or database.
3. I decided that plain-text latest-order retrieval needed a dedicated `get_latest_orders` MCP tool instead of reusing `list_orders`, because `list_orders` opens the OrdersTable widget.
4. I required the dedicated tool to use the authenticated active company's tenant context and not accept a caller-supplied company or user ID.
5. I required automated tests for order retrieval, limits, empty results, tenant isolation, authorization, and suppression of widget metadata.
6. I approved production deployment only after local validation and deployment preflight passed.
7. I required production testing to call the actual `get_latest_orders` tool without substituting another Stockroom tool or opening an MCP App widget.
8. I chose to verify the dedicated tool in ChatGPT, Claude.ai, and Claude Desktop.
9. I required client-testing documentation to distinguish independently verified screenshots from user-reported results.
10. I chose to leave the 15 practice questions unanswered for now.
11. I decided to perform all Git operations myself rather than delegate staging, commits, tagging, or pushing.

## Reflection

**What I learned**

I learned how important authenticated tenant context is in a multi-tenant MCP application. I also learned that MCP tools can return ordinary text independently of MCP App widgets, and that automated tests alone are not enough to establish compatibility across different MCP clients.

**What was hard, and how I got past it**

One difficult issue was that the application showed zero orders even though demo data existed. I investigated the tenant and organization mismatch and used the correct Step 09 organization for seeding. Another challenge was retrieving the latest orders without opening the OrdersTable widget. I addressed this by implementing a dedicated plain-text tool, adding regression tests, fixing the newline formatting defect, and validating the deployed tool in three clients.

**What I will learn next on my own**

I want to improve my understanding of MCP Apps and how they work across different AI clients. I will explore advanced MCP tool design, authentication and authorization, multi-tenant security, and better ways to connect interactive UI components with backend tools. I also want to learn more about debugging production issues, writing reliable automated tests, and evaluating application behavior across ChatGPT and Claude. My goal is to become more confident in building secure, reliable, and user-friendly AI-powered applications.

## Client testing

The deployment checks, model-selection prompts and the Claude/ChatGPT checklist are in `CLIENT-TESTING.md`.

Verified browser results (2026-12-29, before `get_latest_orders` was added):
- Claude.ai (web): OrdersTable PASS (real order data), SalesChart PASS (real monthly sales), OrderForm PASS (form opened, customers/products loaded, Create order succeeded â€” order SO-2008-0051, Adeel Anwar, Chili Powder 100g x1, total 210.00, date 2008-02-22), plain-text fallback PARTIAL PASS (monthly sales in plain text; could not freshly retrieve latest five orders without invoking the OrdersTable tool).
- ChatGPT (web): OrdersTable PASS, SalesChart PASS, OrderForm PASS (form opened, customers/products loaded; form not submitted), plain-text fallback PARTIAL PASS (monthly sales in plain text; no iframe/widget/card/chart rendered in the strict test; could not retrieve latest five individual orders through text-only tool).

Claude Desktop (tested 2026-12-29, same observed results as Claude.ai browser, before `get_latest_orders` was added):
- OrdersTable: PASS (real order data)
- SalesChart: PASS (real monthly sales)
- OrderForm: PASS (form opened, customers/products loaded; Create order not reported for Desktop)
- Plain-text fallback: PARTIAL PASS (monthly sales in plain text; could not freshly retrieve latest five orders without invoking the OrdersTable tool)

`get_latest_orders` (dedicated plain-text MCP tool, deployed 2026-12-29, version `d174c290-8e3d-4390-9214-e5bf91f153da`):
- Retrieves the latest orders for the authenticated active company as ordinary text (no OrdersTable widget metadata / no MCP App resource reference).
- Default limit: 5; maximum: 50. Reuses the existing tenant-scoped order query.
- Automated tests cover retrieval (desc order + details), default/explicit/invalid limits, empty results, tenant isolation, unauthorized access, and widget suppression/independent registration.
- Manual browser test (default limit 5): ChatGPT (web) **PASS**, Claude.ai (web) **PASS**, Claude Desktop **PASS** (user-reported matching result; no independently inspected Desktop screenshot file found). All three called the actual dedicated `get_latest_orders` tool, returned five orders as ordinary plain text, did not open OrdersTable/SalesChart/MCP App iframe, and did not call alternative Stockroom business tools. Matching order IDs (same order): `SO-2026-0052`, `SO-2026-0050`, `SO-2026-0049`, `SO-2026-0048`, `SO-2026-0047`.
- Evidence screenshots (verified present): `assets/evidence-img/chatgpt-latest-orders.png`, `assets/evidence-img/claude-latest-orders.png`. `claude-desktop-latest-orders.png` was **not found**.
- Limitations: tool response does not expose a company ID (tenant identity not independently verified from response); currency not specified by tool response; `SO-2026-0051` not investigated (no inference made about absence); explicit-limit testing not performed/claimed (successful test used default limit 5). The previous plain-text limitation applied before this dedicated tool was implemented.

Screenshots saved as `claude.png` and `chatgpt.png` in this folder, plus additional evidence in `assets/evidence-img/`. No separate Claude Desktop screenshot is recorded for the earlier widget tests; no `claude-desktop-latest-orders.png` file was found for the latest-orders test.

## Practice

Practice questions were intentionally skipped at the learner's request (not completed; no answers recorded). The 15 questions remain at https://panaversity.github.io/learn-mcp/practice/step-09.html if the learner chooses to do them later.

