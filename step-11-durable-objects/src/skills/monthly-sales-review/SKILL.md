---
name: monthly-sales-review
description: Prepare a monthly sales review for the signed-in company. Use when the user asks for a monthly sales review, sales performance summary, monthly revenue report, or recommendations based on recent sales. Uses get_sales_summary and list_orders, then writes a short narrative with recommendations.
---

# Monthly sales review

Use this skill to prepare a short monthly sales review for the signed-in company.
The company comes from the signed-in connection. Never ask for, accept, or pass a
company or user ID.

## Goal

Produce a review a sales lead can read in a minute: what happened, what stands
out, and what to do next. Keep it factual and grounded in the tool results.

## Step 1 — Pull the numbers (totals and trends)

Call `get_sales_summary` to get the numbers you need. Prefer these views:

1. `groupBy: "month"` (with a sensible recent range, for example the last 3-6
   months when the user names no range) to see revenue and order-count trend.
2. `groupBy: "product"` to see top products by revenue.
3. `groupBy: "customer"` to see top customers by revenue.

Keep each call bounded (the tool returns ranked, limited rows). If the user gave
a date range, pass the same `from`/`to` (YYYY-MM-DD) to every summary call.

## Step 2 — Pull the recent orders (detail)

Call `list_orders` to see the latest individual orders (newest first). Use it to
spot recency, large orders, or a customer who just ordered. Do not page through
the whole history; the first page is enough for the review unless the user asked
for more. If the user gave a date range, filter with the same `from`/`to`.

## Step 3 — Choose the right view

- Use `get_sales_summary` (SalesChart) for totals, trends, and rankings.
- Use `list_orders` (OrdersTable) for individual orders and order-level detail.

Mention which view supports each point (trend/chart vs. recent orders table) so
the reader knows where the numbers came from.

## Step 4 — Write the review

Write a short narrative summary (not a data dump) with these parts:

- **Period and scope**: the date range and that it covers the signed-in company.
- **Headline numbers**: total revenue and order count for the period (from the
  month summary), and the direction of travel (up, down, flat).
- **Top performers**: the leading products and customers, with their revenue.
- **Recent activity**: one or two concrete observations from the latest orders.
- **Recommendations**: 2-4 specific, cautious next steps tied to the numbers
  (for example follow up with a top customer, investigate a dip, restock a
  best-seller). Do not invent numbers; if the data is thin, say so.

## Rules

- Use only the tool results. Never guess figures, customers, or products.
- Money is a fixed-scale decimal string; report it as returned.
- The tools already scope data to the signed-in company and enforce limits; do
  not try to broaden the query.
- If a tool returns no rows, say there is no data for that view/range.