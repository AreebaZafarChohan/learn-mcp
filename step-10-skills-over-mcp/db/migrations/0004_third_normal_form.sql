-- THIRD NORMAL FORM (3NF): no non-key column depends on another non-key
-- column. Each fact is stored once, in the table it describes.
--
-- Two repeated facts remain after 0003:
--   * In orders, customer_name, customer_email and customer_city depend on the
--     customer, not on the order (order_id -> customer_email -> name/city).
--     That is a transitive dependency: a non-key column depends on another
--     non-key column, so a rename or a move can be missed on some rows --
--     exactly the sheet's anomaly, where Ayesha Khan has two cities.
--   * In products, category is the category's own name, repeated on every
--     product in it. The name is a fact about the category, so a rename would
--     mean updating many product rows: the same redundancy in a simpler form.
--
-- This migration creates customers and categories, points orders and products
-- at them, and only then drops the repeated text. Customers are identified by
-- email, the only stable customer identifier in the sheet; products and
-- categories by name, because the sheet has no SKU.
--
-- A customer with more than one city in the sheet gets the city from their
-- latest order: Ayesha Khan's last order is on 2026-11-28 in Lahore, so her
-- older Karachi rows are the stale ones the sheet's comment warns about. The
-- flat table keeps both cities, because it is never changed.

CREATE TABLE customers (
  org_id      text NOT NULL CHECK (btrim(org_id) <> ''),
  customer_id text NOT NULL CHECK (btrim(customer_id) <> ''),
  name        text NOT NULL CHECK (btrim(name) <> ''),
  email       text NOT NULL CHECK (position('@' IN email) > 1),
  city        text NOT NULL CHECK (btrim(city) <> ''),
  PRIMARY KEY (org_id, customer_id),
  -- The email identifies a customer within one company.
  UNIQUE (org_id, email)
);

CREATE TABLE categories (
  org_id      text NOT NULL CHECK (btrim(org_id) <> ''),
  category_id text NOT NULL CHECK (btrim(category_id) <> ''),
  name        text NOT NULL CHECK (btrim(name) <> ''),
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

-- One row per customer, in email order, with the city from their latest order.
WITH latest AS (
  SELECT DISTINCT ON (org_id, customer_email)
    org_id,
    customer_email AS email,
    customer_name  AS name,
    customer_city  AS city
  FROM orders
  ORDER BY org_id, customer_email, order_date DESC
)
INSERT INTO customers (org_id, customer_id, name, email, city)
SELECT
  org_id,
  'C-' || lpad(row_number() OVER (PARTITION BY org_id ORDER BY email)::text, 3, '0'),
  name,
  email,
  city
FROM latest;

-- One row per category name.
WITH distinct_categories AS (
  SELECT DISTINCT org_id, category AS name
  FROM products
)
INSERT INTO categories (org_id, category_id, name)
SELECT
  org_id,
  'CAT-' || lpad(row_number() OVER (PARTITION BY org_id ORDER BY name)::text, 3, '0'),
  name
FROM distinct_categories;

-- Point each order at its customer, then remove the repeated customer text.
-- Adding and backfilling first keeps every row valid while the change happens.
ALTER TABLE orders ADD COLUMN customer_id text;

UPDATE orders o
SET customer_id = c.customer_id
FROM customers c
WHERE c.org_id = o.org_id
  AND c.email = o.customer_email;

ALTER TABLE orders ALTER COLUMN customer_id SET NOT NULL;

ALTER TABLE orders
  ADD CONSTRAINT orders_customer_fk
  FOREIGN KEY (org_id, customer_id) REFERENCES customers (org_id, customer_id);

ALTER TABLE orders
  DROP COLUMN customer_name,
  DROP COLUMN customer_email,
  DROP COLUMN customer_city;

-- Point each product at its category, then remove the repeated category text.
ALTER TABLE products ADD COLUMN category_id text;

UPDATE products p
SET category_id = c.category_id
FROM categories c
WHERE c.org_id = p.org_id
  AND c.name = p.category;

ALTER TABLE products ALTER COLUMN category_id SET NOT NULL;

ALTER TABLE products
  ADD CONSTRAINT products_category_fk
  FOREIGN KEY (org_id, category_id) REFERENCES categories (org_id, category_id);

ALTER TABLE products DROP COLUMN category;

-- The one deliberate break from 3NF, recorded in the database itself. This is
-- not a copy of products.price: it is a different fact, the price on the day
-- of the sale, and it must never change when the catalog price changes.
COMMENT ON COLUMN order_items.unit_price IS
  'The price per unit on the day of the sale. A copy kept on purpose: it must not change when the catalog price changes.';

-- Self-check: the final shape and the money. A mismatch rolls the migration
-- back, leaving the valid 2NF schema from 0003.
DO $$
DECLARE
  customer_count integer;
  category_count integer;
  product_count  integer;
  order_count    integer;
  item_count     integer;
  revenue        numeric(12,2);
  ayesha_city    text;
BEGIN
  SELECT count(*)::int INTO customer_count
  FROM customers WHERE org_id = 'demo-company';

  SELECT count(*)::int INTO category_count
  FROM categories WHERE org_id = 'demo-company';

  SELECT count(*)::int INTO product_count
  FROM products WHERE org_id = 'demo-company';

  SELECT count(*)::int INTO order_count
  FROM orders WHERE org_id = 'demo-company';

  SELECT count(*)::int, sum(quantity * unit_price)
    INTO item_count, revenue
  FROM order_items WHERE org_id = 'demo-company';

  SELECT city INTO ayesha_city
  FROM customers
  WHERE org_id = 'demo-company'
    AND email = 'ayesha.khan@example.com';

  IF customer_count <> 14 THEN
    RAISE EXCEPTION '3NF self-check failed: expected 14 customers, found %', customer_count;
  END IF;

  IF category_count <> 8 THEN
    RAISE EXCEPTION '3NF self-check failed: expected 8 categories, found %', category_count;
  END IF;

  IF product_count <> 12 THEN
    RAISE EXCEPTION '3NF self-check failed: expected 12 products, found %', product_count;
  END IF;

  IF order_count <> 50 THEN
    RAISE EXCEPTION '3NF self-check failed: expected 50 orders, found %', order_count;
  END IF;

  IF item_count <> 77 THEN
    RAISE EXCEPTION '3NF self-check failed: expected 77 order lines, found %', item_count;
  END IF;

  IF revenue <> 88118.00 THEN
    RAISE EXCEPTION '3NF self-check failed: expected revenue 88118.00, found %', revenue;
  END IF;

  IF ayesha_city IS DISTINCT FROM 'Lahore' THEN
    RAISE EXCEPTION '3NF self-check failed: expected Ayesha Khan in Lahore, found %', ayesha_city;
  END IF;
END $$;
