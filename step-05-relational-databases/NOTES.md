Live `/mcp` URL: https://learn-mcp-step-05.areebazafar715.workers.dev/mcp

# Step 05 — Relational Databases and Normal Forms

**Done when:** the year of sales lives in `customers`, `categories`, `products`, `orders` and `order_items` in third normal form, every row belongs to a company, and the demo data can be copied into my own company so my signed-in account sees it.

## What the flat sheet looked like

The client's export, loaded into `staging.flat_sales` by `0001`, is a spreadsheet, not a design:

- **73 rows** and **50 orders**.
- One row is meant to be one order line, but the customer's name, email and city repeat on every line, and so does the product's name, category and price.
- **Three rows** put several products in one cell, separated by `"; "`.

Measured problems in the sheet:

| Problem | Example | Consequence |
| --- | --- | --- |
| Customer details repeat | Ayesha Khan's 11 rows | One customer has two cities: Karachi (9 rows) and Lahore (2 rows) |
| Product details repeat | `Sugar 1kg` repeats on many rows | A price update can be missed on some rows |
| Several values in one cell | `Green Tea 250g; Biscuits Family Pack` | One cell cannot be read or joined as one product |
| A one-row customer/product | Nadia Hussain, Hand Wash 250ml | Deleting that row deletes the only record of it |

The flat table is **never changed** by these migrations. It stays as the "as received" copy, so step 6's `compare_designs` can still show its anomalies next to the normalized tables.

## 1NF — first normal form

**The rule.** Every cell holds one value, and there are no repeating groups such as `"product1; product2"`.

**The columns that break it.** In `staging.flat_sales`:

| Column | Why it breaks 1NF |
| --- | --- |
| `product_name` | Three cells hold two or three product names separated by `"; "` |
| `category` | The matching categories are also a `"; "` list, position for position |
| `quantity` | On those rows it is the total units of the whole cell (3), not the units of one product |
| `unit_price` | On those rows it is the cell's total price (1490.00), not a per-unit price |

**What migration `0002_first_normal_form.sql` does.**

1. Creates `staging.flat_sales_1nf`, one row per product on a line, with a per-unit `unit_price`.
2. Copies the **70 rows** that already held one product.
3. Splits the three combined cells into the **seven reviewed lines** below, joining back to the original row for `order_date`, `customer_name`, `customer_email` and `customer_city`, so no order detail is retyped.
4. Adds `NOT NULL`, `CHECK (quantity > 0)`, `CHECK (unit_price > 0)` and `PRIMARY KEY (org_id, order_id, product_name)`.
5. Runs a transactional self-check: the table must hold **77 rows** and **88,118.00** of `quantity × unit_price`, or the migration raises an exception and rolls back.

73 rows − 3 combined cells + 7 lines = **77 rows**.

### The reviewed decomposition

The cell only holds its total, so the per-product prices below are a **documented assumption agreed during review**, not a value the sheet gives directly. They match the catalog prices seen elsewhere in the sheet.

| Order | Product | Quantity | Unit price | Line total |
| --- | --- | ---: | ---: | ---: |
| SO-2026-0020 | Green Tea 250g | 2 | 620.00 | 1,240.00 |
| SO-2026-0020 | Biscuits Family Pack | 1 | 250.00 | 250.00 |
| | | | | **1,490.00** |
| SO-2026-0031 | Chili Powder 100g | 1 | 210.00 | 210.00 |
| SO-2026-0031 | Turmeric Powder 100g | 1 | 180.00 | 180.00 |
| SO-2026-0031 | Dish Soap 500ml | 1 | 340.00 | 340.00 |
| | | | | **730.00** |
| SO-2026-0037 | Sugar 1kg | 2 | 145.00 | 290.00 |
| SO-2026-0037 | Mineral Water 6-pack | 1 | 300.00 | 300.00 |
| | | | | **590.00** |

**Arithmetic:** 1,490.00 + 730.00 + 590.00 = **2,810.00**.

The flat sheet's 70 single-product rows total **85,308.00**, and 85,308.00 + 2,810.00 = **88,118.00**. Multiplying the three combined rows' `quantity` by their `unit_price` would wrongly give 8,430.00 instead of 2,810.00, because that column held a line total on those rows.

## 2NF — second normal form

**The rule.** In a table with a composite key, every other column depends on the **whole** key, not on part of it.

**The key.** In `staging.flat_sales_1nf` the key is `(org_id, order_id, product_name)`; the reviewed split has no repeated product on an order, so this is unique.

**The partial dependencies.**

| Column(s) | Depends on | Belongs in |
| --- | --- | --- |
| `order_date`, `customer_name`, `customer_email`, `customer_city` | `(org_id, order_id)` only — the order, not the line | `orders` |
| `category` | `(org_id, product_name)` only — the product, not the order | `products` |
| `quantity`, `unit_price` | The whole key — this product on this order | `order_items` |

**What migration `0003_second_normal_form.sql` does.**

1. Creates `orders` with `PRIMARY KEY (org_id, order_id)` and one row per order.
2. Creates `products` with `PRIMARY KEY (org_id, product_id)` and `UNIQUE (org_id, name)`. Its `price` is the **latest observed unit price** for that product, read from the 1NF lines, so a combined cell's line total is never mistaken for a catalog price.
3. Creates `order_items` with `PRIMARY KEY (org_id, order_id, product_id)` and two composite foreign keys, both including `org_id`.
4. Copies all **77** 1NF lines into `order_items`, preserving each line's sale-time `unit_price`.
5. Self-checks **50 orders**, **12 products**, **77 lines** and revenue **88,118.00**.

The customer columns stay on `orders` and the category stays on `products` here; that repetition is 3NF's target.

## 3NF — third normal form

**The rule.** No non-key column depends on another non-key column. Each fact is stored once, in the table it describes.

**The transitive dependency.** In `orders`, the customer's name, email and city depend on `customer_email`, which is not a key of the table (`order_id → customer_email → name / city`). A rename or a move would have to be repeated on every order the customer placed.

**The repeated category name.** In `products`, every row carries its category's name. That is the same redundancy in a simpler form: the name is a fact about the category, so renaming a category would mean updating every product in it. The final five-table design stores it once in `categories`.

| Table | Repeated fact | Fix |
| --- | --- | --- |
| `orders` | The customer's name, email and city depend on the customer, not the order | Move them to `customers`; keep `customer_id` on the order |
| `products` | The category's name repeats on every product in it | Move the name to `categories`; keep `category_id` on the product |

This is the same anomaly as the sheet's two cities: repeated facts drift when one copy is updated and another is missed.

**What migration `0004_third_normal_form.sql` does.**

1. Creates `customers` (`PRIMARY KEY (org_id, customer_id)`, `UNIQUE (org_id, email)`) and fills **14** rows.
2. Creates `categories` (`PRIMARY KEY (org_id, category_id)`, `UNIQUE (org_id, name)`) and fills **8** rows.
3. Adds `orders.customer_id`, backfills it from `customers` by email, sets it `NOT NULL`, adds the composite foreign key, and only then drops `customer_name`, `customer_email` and `customer_city`.
4. Adds `products.category_id`, backfills it from `categories` by name, sets it `NOT NULL`, adds the composite foreign key, and only then drops `category`.
5. Self-checks **14 customers**, **8 categories**, **12 products**, **50 orders**, **77 lines**, revenue **88,118.00**, and Ayesha Khan's city.
6. Adds `COMMENT ON COLUMN order_items.unit_price`.

**Ayesha Khan's city.** She has Karachi on 9 rows and Lahore on 2. Her latest order is on **2026-11-28** in Lahore, so `customers.city` is **Lahore**; the older Karachi rows are the stale ones the sheet's own comment warns about. The flat table keeps both cities because it is never changed.

## The copy we keep on purpose

`order_items.unit_price` is a deliberate break from 3NF. It is **not** a copy of `products.price`: it is a different fact — the price per unit on the day of the sale. If it followed the catalog price, last year's invoices would change when a price rises.

- `Sugar 1kg` sold on 2026-09-23 in `SO-2026-0037` keeps **145.00**.
- `products.price` for Sugar is **152.00**, the latest catalog price.
- `Basmati Rice 5kg` lines from before the price rise keep **1450.00**, while the latest catalog price is **1590.00**.

The database records the reason on the column itself:

```sql
COMMENT ON COLUMN order_items.unit_price IS
  'The price per unit on the day of the sale. A copy kept on purpose: it must not change when the catalog price changes.';
```

## The five tables

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "sold as"
    CATEGORIES ||--o{ PRODUCTS : groups

    CUSTOMERS {
        text org_id PK
        text customer_id PK
        text name
        text email UK
        text city
    }
    CATEGORIES {
        text org_id PK
        text category_id PK
        text name UK
    }
    PRODUCTS {
        text org_id PK
        text product_id PK
        text name UK
        text category_id FK
        numeric price
    }
    ORDERS {
        text org_id PK
        text order_id PK
        date order_date
        text customer_id FK
    }
    ORDER_ITEMS {
        text org_id PK
        text order_id PK,FK
        text product_id PK,FK
        integer quantity
        numeric unit_price
    }
```

**About the keys.** The diagram cannot show every column of a composite foreign key. In the database **every** primary key starts with `org_id`, and **every** foreign key is composite and includes `org_id`:

- `orders (org_id, customer_id)` → `customers (org_id, customer_id)`
- `products (org_id, category_id)` → `categories (org_id, category_id)`
- `order_items (org_id, order_id)` → `orders (org_id, order_id)`
- `order_items (org_id, product_id)` → `products (org_id, product_id)`

So a row in one company can never point at a row in another company: the pair of ids simply does not exist in that company.

## Demo company and the seed

The migrations load the sample data under `org_id = 'demo-company'`. That is not a real sign-in organization, so a signed-in user can never be a member of it. To see the data in my own company, the seed script copies it:

```bash
# 1. Find my organization id (the deployed sign-in database)
npx wrangler d1 execute learn-mcp-step-05-auth --remote \
  --command "SELECT id, name FROM organization"

# 2. Copy the demo company's data into it
npm run db:seed -- <organization-id>
```

What the seed does:

- Copies `staging.flat_sales` (73 rows), `staging.flat_sales_1nf` (77 rows) **and** the five normalized tables (8 categories, 14 customers, 12 products, 50 orders, 77 order items), keeping every id so all relationships survive.
- Runs in **one transaction**: on any failure it rolls back.
- Refuses an empty id and refuses `demo-company` as the target.
- If the target company is empty, it seeds.
- If a complete copy is already there, it reports that and changes nothing.
- If the target has partial or different data, it aborts before writing anything; it never overwrites and never silently skips rows.
- Never prints the connection string or any credential, and is not reachable from the Worker.

## Verification queries and expected results

```sql
-- 1. Counts after all migrations (all for org_id = 'demo-company')
SELECT
  (SELECT count(*) FROM staging.flat_sales
   WHERE org_id = 'demo-company')                                  AS staged_rows,   -- 73
  (SELECT count(*) FROM staging.flat_sales_1nf
   WHERE org_id = 'demo-company')                                  AS one_nf_rows,   -- 77
  (SELECT count(*) FROM customers  WHERE org_id = 'demo-company')  AS customers,     -- 14
  (SELECT count(*) FROM categories WHERE org_id = 'demo-company')  AS categories,    -- 8
  (SELECT count(*) FROM products   WHERE org_id = 'demo-company')  AS products,      -- 12
  (SELECT count(*) FROM orders     WHERE org_id = 'demo-company')  AS orders,        -- 50
  (SELECT count(*) FROM order_items WHERE org_id = 'demo-company') AS order_items;   -- 77

-- 2. Revenue: the normalized lines and the corrected flat table must agree
SELECT sum(quantity * unit_price) AS normalized_revenue
FROM order_items WHERE org_id = 'demo-company';                    -- 88118.00

SELECT sum(CASE WHEN product_name LIKE '%;%' THEN unit_price
                ELSE quantity * unit_price END) AS corrected_flat_revenue
FROM staging.flat_sales WHERE org_id = 'demo-company';             -- 88118.00

-- 3. The seven decomposed lines, and their three subtotals
SELECT oi.order_id, p.name, oi.quantity, oi.unit_price,
       oi.quantity * oi.unit_price AS line_total
FROM order_items oi
JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
WHERE oi.org_id = 'demo-company'
  AND oi.order_id IN ('SO-2026-0020', 'SO-2026-0031', 'SO-2026-0037')
ORDER BY oi.order_id, p.name;
-- SO-2026-0020 subtotal 1490.00, SO-2026-0031 subtotal 730.00, SO-2026-0037 subtotal 590.00

-- 4. Historical price preserved, catalog price later
-- Sugar in SO-2026-0037 was sold at 145.00; today's catalog price is 152.00.
SELECT oi.order_id, p.name, oi.unit_price AS sold_at, p.price AS catalog_price
FROM order_items oi
JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
WHERE oi.org_id = 'demo-company'
  AND p.name = 'Sugar 1kg'
  AND oi.order_id = 'SO-2026-0037';                    -- 145.00 vs 152.00

-- Lines sold before the Basmati price rise keep 1450.00; the catalog price is 1590.00.
SELECT oi.order_id, p.name, oi.unit_price AS sold_at, p.price AS catalog_price
FROM order_items oi
JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
WHERE oi.org_id = 'demo-company'
  AND p.name = 'Basmati Rice 5kg'
  AND oi.unit_price < p.price
ORDER BY oi.order_id;                                  -- rows at 1450.00 vs 1590.00

-- 5. Ayesha's city resolved, while the flat copy keeps both cities
SELECT name, city FROM customers
WHERE org_id = 'demo-company' AND email = 'ayesha.khan@example.com';      -- Lahore

SELECT DISTINCT customer_city FROM staging.flat_sales
WHERE org_id = 'demo-company' AND customer_email = 'ayesha.khan@example.com'
ORDER BY 1;                                                                -- Karachi, Lahore

-- 6. The flat table was not altered
SELECT count(*) FROM staging.flat_sales WHERE org_id = 'demo-company';    -- 73
```

After seeding my own organization, the same counts should appear for its `org_id` (73 flat rows, 77 one-NF rows and 8/14/12/50/77 normalized rows), and `demo-company` should be unchanged.

## The three read-only tools (Prompt 6)

The server now advertises four tools: `list_company_members` from step 4, and three new read-only tools on top of Neon.

| Tool | What it does | Input |
| --- | --- | --- |
| `describe_schema` | Describes the client's two `staging` tables and the five normalized tables: columns, types, nullability, primary keys, unique constraints and foreign keys (with the referenced table and columns, in order). | none |
| `answer_business_question` | Answers one of ten fixed sales questions for the signed-in company. | `question` (enum) |
| `compare_designs` | Runs the same question against `staging.flat_sales` and the normalized tables, and reports where the two answers differ and which data anomaly explains it. | `question` (enum) |

**Type precision.** `describe_schema` reports PostgreSQL's `information_schema.data_type`, which is deliberately coarse: `numeric(14,2)` appears as `numeric`, and `varchar(n)` as `character varying`. Column precision and length are not included.

All three are annotated `readOnlyHint: true` and `destructiveHint: false`, and each description says when to use it. None of them has a company, user, table, column, filter, sort or SQL field. The only choice a caller makes is one of the ten question IDs.

### The ten question IDs

The README names `monthly_revenue` and `top_products` and describes "best customers"; it does not list all ten identifiers. The list I implemented and verified is:

| ID | Meaning |
| --- | --- |
| `monthly_revenue` | Total revenue per order month. |
| `top_products` | Products ranked by revenue, with units sold (top 10). |
| `best_customers` | Customers ranked by revenue, with their distinct order count (top 10). |
| `revenue_by_category` | Revenue grouped by the product's normalized category (top 20). |
| `revenue_by_city` | Revenue attributed to the customer's current normalized city (top 20). |
| `monthly_order_count` | Distinct orders per month (most recent 36 months). |
| `units_sold_by_product` | Units sold per product (top 10). |
| `average_order_value` | Total revenue ÷ distinct orders, with both figures. |
| `repeat_customers` | Customers with more than one distinct order (top 20). |
| `customers_with_multiple_cities` | Customers whose rows in the flat source name more than one city, next to the single city `customers` keeps. |

### Fixed SQL and tenant scoping

Every query is a constant in `src/sales-questions.ts` (the questions and their flat/normalized comparison SQL) and `src/schema-catalog.ts` (the catalog queries). No identifier, filter or SQL text is built from tool input.

- The company is `$1`, taken from the verified tenant in `createServer`'s closure — the same value `list_company_members` uses, which comes from the token and is re-checked against D1 on every request.
- Every table read is filtered by `org_id = $1`, and every join repeats `org_id` because every key in this schema is composite.
- Revenue is always `order_items.quantity * order_items.unit_price`, the price recorded on the day of sale. `products.price` (today's catalog price) is never used to rebuild a past total.
- Money is cast to `numeric(14,2)::text` in SQL, so values reach the model as fixed-scale strings such as `"88118.00"`, and differences are computed on integer minor units, never on JavaScript floats.
- There is no fallback company: an empty company gets an empty answer, and a company with no flat copy gets an explicit "no flat data" note instead of `demo-company` rows.

### Read-only transactions

`withBusinessDatabase` opens one client per tool call with the existing factory in `src/db.ts`, connects once, and runs every query inside `BEGIN` → `SET TRANSACTION READ ONLY` → query → `ROLLBACK`. The client is closed in `finally`. Nothing is ever committed, and if a future edit ever put a write behind a tool, Postgres would refuse it with SQLSTATE 25006.

Failures are mapped by error code only (`src/sales-db.ts`). A tool response never contains SQL text, parameter values, the connection string, the host, a username or a stack trace; the log line carries just the error's class name and code.

### How `compare_designs` compares the two designs

For each question there are three SQL constants: the normal answer, the flat equivalent, and the normalized side used for the comparison. Both sides run in the same read-only transaction, so they read one snapshot. The tool:

1. Counts the company's rows in `staging.flat_sales` first. If there are none, it returns `compared: false` and says so, rather than showing one side.
2. Runs both sides, then matches rows by the question's own key (month, product, customer email, city, category) or compares the single whole-company row for `average_order_value`.
3. Reports only the rows that disagree, as `flatValue`, `normalizedValue` and `difference` (flat minus normalized), capped at 20 and sorted by size.
4. Adds the anomaly that explains the difference, and only when a difference was actually found: the combined-cell rows for money and product questions, and one sentence per affected customer for `customers_with_multiple_cities`.

`monthly_order_count` and `repeat_customers` act as controls: the flat and normalized designs should agree, and the tool reports that agreement instead of inventing a difference. Expected on the demo data: a **5,620.00** revenue gap from the three combined cells (8,430.00 read as `quantity × unit_price` versus the 2,810.00 of real line totals), and Ayesha Khan with **Karachi, Lahore** in the flat copy against **Lahore** in `customers`.

### Tests

Recorded runs in `step-05-relational-databases` (historical results; the full suite is not currently recorded as green):

- Earlier full run: **13 files, 301 tests passed, 10 todo, 0 failed**. The new `test/sales-tools.test.ts` contributes 29 passing tests and 3 todos.
- Latest reported full run: **300 passed, 1 failed (an SSO test timeout), 10 todo**. The failure was a 5-second timeout in `test/sso.test.ts`, not an assertion failure.
- Isolated `test/sso.test.ts` run after that timeout: **16/16 passed**, exit code 0.
- `npm run test:integration`: **10 tests skipped** — no test-owned database was configured.
- `npm run typecheck`: **passed** (exit code 0).

What the tests prove without a database (`test/sales-tools.test.ts`):

- The tool set is exactly the four tools, with titles, descriptions, output schemas and the two read-only annotations.
- Both question tools accept all ten IDs and reject unknown values, extra fields and every identity field; `describe_schema` accepts no input at all.
- Every fixed statement carries exactly one parameter, `org_id = $1`, repeats `org_id` in every join, contains no write keyword, no second statement and no `${` interpolation.
- The transaction order is `BEGIN` → `SET TRANSACTION READ ONLY` → query → `ROLLBACK`, and a failed read still rolls back and still closes the client.
- Known SQLSTATE/socket codes map to safe messages that name no statement, table, user or host.
- Money stays a fixed-scale string end to end.
- The comparison reports money gaps, one-sided rows, whole-company aggregates and agreement; a company with no flat copy is refused, not half-answered.
- `describe_schema` groups columns and composite keys per table and returns no rows.

What is still **pending**, because it needs a real database: `test-integration/sales-sql.test.ts` applies migrations `0001`–`0004` inside one transaction against a test-owned PostgreSQL database, checks the planted counts and the 88,118.00 / 5,620.00 figures, proves the read-only marker refuses a write, and proves a second company's rows are invisible. It refuses a database whose name does not contain "test" or "scratch", never prints the connection string, and rolls everything back. It has never been run: no test-owned database has been configured for it yet. The Step 05 D1 auth database (`learn-mcp-step-05-auth`) now exists with its three migrations applied remotely, so the earlier note that it had not been created is out of date.

## Deploying and testing (Prompt 7)

- **Deployed Worker:** `learn-mcp-step-05`
- **Live MCP URL:** `https://learn-mcp-step-05.areebazafar715.workers.dev/mcp`
- **Claude:** the connector is connected to the deployed `/mcp`. The required tests were run: the schema explanation, three business questions (`monthly_revenue`, `top_products`, `best_customers`) and the two-cities explanation. Evidence: `claude-01` to `claude-06` in `assets/evidence-img/`; `claude.png` (schema) and `claude-2.png` (monthly revenue) are at the step root.
- **ChatGPT:** connected as a custom MCP server. The same required tests are evidenced: the schema explanation, the three business questions and the two-cities explanation. Evidence: `chatgpt-01` to `chatgpt-06` in `assets/evidence-img/`; `chatgpt.png` (schema) and `chatgpt-2.png` (monthly revenue) are at the step root.
- The OAuth sign-in and consent screens are `SignUp-SignIn-Form.png` and `Consent-Screen.png`.

## Practice answers

Practice: 1 C, 2 A, 3 D, 4 B, 5 A, 6 C, 7 B, 8 D, 9 A, 10 C, 11 D, 12 C, 13 B, 14 B, 15 A

<!-- These answers were completed with AI assistance. The README asks learners to answer the fifteen questions unaided first, so treat this as a worked review, not a self-assessment score. -->

- 1 C: customer facts live once in `customers` and orders point to them; (A), (B) and (D) keep the duplicates.
- 2 A: `product_name` depends on only part of the composite key (`product_id`), which breaks 2NF.
- 3 D: a running thread keeps the instructions it started with; changes reach new threads.
- 4 B: named questions with fixed, parameterized queries keep the model from writing SQL.
- 5 A: the input is concatenated into SQL; pass it as a query parameter instead.
- 6 C: a new numbered migration, applied once in order, keeps every database consistent.
- 7 B: production value in a Wrangler secret, local value in git-ignored `.dev.vars`.
- 8 D: a read-only reviewer subagent returns a short verdict and keeps the main context clear.
- 9 A: return a shaped, minimal design (columns, keys, links) with no sample rows.
- 10 C: read the SQL and check its result independently on a small, known sample.
- 11 D: many-to-many needs a junction table keyed by both foreign keys.
- 12 C: a comma-separated list is a repeating group; 1NF wants one row per phone number.
- 13 B: the price at sale time is a fact about the order line, kept on purpose despite 3NF.
- 14 B: `CHECK (quantity > 0)` plus `NOT NULL` protects the data from every writer.
- 15 A: the foreign key refuses the delete while orders still reference the customer.

## Reflection

- **What I learned:** I learned how to use Neon and PostgreSQL to design relational databases, normalize data into 1NF, 2NF and 3NF, and organize business data with tenant-aware keys and relationships.
- **What was hard and how I got past it:** Understanding how to split combined product rows, preserve historical sale prices, and enforce tenant isolation was challenging. I worked through these problems step by step by examining the data, reviewing the schema, and verifying the migrations and seed results.
- **What I will learn next on my own:** I will continue learning advanced PostgreSQL queries, database performance optimization, indexing, and row-level security so I can build more secure and efficient multi-tenant applications.

## Cloudflare CLI migration (2026-12-12)

- The project now uses the Cloudflare CLI (`cf` 1.1.0) with Vite and `cloudflare.config.ts`; `wrangler.jsonc` and the `wrangler` dependency were removed.
- Commands: `npm run dev` (`cf dev`), `npm test`, `npm run typecheck` (`cf workers types && tsc && tsc -p test`) and `npm run deploy` (`cf deploy`).
- Preserved: Worker `learn-mcp-step-05`, compatibility date `2026-12-10`, D1 `AUTH_DB` (`learn-mcp-step-05-auth`), both URL vars, the `BETTER_AUTH_SECRET` and `DATABASE_URL` secret bindings, and the `0 14 * * *` cron. No Hyperdrive binding was added.
- Verified: 301 tests passed (10 todo), typecheck passed, `cf build` passed, and both deployment dry-runs passed. Integration tests were not run: they need `TEST_DATABASE_URL` and a disposable test-owned database.
- The earlier Wrangler command and the practice answer about Wrangler secrets are historical material, not the current workflow.
