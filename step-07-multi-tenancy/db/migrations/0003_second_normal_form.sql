-- SECOND NORMAL FORM (2NF): in a table with a composite key, every other
-- column depends on the whole key, not on part of it.
--
-- In staging.flat_sales_1nf the key is (org_id, order_id, product_name). Two
-- kinds of column depend on only part of that key:
--   * order_date, customer_name, customer_email and customer_city depend on
--     (org_id, order_id) alone. They describe the order, not the line.
--   * category depends on (org_id, product_name) alone. It describes the
--     product, not the order.
-- quantity and unit_price depend on the whole key: they are facts about this
-- product on this order, so they stay on the line.
--
-- This migration therefore creates:
--   orders       one row per order, with the customer's details still on it
--   products     one row per product, with its category still on it
--   order_items  one row per line, pointing at both
--
-- The customer columns stay on orders and the category stays on products for
-- now; removing them is 3NF's job in 0004. Keeping one change per migration
-- makes each normal form's effect visible.
--
-- products.price is the current catalog price. It is the latest unit price
-- seen for that product, read from the 1NF lines, where every row already
-- holds a real per-unit price -- never from a combined cell's total. The sale
-- price stays on each order line as a copy kept on purpose.

CREATE TABLE orders (
  org_id         text NOT NULL CHECK (btrim(org_id) <> ''),
  order_id       text NOT NULL CHECK (btrim(order_id) <> ''),
  order_date     date NOT NULL,
  customer_name  text NOT NULL CHECK (btrim(customer_name) <> ''),
  customer_email text NOT NULL CHECK (btrim(customer_email) <> ''),
  customer_city  text NOT NULL CHECK (btrim(customer_city) <> ''),
  PRIMARY KEY (org_id, order_id)
);

CREATE TABLE products (
  org_id     text          NOT NULL CHECK (btrim(org_id) <> ''),
  product_id text          NOT NULL CHECK (btrim(product_id) <> ''),
  name       text          NOT NULL CHECK (btrim(name) <> ''),
  category   text          NOT NULL CHECK (btrim(category) <> ''),
  price      numeric(10,2) NOT NULL CHECK (price > 0),
  PRIMARY KEY (org_id, product_id),
  -- The sheet has no SKU, so within one company the name identifies a product.
  UNIQUE (org_id, name)
);

CREATE TABLE order_items (
  org_id     text          NOT NULL CHECK (btrim(org_id) <> ''),
  order_id   text          NOT NULL,
  product_id text          NOT NULL,
  quantity   integer       NOT NULL CHECK (quantity > 0),
  -- The price on the day of the sale, copied from the line on purpose. See
  -- 0004's COMMENT ON COLUMN for why it must not follow the catalog price.
  unit_price numeric(10,2) NOT NULL CHECK (unit_price > 0),
  PRIMARY KEY (org_id, order_id, product_id),
  CONSTRAINT order_items_order_fk
    FOREIGN KEY (org_id, order_id) REFERENCES orders (org_id, order_id),
  CONSTRAINT order_items_product_fk
    FOREIGN KEY (org_id, product_id) REFERENCES products (org_id, product_id)
);

-- One row per order. The order's date and customer details are the same on
-- every one of its lines (checked before this migration), so any line supplies
-- the same values; DISTINCT ON makes the choice deterministic.
INSERT INTO orders (
  org_id, order_id, order_date, customer_name, customer_email, customer_city
)
SELECT DISTINCT ON (org_id, order_id)
  org_id, order_id, order_date, customer_name, customer_email, customer_city
FROM staging.flat_sales_1nf
ORDER BY org_id, order_id;

-- One row per product, with its current catalog price: the latest unit price
-- observed for it. On the 1NF table every price is per unit, so the three
-- combined cells' totals can never be mistaken for a catalog price.
WITH latest AS (
  SELECT DISTINCT ON (org_id, product_name)
    org_id,
    product_name AS name,
    category,
    unit_price   AS price
  FROM staging.flat_sales_1nf
  ORDER BY org_id, product_name, order_date DESC
)
INSERT INTO products (org_id, product_id, name, category, price)
SELECT
  org_id,
  'P-' || lpad(row_number() OVER (PARTITION BY org_id ORDER BY name)::text, 3, '0'),
  name,
  category,
  price
FROM latest;

-- One row per 1NF line. Joining on the product name finds the product row;
-- UNIQUE (org_id, name) guarantees exactly one. unit_price is copied line by
-- line, so historical prices survive: Sugar in SO-2026-0037 stays 145.00 even
-- though the catalog price is now 152.00.
INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price)
SELECT
  n.org_id, n.order_id, p.product_id, n.quantity, n.unit_price
FROM staging.flat_sales_1nf n
JOIN products p
  ON p.org_id = n.org_id
 AND p.name = n.product_name;

-- Self-check: 50 orders, 12 products and 77 lines, with the same total money
-- as the corrected flat table. A mismatch rolls the migration back.
DO $$
DECLARE
  order_count   integer;
  product_count integer;
  item_count    integer;
  revenue       numeric(12,2);
BEGIN
  SELECT count(*)::int INTO order_count
  FROM orders WHERE org_id = 'demo-company';

  SELECT count(*)::int INTO product_count
  FROM products WHERE org_id = 'demo-company';

  SELECT count(*)::int, sum(quantity * unit_price)
    INTO item_count, revenue
  FROM order_items WHERE org_id = 'demo-company';

  IF order_count <> 50 THEN
    RAISE EXCEPTION '2NF self-check failed: expected 50 orders, found %', order_count;
  END IF;

  IF product_count <> 12 THEN
    RAISE EXCEPTION '2NF self-check failed: expected 12 products, found %', product_count;
  END IF;

  IF item_count <> 77 THEN
    RAISE EXCEPTION '2NF self-check failed: expected 77 order lines, found %', item_count;
  END IF;

  IF revenue <> 88118.00 THEN
    RAISE EXCEPTION '2NF self-check failed: expected revenue 88118.00, found %', revenue;
  END IF;
END $$;
