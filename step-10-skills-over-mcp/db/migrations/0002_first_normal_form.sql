-- Normalizing Stockroom's spreadsheet, one normal form at a time.
--
-- FIRST NORMAL FORM (1NF): every cell holds one value, and there are no
-- repeating groups such as "product1; product2". One row is one order line for
-- one product.
--
-- The flat sheet breaks 1NF in these columns:
--   * product_name -- "Green Tea 250g; Biscuits Family Pack" holds two values
--   * category     -- "Beverages; Snacks" holds two values, position for position
--   * quantity     -- on those rows, the total units of the whole cell (3),
--                     not the units of one product
--   * unit_price   -- on those rows, the cell's line total (1490.00), not a
--                     per-unit price
--
-- The fix is not to edit the imported sheet. staging.flat_sales stays exactly
-- as it arrived, so its anomalies can still be shown later (step 6's
-- compare_designs compares the flat table with the normalized one). Instead,
-- this migration creates a 1NF working table and fills it from the sheet.
--
-- Before: 73 rows, 3 of which hold several products in one cell.
-- After:  70 single-product rows + 7 reviewed lines = 77 rows.
--
-- THE REVIEWED DECOMPOSITION. These seven lines are a documented assumption
-- agreed during review, not a value the sheet gives us: the cell holds only
-- its total. The per-product prices below were checked against the catalog
-- prices seen elsewhere in the sheet.
--
--   SO-2026-0020  Green Tea 250g        x2 @ 620.00 = 1240.00
--                 Biscuits Family Pack  x1 @ 250.00 =  250.00  -> 1490.00
--   SO-2026-0031  Chili Powder 100g     x1 @ 210.00 =  210.00
--                 Turmeric Powder 100g  x1 @ 180.00 =  180.00
--                 Dish Soap 500ml       x1 @ 340.00 =  340.00  ->  730.00
--   SO-2026-0037  Sugar 1kg             x2 @ 145.00 =  290.00
--                 Mineral Water 6-pack  x1 @ 300.00 =  300.00  ->  590.00
--
--   The seven lines add up to 1490.00 + 730.00 + 590.00 = 2810.00.
--
-- unit_price is the price on the day of the sale. Sugar's 145.00 is the price
-- on 2026-09-23, not the later catalog price of 152.00: an order line records
-- what the customer paid. 0003 adds the current catalog price to products.

CREATE TABLE staging.flat_sales_1nf (
  org_id         text          NOT NULL CHECK (btrim(org_id) <> ''),
  order_id       text          NOT NULL CHECK (btrim(order_id) <> ''),
  order_date     date          NOT NULL,
  customer_name  text          NOT NULL CHECK (btrim(customer_name) <> ''),
  customer_email text          NOT NULL CHECK (btrim(customer_email) <> ''),
  customer_city  text          NOT NULL CHECK (btrim(customer_city) <> ''),
  product_name   text          NOT NULL CHECK (btrim(product_name) <> ''),
  category       text          NOT NULL CHECK (btrim(category) <> ''),
  quantity       integer       NOT NULL CHECK (quantity > 0),
  unit_price     numeric(10,2) NOT NULL CHECK (unit_price > 0),
  -- One row per product per order. The reviewed split has no repeats, so this
  -- key also fails loudly if a future import would produce one.
  PRIMARY KEY (org_id, order_id, product_name)
);

COMMENT ON TABLE staging.flat_sales_1nf IS
  'The client''s sheet after first normal form: one row per product on a line, with a per-unit sale price.';

-- The 70 rows that already held one product. Every column keeps its value.
INSERT INTO staging.flat_sales_1nf (
  org_id, order_id, order_date, customer_name, customer_email, customer_city,
  product_name, category, quantity, unit_price
)
SELECT
  org_id, order_id, order_date, customer_name, customer_email, customer_city,
  product_name, category, quantity, unit_price
FROM staging.flat_sales
WHERE product_name NOT LIKE '%;%';

-- The three combined cells, split into the seven reviewed lines. The order and
-- customer columns are read from the original row, so no date, name, email or
-- city is retyped and the order header stays exactly as the sheet has it.
INSERT INTO staging.flat_sales_1nf (
  org_id, order_id, order_date, customer_name, customer_email, customer_city,
  product_name, category, quantity, unit_price
)
SELECT
  f.org_id, f.order_id, f.order_date, f.customer_name, f.customer_email,
  f.customer_city, d.product_name, d.category, d.quantity, d.unit_price
FROM (VALUES
  ('demo-company', 'SO-2026-0020', 'Green Tea 250g',       'Beverages',           2, 620.00),
  ('demo-company', 'SO-2026-0020', 'Biscuits Family Pack', 'Snacks',              1, 250.00),
  ('demo-company', 'SO-2026-0031', 'Chili Powder 100g',    'Spices & Condiments', 1, 210.00),
  ('demo-company', 'SO-2026-0031', 'Turmeric Powder 100g', 'Spices & Condiments', 1, 180.00),
  ('demo-company', 'SO-2026-0031', 'Dish Soap 500ml',      'Home Care',           1, 340.00),
  ('demo-company', 'SO-2026-0037', 'Sugar 1kg',            'Grains & Pulses',     2, 145.00),
  ('demo-company', 'SO-2026-0037', 'Mineral Water 6-pack', 'Beverages',           1, 300.00)
) AS d(org_id, order_id, product_name, category, quantity, unit_price)
JOIN staging.flat_sales f
  ON f.org_id = d.org_id
 AND f.order_id = d.order_id
WHERE f.product_name LIKE '%;%';

-- Self-check: the migration is only correct if every staged row survived and
-- the money did not change. unit_price is now a unit price, so the whole 1NF
-- table's quantity * unit_price must equal the corrected flat total:
-- 85,308.00 from the 70 single-product rows + 2,810.00 from the seven lines.
-- A mismatch raises an exception, which rolls the whole migration back.
DO $$
DECLARE
  line_count integer;
  revenue    numeric(12,2);
BEGIN
  SELECT count(*)::int, sum(quantity * unit_price)
    INTO line_count, revenue
  FROM staging.flat_sales_1nf
  WHERE org_id = 'demo-company';

  IF line_count <> 77 THEN
    RAISE EXCEPTION '1NF self-check failed: expected 77 lines, found %', line_count;
  END IF;

  IF revenue <> 88118.00 THEN
    RAISE EXCEPTION '1NF self-check failed: expected revenue 88118.00, found %', revenue;
  END IF;
END $$;
