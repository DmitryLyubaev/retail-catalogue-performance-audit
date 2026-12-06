-- Fixed edge-case products, all in Footwear (category 1). Variant ids are product_id * 10 + k.
INSERT INTO products (id, category_id, name, price_cents, description) VALUES
  (900001, 1, 'Aardvark Trail Runner', 4999, 'Edge case: duplicate name 1 of 3.'),
  (900002, 1, 'Aardvark Trail Runner', 4999, 'Edge case: duplicate name 2 of 3.'),
  (900003, 1, 'Aardvark Trail Runner', 4999, 'Edge case: duplicate name 3 of 3.'),
  (900004, 1, 'Edge Fully Reserved Boot', 12900, 'Edge case: every unit reserved at every store.'),
  (900005, 1, 'Edge Last Unit Sandal', 5900, 'Edge case: one available unit at one store.'),
  (900006, 1, 'Edge No Variant Loafer', 8900, 'Edge case: no variants.'),
  (900007, 1, 'Edge No Stock Slide', 3900, 'Edge case: a variant with no stock rows.');

INSERT INTO variants (id, product_id, size) VALUES
  (9000011, 900001, 'S1'), (9000021, 900002, 'S1'), (9000031, 900003, 'S1'),
  (9000041, 900004, 'S1'), (9000042, 900004, 'S2'),
  (9000051, 900005, 'S1'),
  (9000071, 900007, 'S1');

INSERT INTO stock (store_id, variant_id, on_hand, reserved) VALUES
  (1, 9000011, 5, 0), (1, 9000021, 5, 0), (1, 9000031, 5, 0);

INSERT INTO stock (store_id, variant_id, on_hand, reserved)
SELECT s.id, v.id, 3, 3 FROM stores s CROSS JOIN (VALUES (9000041), (9000042)) v(id);

INSERT INTO stock (store_id, variant_id, on_hand, reserved)
SELECT s.id, 9000051, CASE WHEN s.id = 7 THEN 2 ELSE 0 END, CASE WHEN s.id = 7 THEN 1 ELSE 0 END
FROM stores s;
