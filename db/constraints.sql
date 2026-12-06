-- Foreign keys, added after the bulk load. None of them gets an index.
ALTER TABLE products ADD CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories (id);
ALTER TABLE variants ADD CONSTRAINT variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES products (id);
ALTER TABLE stock ADD CONSTRAINT stock_store_id_fkey FOREIGN KEY (store_id) REFERENCES stores (id);
ALTER TABLE stock ADD CONSTRAINT stock_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES variants (id);
