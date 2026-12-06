-- Fix: make the availability check indexable (audit report, recommendation 1).
-- Lets PostgreSQL start from the category's products in name order and look up each
-- product's variants and their available stock, instead of scanning every stock row.
CREATE INDEX IF NOT EXISTS variants_product_id_idx ON variants (product_id);
-- Partial index: only rows with available stock. Matches the condition `s.on_hand > s.reserved`.
CREATE INDEX IF NOT EXISTS stock_available_variant_idx ON stock (variant_id) WHERE on_hand > reserved;
CREATE INDEX IF NOT EXISTS products_category_name_id_idx ON products (category_id, name, id);
