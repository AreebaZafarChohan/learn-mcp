-- Loads a year of Stockroom's sales exactly as they arrived from the client:
-- a flat export of a spreadsheet, not a design.
--
-- One row is meant to be one order line, but the sheet repeats the customer's
-- details and the product's details on every row, and a few rows hold several
-- products in one cell. That is deliberate. The next migrations take this
-- table through first, second and third normal form, and the anomalies below
-- exist only while those copies do.
--
-- The data is invented for teaching, but it is internally consistent: prices
-- change on known dates, one customer moves city, and a few updates were
-- missed the way they are in a real spreadsheet. Every date is inside 2026,
-- and an order never changes its customer, date or city between its lines.
--
-- What is planted here, so the walkthrough in NOTES.md can point at it:
--   * Ayesha Khan moved from Karachi to Lahore in September; her two October
--     rows were never updated, so one customer has two cities.
--   * Basmati Rice 5kg rose from 1450 to 1590 on 2026-07-01; one July row
--     still says 1450. Sugar 1kg rose from 145 to 152 on 2026-10-01; one
--     October row still says 145.
--   * Nadia Hussain (order SO-2026-0012) and Hand Wash 250ml (order
--     SO-2026-0044) each appear in exactly one row, so deleting that row
--     deletes the only record of them.
--   * Orders SO-2026-0020, SO-2026-0031 and SO-2026-0037 hold several
--     products in one cell, which is the first-normal-form problem.

-- The landing area for imported sheets. It is separate from the normalized
-- tables on purpose: a bad import can only make a mess here, never in the
-- tables the tools read.
CREATE SCHEMA IF NOT EXISTS staging;

-- A deliberately loose copy of the sheet: no primary key, no key to a
-- customer or product table, and no constraint that keeps a customer's city
-- or a product's price the same across rows. Constraints would remove the
-- very problems this step is about, so they arrive with normalization.
CREATE TABLE staging.flat_sales (
  org_id         text          NOT NULL, -- the company (tenant) this row belongs to
  order_id       text          NOT NULL, -- the order number from the sheet, repeated on each of its lines
  order_date     date          NOT NULL,
  customer_name  text          NOT NULL, -- repeated on every line of every order
  customer_email text          NOT NULL, -- repeated, and nothing stops it changing per row
  customer_city  text          NOT NULL, -- repeated, which is how one customer gets two cities
  product_name   text          NOT NULL, -- one product, or several separated by "; " on the messy rows
  category       text          NOT NULL, -- matches product_name position for position
  quantity       integer       NOT NULL, -- units on the line; the total when one cell holds several products
  unit_price     numeric(10,2) NOT NULL  -- per unit, or the whole line's price on a several-product row
);

COMMENT ON TABLE staging.flat_sales IS
  'Landing area for the client''s spreadsheet export. Not a design to copy: facts repeat on every row, and a few cells hold several products.';

-- A year of order lines, oldest first. The company is a fixed demo tenant so
-- the rows exist before anyone signs in; step 5's seed script copies them
-- into the learner's own company the same way later steps will.
INSERT INTO staging.flat_sales (
  org_id,
  order_id,
  order_date,
  customer_name,
  customer_email,
  customer_city,
  product_name,
  category,
  quantity,
  unit_price
) VALUES
  -- January
  ('demo-company', 'SO-2026-0001', '2026-01-06', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       2, 1450.00),
  ('demo-company', 'SO-2026-0001', '2026-01-06', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       5,  145.00),
  ('demo-company', 'SO-2026-0002', '2026-01-09', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Cooking Oil 1L',       'Cooking Essentials',    3,  890.00),
  ('demo-company', 'SO-2026-0002', '2026-01-09', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Green Tea 250g',       'Beverages',             1,  620.00),
  ('demo-company', 'SO-2026-0003', '2026-01-15', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Laundry Detergent 1kg','Home Care',             2,  780.00),
  ('demo-company', 'SO-2026-0004', '2026-01-22', 'Bilal Qureshi',  'bilal.qureshi@example.com',  'Faisalabad','Chili Powder 100g',    'Spices & Condiments',   4,  210.00),
  ('demo-company', 'SO-2026-0004', '2026-01-22', 'Bilal Qureshi',  'bilal.qureshi@example.com',  'Faisalabad','Turmeric Powder 100g', 'Spices & Condiments',   4,  180.00),

  -- February
  ('demo-company', 'SO-2026-0005', '2026-02-03', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Green Tea 250g',       'Beverages',             2,  620.00),
  ('demo-company', 'SO-2026-0006', '2026-02-11', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Basmati Rice 5kg',     'Grains & Pulses',       1, 1450.00),
  ('demo-company', 'SO-2026-0006', '2026-02-11', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Dish Soap 500ml',      'Home Care',             2,  340.00),
  ('demo-company', 'SO-2026-0007', '2026-02-18', 'Usman Tariq',    'usman.tariq@example.com',    'Peshawar',  'Mineral Water 6-pack', 'Beverages',             5,  300.00),
  ('demo-company', 'SO-2026-0007', '2026-02-18', 'Usman Tariq',    'usman.tariq@example.com',    'Peshawar',  'Biscuits Family Pack', 'Snacks',                3,  250.00),
  ('demo-company', 'SO-2026-0008', '2026-02-26', 'Farah Iqbal',    'farah.iqbal@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       8,  145.00),

  -- March
  ('demo-company', 'SO-2026-0009', '2026-03-04', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Basmati Rice 5kg',     'Grains & Pulses',       3, 1450.00),
  ('demo-company', 'SO-2026-0010', '2026-03-10', 'Zeeshan Ali',    'zeeshan.ali@example.com',    'Lahore',    'Laundry Detergent 1kg','Home Care',             1,  780.00),
  ('demo-company', 'SO-2026-0010', '2026-03-10', 'Zeeshan Ali',    'zeeshan.ali@example.com',    'Lahore',    'Dish Soap 500ml',      'Home Care',             3,  340.00),
  ('demo-company', 'SO-2026-0011', '2026-03-17', 'Maryam Yousaf',  'maryam.yousaf@example.com',  'Sialkot',   'Cooking Oil 1L',       'Cooking Essentials',    4,  890.00),
  ('demo-company', 'SO-2026-0012', '2026-03-25', 'Nadia Hussain',  'nadia.hussain@example.com',  'Quetta',    'Green Tea 250g',       'Beverages',             2,  620.00),

  -- April
  ('demo-company', 'SO-2026-0013', '2026-04-02', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1450.00),
  ('demo-company', 'SO-2026-0013', '2026-04-02', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       4,  145.00),
  ('demo-company', 'SO-2026-0014', '2026-04-09', 'Adeel Anwar',    'adeel.anwar@example.com',    'Islamabad', 'Green Tea 250g',       'Beverages',             3,  620.00),
  ('demo-company', 'SO-2026-0015', '2026-04-16', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Biscuits Family Pack', 'Snacks',                4,  250.00),
  ('demo-company', 'SO-2026-0015', '2026-04-16', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Mineral Water 6-pack', 'Beverages',             2,  300.00),
  ('demo-company', 'SO-2026-0016', '2026-04-23', 'Bilal Qureshi',  'bilal.qureshi@example.com',  'Faisalabad','Cooking Oil 1L',       'Cooking Essentials',    2,  890.00),

  -- May
  ('demo-company', 'SO-2026-0017', '2026-05-05', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Chili Powder 100g',    'Spices & Condiments',   2,  210.00),
  ('demo-company', 'SO-2026-0017', '2026-05-05', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Turmeric Powder 100g', 'Spices & Condiments',   2,  180.00),
  ('demo-company', 'SO-2026-0018', '2026-05-12', 'Rabia Noor',     'rabia.noor@example.com',     'Multan',    'Basmati Rice 5kg',     'Grains & Pulses',       2, 1450.00),
  ('demo-company', 'SO-2026-0019', '2026-05-19', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Laundry Detergent 1kg','Home Care',             3,  780.00),
  ('demo-company', 'SO-2026-0019', '2026-05-19', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Dish Soap 500ml',      'Home Care',             2,  340.00),
  -- Several products in one cell: three units, one combined price.
  ('demo-company', 'SO-2026-0020', '2026-05-27', 'Usman Tariq',    'usman.tariq@example.com',    'Peshawar',  'Green Tea 250g; Biscuits Family Pack', 'Beverages; Snacks', 3, 1490.00),

  -- June
  ('demo-company', 'SO-2026-0021', '2026-06-03', 'Farah Iqbal',    'farah.iqbal@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1450.00),
  ('demo-company', 'SO-2026-0021', '2026-06-03', 'Farah Iqbal',    'farah.iqbal@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       6,  145.00),
  ('demo-company', 'SO-2026-0022', '2026-06-10', 'Kashif Mehmood', 'kashif.mehmood@example.com', 'Faisalabad','Mineral Water 6-pack', 'Beverages',             4,  300.00),
  ('demo-company', 'SO-2026-0023', '2026-06-17', 'Maryam Yousaf',  'maryam.yousaf@example.com',  'Sialkot',   'Cooking Oil 1L',       'Cooking Essentials',    1,  890.00),
  ('demo-company', 'SO-2026-0023', '2026-06-17', 'Maryam Yousaf',  'maryam.yousaf@example.com',  'Sialkot',   'Green Tea 250g',       'Beverages',             2,  620.00),
  ('demo-company', 'SO-2026-0024', '2026-06-24', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Dish Soap 500ml',      'Home Care',             4,  340.00),

  -- July: rice rose to 1590 on the 1st, but the row on the 14th was missed.
  ('demo-company', 'SO-2026-0025', '2026-07-02', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Basmati Rice 5kg',     'Grains & Pulses',       2, 1590.00),
  ('demo-company', 'SO-2026-0026', '2026-07-08', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Sugar 1kg',            'Grains & Pulses',       3,  145.00),
  ('demo-company', 'SO-2026-0026', '2026-07-08', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Turmeric Powder 100g', 'Spices & Condiments',   1,  180.00),
  ('demo-company', 'SO-2026-0027', '2026-07-14', 'Zeeshan Ali',    'zeeshan.ali@example.com',    'Lahore',    'Basmati Rice 5kg',     'Grains & Pulses',       1, 1450.00),
  ('demo-company', 'SO-2026-0028', '2026-07-21', 'Saima Butt',     'saima.butt@example.com',     'Karachi',   'Laundry Detergent 1kg','Home Care',             2,  780.00),
  ('demo-company', 'SO-2026-0028', '2026-07-21', 'Saima Butt',     'saima.butt@example.com',     'Karachi',   'Biscuits Family Pack', 'Snacks',                2,  250.00),
  ('demo-company', 'SO-2026-0029', '2026-07-29', 'Adeel Anwar',    'adeel.anwar@example.com',    'Islamabad', 'Mineral Water 6-pack', 'Beverages',             3,  300.00),

  -- August
  ('demo-company', 'SO-2026-0030', '2026-08-04', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1590.00),
  -- Several products in one cell: three different products, one combined price.
  ('demo-company', 'SO-2026-0031', '2026-08-11', 'Rabia Noor',     'rabia.noor@example.com',     'Multan',    'Chili Powder 100g; Turmeric Powder 100g; Dish Soap 500ml', 'Spices & Condiments; Spices & Condiments; Home Care', 3, 730.00),
  ('demo-company', 'SO-2026-0032', '2026-08-18', 'Usman Tariq',    'usman.tariq@example.com',    'Peshawar',  'Cooking Oil 1L',       'Cooking Essentials',    2,  890.00),
  ('demo-company', 'SO-2026-0032', '2026-08-18', 'Usman Tariq',    'usman.tariq@example.com',    'Peshawar',  'Green Tea 250g',       'Beverages',             1,  620.00),
  ('demo-company', 'SO-2026-0033', '2026-08-25', 'Farah Iqbal',    'farah.iqbal@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       5,  145.00),
  ('demo-company', 'SO-2026-0033', '2026-08-25', 'Farah Iqbal',    'farah.iqbal@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1590.00),

  -- September: Ayesha moved to Lahore, and two of her orders were updated.
  ('demo-company', 'SO-2026-0034', '2026-09-02', 'Ayesha Khan',    'ayesha.khan@example.com',    'Lahore',    'Basmati Rice 5kg',     'Grains & Pulses',       1, 1590.00),
  ('demo-company', 'SO-2026-0035', '2026-09-09', 'Kashif Mehmood', 'kashif.mehmood@example.com', 'Faisalabad','Milk Powder 400g',     'Dairy',                 2, 1150.00),
  ('demo-company', 'SO-2026-0035', '2026-09-09', 'Kashif Mehmood', 'kashif.mehmood@example.com', 'Faisalabad','Green Tea 250g',       'Beverages',             1,  620.00),
  ('demo-company', 'SO-2026-0036', '2026-09-16', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Dish Soap 500ml',      'Home Care',             2,  340.00),
  -- Several products in one cell: two units of sugar and one pack of water.
  ('demo-company', 'SO-2026-0037', '2026-09-23', 'Maryam Yousaf',  'maryam.yousaf@example.com',  'Sialkot',   'Sugar 1kg; Mineral Water 6-pack', 'Grains & Pulses; Beverages', 3, 590.00),
  ('demo-company', 'SO-2026-0038', '2026-09-30', 'Saima Butt',     'saima.butt@example.com',     'Karachi',   'Laundry Detergent 1kg','Home Care',             1,  780.00),

  -- October: sugar rose to 152 on the 1st, but the row on the 27th was missed.
  -- Ayesha's October rows were never updated, so they still say Karachi.
  ('demo-company', 'SO-2026-0039', '2026-10-06', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1590.00),
  ('demo-company', 'SO-2026-0040', '2026-10-13', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Sugar 1kg',            'Grains & Pulses',       4,  152.00),
  ('demo-company', 'SO-2026-0040', '2026-10-13', 'Imran Sheikh',   'imran.sheikh@example.com',   'Lahore',    'Chili Powder 100g',    'Spices & Condiments',   2,  210.00),
  ('demo-company', 'SO-2026-0041', '2026-10-20', 'Ayesha Khan',    'ayesha.khan@example.com',    'Karachi',   'Sugar 1kg',            'Grains & Pulses',       2,  152.00),
  ('demo-company', 'SO-2026-0042', '2026-10-27', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Sugar 1kg',            'Grains & Pulses',       3,  145.00),
  ('demo-company', 'SO-2026-0043', '2026-10-29', 'Zeeshan Ali',    'zeeshan.ali@example.com',    'Lahore',    'Mineral Water 6-pack', 'Beverages',             2,  300.00),
  ('demo-company', 'SO-2026-0043', '2026-10-29', 'Zeeshan Ali',    'zeeshan.ali@example.com',    'Lahore',    'Biscuits Family Pack', 'Snacks',                1,  250.00),

  -- November
  ('demo-company', 'SO-2026-0044', '2026-11-03', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Milk Powder 400g',     'Dairy',                 1, 1150.00),
  -- The only row that mentions Hand Wash 250ml all year.
  ('demo-company', 'SO-2026-0044', '2026-11-03', 'Sana Malik',     'sana.malik@example.com',     'Islamabad', 'Hand Wash 250ml',      'Personal Care',         2,  290.00),
  ('demo-company', 'SO-2026-0045', '2026-11-10', 'Adeel Anwar',    'adeel.anwar@example.com',    'Islamabad', 'Basmati Rice 5kg',     'Grains & Pulses',       2, 1590.00),
  ('demo-company', 'SO-2026-0045', '2026-11-10', 'Adeel Anwar',    'adeel.anwar@example.com',    'Islamabad', 'Sugar 1kg',            'Grains & Pulses',       3,  152.00),
  ('demo-company', 'SO-2026-0046', '2026-11-18', 'Rabia Noor',     'rabia.noor@example.com',     'Multan',    'Cooking Oil 1L',       'Cooking Essentials',    2,  890.00),
  ('demo-company', 'SO-2026-0047', '2026-11-24', 'Bilal Qureshi',  'bilal.qureshi@example.com',  'Faisalabad','Chili Powder 100g',    'Spices & Condiments',   3,  210.00),
  ('demo-company', 'SO-2026-0047', '2026-11-24', 'Bilal Qureshi',  'bilal.qureshi@example.com',  'Faisalabad','Turmeric Powder 100g', 'Spices & Condiments',   2,  180.00),
  ('demo-company', 'SO-2026-0048', '2026-11-28', 'Ayesha Khan',    'ayesha.khan@example.com',    'Lahore',    'Laundry Detergent 1kg','Home Care',             1,  780.00),

  -- December
  ('demo-company', 'SO-2026-0049', '2026-12-01', 'Saima Butt',     'saima.butt@example.com',     'Karachi',   'Basmati Rice 5kg',     'Grains & Pulses',       1, 1590.00),
  ('demo-company', 'SO-2026-0049', '2026-12-01', 'Saima Butt',     'saima.butt@example.com',     'Karachi',   'Green Tea 250g',       'Beverages',             1,  620.00),
  ('demo-company', 'SO-2026-0050', '2026-12-04', 'Hina Raza',      'hina.raza@example.com',      'Multan',    'Biscuits Family Pack', 'Snacks',                3,  250.00);
