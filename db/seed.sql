-- Deterministic synthetic catalogue generator. Requires `SET rcpa.seed = '<seed>'` in the session.

-- Pseudo-random value in [0, 1) from (n, salt), independent of execution order.
CREATE OR REPLACE FUNCTION h(n bigint, salt text) RETURNS double precision
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT (('x' || substr(md5(current_setting('rcpa.seed') || ':' || salt || ':' || n::text), 1, 8))::bit(32)::bigint)::double precision
         / 4294967296.0
$$;

-- Seeds stores, products 1..n_products-7, their variants and stock. Categories are inserted by
-- the caller from the shared category list; edge-case products come from edge-cases.sql.
CREATE OR REPLACE FUNCTION seed_catalogue(n_products int) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO stores SELECT i, 'Store ' || i FROM generate_series(1, 12) i;

  INSERT INTO products
  SELECT i,
    1 + least(19, floor(20 * power(h(i, 'cat'), 1.6))::int),
    (ARRAY['Classic','Urban','Coastal','Alpine','Everyday','Heritage','Studio','Trail','Harbour','Linen',
           'Merino','Canvas','Vintage','Modern','Relaxed','Tailored','Field','Summit','Metro','Woven'])[1 + floor(h(i, 'adj') * 20)::int]
    || ' ' ||
    (ARRAY['Runner','Boot','Jacket','Tee','Chino','Tote','Cap','Scarf','Sneaker','Parka',
           'Hoodie','Short','Loafer','Sandal','Vest','Shirt','Pack','Beanie','Coat','Slide'])[1 + floor(h(i, 'noun') * 20)::int]
    || ' ' || (1 + floor(h(i, 'num') * 60)::int),
    999 + floor(h(i, 'price') * 30000)::int,
    repeat('Synthetic product description. ', 6)
  FROM generate_series(1, n_products - 7) i;

  -- 1..7 variants per product (average about 4).
  INSERT INTO variants
  SELECT row_number() OVER (ORDER BY p.id, s.k), p.id, 'S' || s.k
  FROM products p
  CROSS JOIN LATERAL generate_series(1, 1 + floor(h(p.id, 'nvar') * 7)::int) AS s(k);

  -- One row per variant per store, in a single pass (no UPDATE, so no table bloat).
  -- About 15% of products are fully unavailable (on_hand = reserved everywhere); for the rest,
  -- about 25% of rows have on_hand > reserved.
  INSERT INTO stock
  SELECT store_id, variant_id, on_hand,
    CASE WHEN live THEN least(on_hand - 1, floor(h(k, 'r') * 2)::int) ELSE on_hand END
  FROM (
    SELECT store_id, variant_id, k, live,
      CASE WHEN live THEN 1 + floor(q * 20)::int ELSE floor(q * 3)::int END AS on_hand
    FROM (
      SELECT st.id AS store_id, v.id AS variant_id, v.id::bigint * 100 + st.id AS k,
        (h(v.product_id, 'oos') >= 0.15 AND h(v.id::bigint * 100 + st.id, 'live') < 0.25) AS live,
        h(v.id::bigint * 100 + st.id, 'q') AS q
      FROM variants v CROSS JOIN stores st
    ) a
  ) b;
END
$$;
