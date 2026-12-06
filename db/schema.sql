-- Catalogue schema. Deliberately has no indexes beyond primary keys: the audit starts here.
-- Foreign keys are added by constraints.sql after the bulk load (same final schema, faster load).
DROP TABLE IF EXISTS stock, variants, products, stores, categories CASCADE;

CREATE TABLE categories (
  id   int PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL
);

CREATE TABLE stores (
  id   int PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE products (
  id          int PRIMARY KEY,
  category_id int NOT NULL,
  name        text COLLATE "C" NOT NULL,
  price_cents int NOT NULL,
  description text NOT NULL
);

-- product_id becomes a foreign key; PostgreSQL does not index foreign keys automatically,
-- and this one is left unindexed.
CREATE TABLE variants (
  id         int PRIMARY KEY,
  product_id int NOT NULL,
  size       text NOT NULL
);

-- Stock is owned by stores, so the key leads with store_id and does not help variant lookups.
CREATE TABLE stock (
  store_id   int NOT NULL,
  variant_id int NOT NULL,
  on_hand    int NOT NULL,
  reserved   int NOT NULL,
  PRIMARY KEY (store_id, variant_id)
);
