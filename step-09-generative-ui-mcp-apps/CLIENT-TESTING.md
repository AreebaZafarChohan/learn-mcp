# Step 09 client-testing checklist

Deployed Worker: `https://learn-mcp-step-09.areebazafar715.workers.dev`

MCP endpoint: `https://learn-mcp-step-09.areebazafar715.workers.dev/mcp`

Use test accounts only. Never connect production customer data.

## What is already verified on the deployment

Checked on 2026-12-29:

- `GET /.well-known/oauth-protected-resource/mcp` returns HTTP 200 with this Worker's `/mcp` resource.
- `GET /.well-known/oauth-authorization-server` returns HTTP 200 with this Worker's issuer and OAuth endpoints.
- `GET /get-session` returns HTTP 200 with `null` when no browser session is present.
- An unauthenticated `POST /mcp` returns HTTP 401.
- The deployed Worker has `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, `BETTER_AUTH_SECRET` (hidden secret), `AUTH_DB`, `TENANT_KV`, `HYPERDRIVE`, `ENTERPRISE_HYPERDRIVE` and `AI` bound.
- Local automated tests (after `get_latest_orders` addition + formatting regression fix): 938 passed, 6 skipped, 10 todo (54 test files passed, 1 skipped), including widget resource registration, `_meta.ui.resourceUri` links, self-contained HTML checks, form-option tenant queries, the existing cross-tenant suite, and dedicated `get_latest_orders` tests (retrieval/desc order, limits, empty result, tenant isolation, unauthorized access, widget suppression/independent registration).
- Read-only real-database check with the `stockroom_app` runtime role: the seeded learner organization returns orders (`SO-2026-0050` first), 14 form customers, 12 form products and 12 monthly sales-summary rows.

## Verified client test results (2026-12-29)

Browser clients tested: Claude.ai (web), Claude Desktop, and ChatGPT (web).

### Test 1 — OrdersTable
- Claude.ai: PASS — real order data displayed through OrdersTable.
- ChatGPT: PASS — real order data displayed through OrdersTable.

### Test 2 — SalesChart
- Claude.ai: PASS — real monthly sales data displayed through SalesChart.
- ChatGPT: PASS — real monthly sales data displayed through SalesChart.

### Test 3 — OrderForm
- Claude.ai: PASS — form opened and customers/products loaded; Create order clicked and a successful creation response observed.
  - Observed created order: Order ID `SO-2008-0051`, Customer Adeel Anwar, Product Chili Powder 100g, Quantity 1, Total 210.00, Date 2008-02-22.
- ChatGPT: PASS — form opened and customers/products loaded. The form was not submitted.

### Test 4 — Plain-text fallback (observed 2026-12-29, before `get_latest_orders`)
- Claude.ai: PARTIAL PASS — monthly sales returned as plain text; could not freshly retrieve the latest five orders without invoking the tool that auto-renders OrdersTable (earlier order results were reused, not freshly retrieved).
- ChatGPT: PARTIAL PASS — monthly sales returned as plain text without rendering a widget; could not retrieve the latest five individual orders through the text-only tool. No iframe, widget, card, or chart rendered in the strict ChatGPT test.
- This limitation applied before the dedicated `get_latest_orders` tool was implemented.

### Claude Desktop
- TESTED (2026-12-29, before `get_latest_orders`). Same observed results as Claude.ai browser:
  - OrdersTable: PASS (real order data)
  - SalesChart: PASS (real monthly sales)
  - OrderForm: PASS (form opened, customers/products loaded)
  - Plain-text fallback: PARTIAL PASS (monthly sales in plain text; could not freshly retrieve latest five orders without invoking the OrdersTable tool)
- No separate Claude Desktop screenshot is recorded.

### get_latest_orders (plain-text tool) — deployed production test (2026-12-29)

Production endpoint: `https://learn-mcp-step-09.areebazafar715.workers.dev/mcp` (Worker `learn-mcp-step-09`, version `d174c290-8e3d-4390-9214-e5bf91f153da`).

- ChatGPT (web): **PASS** — called the actual dedicated `get_latest_orders` tool; default limit 5; returned five orders; displayed ordinary plain text; did not open OrdersTable, SalesChart, or the MCP App iframe; did not call alternative Stockroom business tools.
- Claude.ai (web): **PASS** — called the actual dedicated `get_latest_orders` tool; default limit 5; returned five orders; displayed ordinary plain text; did not open OrdersTable, SalesChart, or the MCP App iframe; did not call alternative Stockroom business tools.
- Claude Desktop: **PASS** (user-reported matching result; no independently inspected Claude Desktop screenshot file found in `assets/evidence-img/`) — called the actual dedicated `get_latest_orders` tool; default limit 5; returned five orders; displayed ordinary plain text; did not open OrdersTable, SalesChart, or the MCP App iframe; did not call alternative Stockroom business tools.

All three clients returned matching results (same five order IDs, same order): `SO-2026-0052`, `SO-2026-0050`, `SO-2026-0049`, `SO-2026-0048`, `SO-2026-0047`.

Evidence screenshots (verified present): `assets/evidence-img/chatgpt-latest-orders.png`, `assets/evidence-img/claude-latest-orders.png`. Expected `claude-desktop-latest-orders.png` was **not found** in `assets/evidence-img/` or the step-09 root.

Limitations / evidence notes:
- Tool response does not expose a company ID, so independent tenant identity verification remains a separate limitation.
- Currency was not specified by the tool response.
- Order `SO-2026-0051` was not investigated; do not infer why it was absent.
- The documented successful test used the default limit of 5; explicit-limit testing was not performed/claimed.
- The previous plain-text limitation (could not retrieve latest five individual orders without triggering OrdersTable / text-only tool limitation) applied before this dedicated `get_latest_orders` tool was implemented.

### Screenshot evidence (verified 2026-12-29; latest-orders screenshots verified 2026-12-29)
Root folder:
- `claude.png`
- `chatgpt.png`

`assets/evidence-img/`:
- `claude.png`, `chatgpt.png`
- `claude-orders.png`, `chatgpt-orders.png`
- `claude-sales.png`, `chatgpt-sales.png`
- `claude-order-form.png`, `chatgpt-order-form.png`
- `claude-order-created.png`, `chatgpt-order-created.png`
- `claude-no-orders-return.png`, `chatgpt-no-orders-return.png`
- `claude-latest-orders.png`, `chatgpt-latest-orders.png` (present)
- `claude-desktop-latest-orders.png` — **not found** (expected filename; no matching Desktop latest-orders screenshot found in `assets/evidence-img/` or step-09 root)

The client checks below still need a person to run them in Claude (web and Desktop) and ChatGPT, and screenshots saved as `claude.png` and `chatgpt.png` in this folder.

## Before connecting

The Step 09 D1 sign-in database has been given the same learner account, organization, owner membership and tenant route as Step 08, and that organization has been seeded with the 50 sample orders, 14 customers and 12 products in this step's Neon branch. Sign in with the same email and password you used for Step 08. If you prefer a new account, use the **Create account** form on the Worker's login page and then seed its organization from the step folder with `npm run db:seed -- <organization-id>`.

To connect:

1. In Claude (web or Desktop), open **Settings -> Connectors -> Add custom connector** and enter the `/mcp` URL above.
2. In ChatGPT, enable **Plugins** (formerly developer mode) and add a custom MCP server with the `/mcp` URL above.
3. Complete the Worker's sign-in page and approve consent. If the tool list looks stale after a deploy, remove the connector and add it again.

## Model-selection prompts (Prompt 6)

Each prompt should select a different widget. The model chooses from tool names, descriptions and the linked `ui://` resource.

| Prompt | Expected tool | Expected widget |
| --- | --- | --- |
| "Show me my most recent orders." | `list_orders` | `OrdersTable` — rows with order, date, customer, city, lines, units and total |
| "List orders that include Sugar 1kg." | `list_orders` (product filter) | `OrdersTable` |
| "Show revenue by month." | `get_sales_summary` with `groupBy: "month"` | `SalesChart` — bars by month |
| "What are my top products by revenue?" | `get_sales_summary` with `groupBy: "product"` | `SalesChart` — bars by product with units detail |
| "Who are my top customers by revenue?" | `get_sales_summary` with `groupBy: "customer"` | `SalesChart` — bars by customer with order counts |
| "Let me fill in a new order." | `open_order_form` | `OrderForm` — customer picker, date and product lines |
| "Create an order for customer C-001 with 2 of P-001." (use real IDs from the form) | `create_order` directly | `OrderForm` confirmation panel for the saved order |

The tool descriptions say which question each tool answers: `list_orders` for browsing individual orders, `get_sales_summary` for totals/trends/rankings, `open_order_form` for filling in an order interactively, and `create_order` for saving an order when every value is already known.

## Client test matrix

Mark each row **PASS**, **FAIL** or **BLOCKED** for claude.ai, Claude Desktop and ChatGPT, and note the date and any difference you see.

### 1. Rendering

- [ ] Connect with the learner account and confirm the connector lists `list_orders`, `get_sales_summary`, `open_order_form` and `create_order`.
- [ ] Ask "Show me my most recent orders." The **OrdersTable** renders with real rows from this company, not raw JSON or a blank card. Check the table scrolls horizontally in a narrow panel and columns are readable.
- [ ] Ask "Show revenue by month." The **SalesChart** renders horizontal bars, labels, formatted rupee/USD-style numbers and a footnote.
- [ ] Ask "What are my top products by revenue?" The chart shows product bars and unit counts.
- [ ] Ask "Let me fill in a new order." The **OrderForm** renders customer and product dropdowns populated only with this company's data.
- [ ] Ask a question whose answer is small and text-only (for example "How many orders do I have?"). Confirm the server still returns useful text and does not force a widget when text is better.
- [ ] Confirm the widget page makes no external network request; everything (React, `@modelcontextprotocol/ext-apps`, CSS) is inside the `ui://` HTML.

### 2. Theming and accessibility

- [ ] In light mode, text, borders, inputs and buttons are readable; the card background blends with the host.
- [ ] Switch the client to dark mode (or change the host theme) and confirm the widget updates its text, surfaces, controls and alerts without reloading. Check native `<select>`, `<input type="date">` and number controls remain readable.
- [ ] Confirm long customer names, product names and error text wrap instead of being clipped.
- [ ] Tab through the OrderForm: focus rings are visible on selects, inputs, Add product line, Remove and Create order.
- [ ] Check the OrdersTable has a caption/headers for screen readers and numeric columns are right-aligned.
- [ ] Confirm the chart does not rely on colour alone: each row has a visible label and numeric value.

### 3. Tool callbacks (widget to host to server)

- [ ] In **OrderForm**, choose a customer, add one product line with a quantity, and press **Create order**. The widget calls `create_order` through the host and shows the saved-order confirmation with order ID, date, lines, quantities, unit prices and total.
- [ ] Ask "Show my most recent orders." The new order appears at the top of **OrdersTable** (or on the first page if many orders share the date), and the total matches the confirmation.
- [ ] Press **Start another order**; the form resets, preserving only safe defaults from the last options payload. Submit a second order and confirm it succeeds.
- [ ] Try two lines with the same product; the widget refuses before calling the host with a clear inline message.
- [ ] Leave the customer blank or set quantity to `0`/`1.5`; the widget shows a clear validation message and makes no server call.
- [ ] Add several lines; the line count note counts up to 50 and **Add product line** disables at the limit. Quantity above 1000 is refused.
- [ ] In a member-role account (if available), confirm widget options load only the member's company and `create_order` still re-checks the caller's company and role on the server. No widget sends a company or user ID.

### 4. Error and empty states

- [ ] Ask for orders in a date range with no matches (for example `from: 1999-01-01, to: 1999-01-02`). **OrdersTable** shows the "No orders found" panel, not an empty table or a crash.
- [ ] Ask for a sales summary with no matching orders. **SalesChart** shows the "No sales to chart" panel.
- [ ] Force a tool error from the chat (for example ask for an impossible date such as `2026-02-30`). The client shows the server's readable error, and no widget renders a broken screen.
- [ ] In **OrderForm**, temporarily stop the network or simulate a tool failure if possible; the form stays usable and shows the error message inline, not a blank page.
- [ ] While a tool call is running, the widget shows its loading panel (or the host's own loading UI) before the result arrives.

### 5. Portability differences to record

Record what actually happens in each client. Known places where clients can differ, to check during the run:

- **Widget container size:** some hosts show widgets in a narrow inline panel without a full-screen button; the table should scroll and the chart should stack at narrow widths.
- **Theming tokens:** Claude and ChatGPT may send different or partial host style variables; check fallback colours still read correctly in both light and dark mode.
- **Tool callback visibility:** some hosts show the widget-initiated `create_order` call as a separate tool step in the chat, others update only the widget. Confirm the confirmation appears inside the widget in both cases.
- **Reconnect/cache behaviour:** a connector may keep an old tool list or cached resource HTML after a deploy; removing and re-adding the connector should fix it.
- **Text fallback:** confirm the tool's text answer is still present in the result even when the host renders the widget, so a client that cannot show MCP Apps still answers.
- **ChatGPT Plugins (formerly developer mode):** confirm the custom server appears under Plugins and that MCP Apps resources render there; record the exact client build/date if a widget does not appear.

## Screenshots

Save one screenshot per client in this folder:

- `claude.png`: a React widget (OrdersTable, SalesChart or OrderForm) rendering in the chat in Claude (web or Desktop).
- `chatgpt.png`: a React widget rendering in the chat in ChatGPT.

Crop out private information, tokens and email addresses you do not want to share. Keep the widget title and a few real rows or bars visible.
