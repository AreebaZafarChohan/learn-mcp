/**
 * The ten approved business questions and the fixed SQL behind each one.
 *
 * The README names `monthly_revenue` and `top_products` and describes "best
 * customers"; it does not list all ten identifiers. The list below is the one
 * approved for this implementation, so treat it as this server's reviewed set,
 * not as a quotation from the README.
 *
 * Rules this module exists to keep:
 *
 *   * Every business query is a constant here. No identifier, filter, table
 *     name or SQL fragment ever comes from a tool argument.
 *   * `$1` is always the company from the verified token, and every table read
 *     is filtered by `org_id`. Composite joins repeat `org_id` because every key
 *     in the schema is composite.
 *   * Revenue is `quantity * unit_price` from `order_items`, the price on the
 *     day of the sale. `products.price` is today's catalog price and is never
 *     used to rebuild a historical total.
 *   * Money is cast to text in Postgres, so a value arrives as "88118.00"
 *     rather than a JavaScript floating-point approximation.
 *   * Every declared output column has an alias in its SQL; a unit test checks
 *     that the two cannot drift apart.
 */

/** The approved question identifiers, in the order the tool advertises them. */
export const BUSINESS_QUESTION_IDS = [
  "monthly_revenue",
  "top_products",
  "best_customers",
  "revenue_by_category",
  "revenue_by_city",
  "monthly_order_count",
  "units_sold_by_product",
  "average_order_value",
  "repeat_customers",
  "customers_with_multiple_cities",
] as const;

export type BusinessQuestion = (typeof BUSINESS_QUESTION_IDS)[number];

/** How the comparison reads a measure: money needs two decimals, a count does not. */
export type MeasureKind = "money" | "count";

/** How `compare_designs` pairs the two result sets. */
export type ComparisonSpec = {
  /** Column used to match a flat row to a normalized row, or null for one row. */
  keyColumn: string | null;
  /** Column compared between the two designs. */
  measureColumn: string;
  measureKind: MeasureKind;
};

export type ComparisonDefinition = {
  flatSql: string;
  normalizedSql: string;
  flatColumns: readonly string[];
  normalizedColumns: readonly string[];
  spec: ComparisonSpec;
  /** Printed only when the two designs disagree, so it explains real data. */
  cause: string;
  /** Whether the flat table's combined-cell rows can explain a difference here. */
  combinedCellsRelevant: boolean;
};

export type BusinessQuestionDefinition = {
  id: BusinessQuestion;
  title: string;
  /** One sentence used in the tool description and in the answer's text. */
  summary: string;
  /** The query behind `answer_business_question`. */
  sql: string;
  answerColumns: readonly string[];
  /** Columns holding money, already cast to fixed-scale text by the SQL. */
  moneyColumns: readonly string[];
  /** True when `sql` reads `staging.flat_sales`, so a missing copy must be said. */
  needsFlatCopy: boolean;
  /** Maximum rows the query returns, or null when it cannot grow. */
  resultCap: number | null;
  comparison: ComparisonDefinition;
};

/** Rows in the company's flat copy. 0 means there is nothing to compare. */
export const FLAT_ROW_COUNT_SQL = `
SELECT count(*)::int AS value
FROM staging.flat_sales
WHERE org_id = $1
`.trim();

/** Flat rows that name several products in one cell. */
export const COMBINED_CELL_COUNT_SQL = `
SELECT count(*)::int AS value
FROM staging.flat_sales
WHERE org_id = $1
  AND position(';' in product_name) > 0
`.trim();

/**
 * One definition per approved question.
 *
 * `flatSql` mirrors `normalizedSql` as closely as the sheet allows. Where the
 * flat design cannot express the normalized meaning, the comparison's `cause`
 * says so instead of inventing a row.
 */
export const BUSINESS_QUESTIONS: Record<
  BusinessQuestion,
  BusinessQuestionDefinition
> = {
  monthly_revenue: {
    id: "monthly_revenue",
    title: "Monthly revenue",
    summary:
      "Total sales revenue per order month, using the price recorded on each " +
      "order line at the time of sale.",
    sql: `
SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
WHERE oi.org_id = $1
GROUP BY date_trunc('month', o.order_date)
ORDER BY date_trunc('month', o.order_date) DESC
LIMIT 36
`.trim(),
    answerColumns: ["month", "revenue"],
    moneyColumns: ["revenue"],
    needsFlatCopy: false,
    resultCap: 36,
    comparison: {
      flatSql: `
SELECT to_char(date_trunc('month', f.order_date), 'YYYY-MM') AS month,
       (sum(f.quantity * f.unit_price))::numeric(14, 2)::text AS revenue
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY date_trunc('month', f.order_date)
ORDER BY date_trunc('month', f.order_date) DESC
LIMIT 36
`.trim(),
      normalizedSql: `
SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
WHERE oi.org_id = $1
GROUP BY date_trunc('month', o.order_date)
ORDER BY date_trunc('month', o.order_date) DESC
LIMIT 36
`.trim(),
      flatColumns: ["month", "revenue"],
      normalizedColumns: ["month", "revenue"],
      spec: { keyColumn: "month", measureColumn: "revenue", measureKind: "money" },
      cause:
        "The flat table stores a combined line total in its unit_price column " +
        "on rows that name several products, so multiplying quantity by " +
        "unit_price overstates revenue for those rows.",
      combinedCellsRelevant: true,
    },
  },

  top_products: {
    id: "top_products",
    title: "Top products by revenue",
    summary:
      "Products ranked by historical revenue, with the units sold, at most ten " +
      "products.",
    sql: `
SELECT p.name AS product,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       COALESCE(sum(oi.quantity), 0)::int AS units
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
GROUP BY p.product_id, p.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, p.name ASC
LIMIT 10
`.trim(),
    answerColumns: ["product", "revenue", "units"],
    moneyColumns: ["revenue"],
    needsFlatCopy: false,
    resultCap: 10,
    comparison: {
      flatSql: `
SELECT f.product_name AS product,
       (sum(f.quantity * f.unit_price))::numeric(14, 2)::text AS revenue,
       COALESCE(sum(f.quantity), 0)::int AS units
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.product_name
ORDER BY sum(f.quantity * f.unit_price) DESC, f.product_name ASC
LIMIT 10
`.trim(),
      normalizedSql: `
SELECT p.name AS product,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       COALESCE(sum(oi.quantity), 0)::int AS units
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
GROUP BY p.product_id, p.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, p.name ASC
LIMIT 10
`.trim(),
      flatColumns: ["product", "revenue", "units"],
      normalizedColumns: ["product", "revenue", "units"],
      spec: {
        keyColumn: "product",
        measureColumn: "revenue",
        measureKind: "money",
      },
      cause:
        "The flat table keeps the whole product cell as one text value, so a " +
        "cell that names several products becomes one combined value whose " +
        "revenue cannot be split per product.",
      combinedCellsRelevant: true,
    },
  },

  best_customers: {
    id: "best_customers",
    title: "Best customers by revenue",
    summary:
      "Customers ranked by historical revenue, with how many distinct orders " +
      "each placed, at most ten customers.",
    sql: `
SELECT c.customer_id AS "customerId",
       c.name AS customer,
       c.email AS email,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       count(DISTINCT o.order_id)::int AS orders
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
GROUP BY c.customer_id, c.name, c.email
ORDER BY sum(oi.quantity * oi.unit_price) DESC, c.name ASC
LIMIT 10
`.trim(),
    answerColumns: ["customerId", "customer", "email", "revenue", "orders"],
    moneyColumns: ["revenue"],
    needsFlatCopy: false,
    resultCap: 10,
    comparison: {
      flatSql: `
SELECT f.customer_email AS email,
       min(f.customer_name) AS customer,
       (sum(f.quantity * f.unit_price))::numeric(14, 2)::text AS revenue,
       count(DISTINCT f.order_id)::int AS orders
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.customer_email
ORDER BY sum(f.quantity * f.unit_price) DESC, min(f.customer_name) ASC
LIMIT 10
`.trim(),
      normalizedSql: `
SELECT c.email AS email,
       c.name AS customer,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue,
       count(DISTINCT o.order_id)::int AS orders
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
GROUP BY c.email, c.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, c.name ASC
LIMIT 10
`.trim(),
      flatColumns: ["email", "customer", "revenue", "orders"],
      normalizedColumns: ["email", "customer", "revenue", "orders"],
      spec: { keyColumn: "email", measureColumn: "revenue", measureKind: "money" },
      cause:
        "The flat table repeats the customer on every line, so a customer's " +
        "revenue is read from rows that can disagree about their own details.",
      combinedCellsRelevant: true,
    },
  },

  revenue_by_category: {
    id: "revenue_by_category",
    title: "Revenue by category",
    summary:
      "Historical revenue grouped by the product's category, at most twenty " +
      "categories.",
    sql: `
SELECT cat.name AS category,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
JOIN public.categories cat
  ON cat.org_id = p.org_id
 AND cat.category_id = p.category_id
WHERE oi.org_id = $1
GROUP BY cat.category_id, cat.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, cat.name ASC
LIMIT 20
`.trim(),
    answerColumns: ["category", "revenue"],
    moneyColumns: ["revenue"],
    needsFlatCopy: false,
    resultCap: 20,
    comparison: {
      flatSql: `
SELECT f.category AS category,
       (sum(f.quantity * f.unit_price))::numeric(14, 2)::text AS revenue
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.category
ORDER BY sum(f.quantity * f.unit_price) DESC, f.category ASC
LIMIT 20
`.trim(),
      normalizedSql: `
SELECT cat.name AS category,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
JOIN public.categories cat
  ON cat.org_id = p.org_id
 AND cat.category_id = p.category_id
WHERE oi.org_id = $1
GROUP BY cat.category_id, cat.name
ORDER BY sum(oi.quantity * oi.unit_price) DESC, cat.name ASC
LIMIT 20
`.trim(),
      flatColumns: ["category", "revenue"],
      normalizedColumns: ["category", "revenue"],
      spec: {
        keyColumn: "category",
        measureColumn: "revenue",
        measureKind: "money",
      },
      cause:
        "The flat table's category cell can name several categories at once, " +
        "so those rows are counted under a combined category instead of under " +
        "each product's own category.",
      combinedCellsRelevant: true,
    },
  },

  revenue_by_city: {
    id: "revenue_by_city",
    title: "Revenue by city",
    summary:
      "Historical revenue attributed to the customer's current city in the " +
      "normalized design, at most twenty cities.",
    sql: `
SELECT c.city AS city,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
GROUP BY c.city
ORDER BY sum(oi.quantity * oi.unit_price) DESC, c.city ASC
LIMIT 20
`.trim(),
    answerColumns: ["city", "revenue"],
    moneyColumns: ["revenue"],
    needsFlatCopy: false,
    resultCap: 20,
    comparison: {
      flatSql: `
SELECT f.customer_city AS city,
       (sum(f.quantity * f.unit_price))::numeric(14, 2)::text AS revenue
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.customer_city
ORDER BY sum(f.quantity * f.unit_price) DESC, f.customer_city ASC
LIMIT 20
`.trim(),
      normalizedSql: `
SELECT c.city AS city,
       (sum(oi.quantity * oi.unit_price))::numeric(14, 2)::text AS revenue
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
JOIN public.customers c
  ON c.org_id = o.org_id
 AND c.customer_id = o.customer_id
WHERE oi.org_id = $1
GROUP BY c.city
ORDER BY sum(oi.quantity * oi.unit_price) DESC, c.city ASC
LIMIT 20
`.trim(),
      flatColumns: ["city", "revenue"],
      normalizedColumns: ["city", "revenue"],
      spec: { keyColumn: "city", measureColumn: "revenue", measureKind: "money" },
      cause:
        "The flat table repeats the customer's city on every line and some " +
        "copies were never updated, so one customer's revenue can be split " +
        "between two cities.",
      combinedCellsRelevant: true,
    },
  },

  monthly_order_count: {
    id: "monthly_order_count",
    title: "Monthly order count",
    summary:
      "How many distinct orders were placed in each order month, using at most " +
      "the most recent 36 months.",
    sql: `
SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
       count(DISTINCT o.order_id)::int AS orders
FROM public.orders o
WHERE o.org_id = $1
GROUP BY date_trunc('month', o.order_date)
ORDER BY date_trunc('month', o.order_date) DESC
LIMIT 36
`.trim(),
    answerColumns: ["month", "orders"],
    moneyColumns: [],
    needsFlatCopy: false,
    resultCap: 36,
    comparison: {
      flatSql: `
SELECT to_char(date_trunc('month', f.order_date), 'YYYY-MM') AS month,
       count(DISTINCT f.order_id)::int AS orders
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY date_trunc('month', f.order_date)
ORDER BY date_trunc('month', f.order_date) DESC
LIMIT 36
`.trim(),
      normalizedSql: `
SELECT to_char(date_trunc('month', o.order_date), 'YYYY-MM') AS month,
       count(DISTINCT o.order_id)::int AS orders
FROM public.orders o
WHERE o.org_id = $1
GROUP BY date_trunc('month', o.order_date)
ORDER BY date_trunc('month', o.order_date) DESC
LIMIT 36
`.trim(),
      flatColumns: ["month", "orders"],
      normalizedColumns: ["month", "orders"],
      spec: { keyColumn: "month", measureColumn: "orders", measureKind: "count" },
      cause:
        "Both designs should count the same distinct order numbers; a " +
        "difference here means the two copies do not describe the same orders.",
      combinedCellsRelevant: false,
    },
  },

  units_sold_by_product: {
    id: "units_sold_by_product",
    title: "Units sold by product",
    summary:
      "Total units sold per product, highest first, at most ten products.",
    sql: `
SELECT p.name AS product,
       COALESCE(sum(oi.quantity), 0)::int AS units
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
GROUP BY p.product_id, p.name
ORDER BY COALESCE(sum(oi.quantity), 0) DESC, p.name ASC
LIMIT 10
`.trim(),
    answerColumns: ["product", "units"],
    moneyColumns: [],
    needsFlatCopy: false,
    resultCap: 10,
    comparison: {
      flatSql: `
SELECT f.product_name AS product,
       COALESCE(sum(f.quantity), 0)::int AS units
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.product_name
ORDER BY COALESCE(sum(f.quantity), 0) DESC, f.product_name ASC
LIMIT 10
`.trim(),
      normalizedSql: `
SELECT p.name AS product,
       COALESCE(sum(oi.quantity), 0)::int AS units
FROM public.order_items oi
JOIN public.products p
  ON p.org_id = oi.org_id
 AND p.product_id = oi.product_id
WHERE oi.org_id = $1
GROUP BY p.product_id, p.name
ORDER BY COALESCE(sum(oi.quantity), 0) DESC, p.name ASC
LIMIT 10
`.trim(),
      flatColumns: ["product", "units"],
      normalizedColumns: ["product", "units"],
      spec: { keyColumn: "product", measureColumn: "units", measureKind: "count" },
      cause:
        "The flat table puts the whole cell's quantity on a row that names " +
        "several products, so per-product units cannot be right there.",
      combinedCellsRelevant: true,
    },
  },

  average_order_value: {
    id: "average_order_value",
    title: "Average order value",
    summary:
      "Total historical revenue divided by the number of distinct orders, with " +
      "the two figures it is built from.",
    sql: `
SELECT COALESCE(sum(oi.quantity * oi.unit_price), 0)::numeric(14, 2)::text AS revenue,
       count(DISTINCT o.order_id)::int AS orders,
       CASE
         WHEN count(DISTINCT o.order_id) = 0 THEN NULL
         ELSE (sum(oi.quantity * oi.unit_price) / count(DISTINCT o.order_id))::numeric(14, 2)::text
       END AS "averageOrderValue"
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
WHERE oi.org_id = $1
`.trim(),
    answerColumns: ["revenue", "orders", "averageOrderValue"],
    moneyColumns: ["revenue", "averageOrderValue"],
    needsFlatCopy: false,
    resultCap: null,
    comparison: {
      flatSql: `
SELECT COALESCE(sum(f.quantity * f.unit_price), 0)::numeric(14, 2)::text AS revenue,
       count(DISTINCT f.order_id)::int AS orders,
       CASE
         WHEN count(DISTINCT f.order_id) = 0 THEN NULL
         ELSE (sum(f.quantity * f.unit_price) / count(DISTINCT f.order_id))::numeric(14, 2)::text
       END AS "averageOrderValue"
FROM staging.flat_sales f
WHERE f.org_id = $1
`.trim(),
      normalizedSql: `
SELECT COALESCE(sum(oi.quantity * oi.unit_price), 0)::numeric(14, 2)::text AS revenue,
       count(DISTINCT o.order_id)::int AS orders,
       CASE
         WHEN count(DISTINCT o.order_id) = 0 THEN NULL
         ELSE (sum(oi.quantity * oi.unit_price) / count(DISTINCT o.order_id))::numeric(14, 2)::text
       END AS "averageOrderValue"
FROM public.order_items oi
JOIN public.orders o
  ON o.org_id = oi.org_id
 AND o.order_id = oi.order_id
WHERE oi.org_id = $1
`.trim(),
      flatColumns: ["revenue", "orders", "averageOrderValue"],
      normalizedColumns: ["revenue", "orders", "averageOrderValue"],
      spec: {
        keyColumn: null,
        measureColumn: "averageOrderValue",
        measureKind: "money",
      },
      cause:
        "The flat table's overstated revenue carries into its average order " +
        "value, because the order count itself is the same.",
      combinedCellsRelevant: true,
    },
  },

  repeat_customers: {
    id: "repeat_customers",
    title: "Repeat customers",
    summary:
      "Customers with more than one distinct order, with their order count, at " +
      "most twenty customers.",
    sql: `
SELECT c.customer_id AS "customerId",
       c.name AS customer,
       c.email AS email,
       count(DISTINCT o.order_id)::int AS orders
FROM public.customers c
JOIN public.orders o
  ON o.org_id = c.org_id
 AND o.customer_id = c.customer_id
WHERE c.org_id = $1
GROUP BY c.customer_id, c.name, c.email
HAVING count(DISTINCT o.order_id) > 1
ORDER BY count(DISTINCT o.order_id) DESC, c.name ASC
LIMIT 20
`.trim(),
    answerColumns: ["customerId", "customer", "email", "orders"],
    moneyColumns: [],
    needsFlatCopy: false,
    resultCap: 20,
    comparison: {
      flatSql: `
SELECT f.customer_email AS email,
       min(f.customer_name) AS customer,
       count(DISTINCT f.order_id)::int AS orders
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.customer_email
HAVING count(DISTINCT f.order_id) > 1
ORDER BY count(DISTINCT f.order_id) DESC, min(f.customer_name) ASC
LIMIT 20
`.trim(),
      normalizedSql: `
SELECT c.email AS email,
       c.name AS customer,
       count(DISTINCT o.order_id)::int AS orders
FROM public.customers c
JOIN public.orders o
  ON o.org_id = c.org_id
 AND o.customer_id = c.customer_id
WHERE c.org_id = $1
GROUP BY c.email, c.name
HAVING count(DISTINCT o.order_id) > 1
ORDER BY count(DISTINCT o.order_id) DESC, c.name ASC
LIMIT 20
`.trim(),
      flatColumns: ["email", "customer", "orders"],
      normalizedColumns: ["email", "customer", "orders"],
      spec: { keyColumn: "email", measureColumn: "orders", measureKind: "count" },
      cause:
        "Repeating a customer's details on every line does not change how many " +
        "distinct orders that customer placed.",
      combinedCellsRelevant: false,
    },
  },

  customers_with_multiple_cities: {
    id: "customers_with_multiple_cities",
    title: "Customers with more than one city in the flat data",
    summary:
      "Customers whose rows in the flat source name more than one city, next to " +
      "the single city the normalized customer row keeps.",
    sql: `
SELECT f.customer_email AS email,
       c.name AS customer,
       c.city AS "normalizedCity",
       string_agg(DISTINCT f.customer_city, ', ' ORDER BY f.customer_city) AS "flatCities",
       count(DISTINCT f.customer_city)::int AS "flatCityCount"
FROM staging.flat_sales f
LEFT JOIN public.customers c
  ON c.org_id = f.org_id
 AND c.email = f.customer_email
WHERE f.org_id = $1
GROUP BY f.customer_email, c.name, c.city
HAVING count(DISTINCT f.customer_city) > 1
ORDER BY f.customer_email ASC
LIMIT 20
`.trim(),
    answerColumns: ["email", "customer", "normalizedCity", "flatCities", "flatCityCount"],
    moneyColumns: [],
    needsFlatCopy: true,
    resultCap: 20,
    comparison: {
      flatSql: `
SELECT f.customer_email AS email,
       count(DISTINCT f.customer_city)::int AS "cityCount"
FROM staging.flat_sales f
WHERE f.org_id = $1
GROUP BY f.customer_email
HAVING count(DISTINCT f.customer_city) > 1
ORDER BY f.customer_email ASC
LIMIT 20
`.trim(),
      normalizedSql: `
SELECT c.email AS email,
       count(DISTINCT c.city)::int AS "cityCount"
FROM public.customers c
WHERE c.org_id = $1
GROUP BY c.email
HAVING count(DISTINCT c.city) > 1
ORDER BY c.email ASC
LIMIT 20
`.trim(),
      flatColumns: ["email", "cityCount"],
      normalizedColumns: ["email", "cityCount"],
      spec: { keyColumn: "email", measureColumn: "cityCount", measureKind: "count" },
      cause:
        "The flat table stores a city on every line and a customer can have " +
        "two; the normalized design keeps exactly one city on the customer's row.",
      combinedCellsRelevant: false,
    },
  },
};
