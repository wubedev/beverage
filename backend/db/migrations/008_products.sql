-- ============================================================
-- Migration 008: Products table, constraints, seed & grants
-- ============================================================

CREATE TABLE IF NOT EXISTS products (
  product_id   SERIAL PRIMARY KEY,
  category     VARCHAR(50) NOT NULL CHECK (category IN ('Water','Juice','Soft Drinks')),
  brand        VARCHAR(50),
  name         VARCHAR(100) NOT NULL,
  sizes        VARCHAR(50)[] DEFAULT '{}',
  price        NUMERIC(10,2) DEFAULT 0,
  image_url    TEXT,
  description  TEXT,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_by   INT REFERENCES users(user_id),
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

DO $$
BEGIN
  -- Add new columns if table pre-existed from an earlier phase
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'category') THEN
    ALTER TABLE products ADD COLUMN category VARCHAR(50) CHECK (category IN ('Water','Juice','Soft Drinks'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'brand') THEN
    ALTER TABLE products ADD COLUMN brand VARCHAR(50);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'sizes') THEN
    ALTER TABLE products ADD COLUMN sizes VARCHAR(50)[] DEFAULT '{}';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'price') THEN
    ALTER TABLE products ADD COLUMN price NUMERIC(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'image_url') THEN
    ALTER TABLE products ADD COLUMN image_url TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'description') THEN
    ALTER TABLE products ADD COLUMN description TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'active') THEN
    ALTER TABLE products ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'created_by') THEN
    ALTER TABLE products ADD COLUMN created_by INT REFERENCES users(user_id);
  END IF;

  -- Relax older legacy NOT NULL constraints if table pre-existed
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'category_id') THEN
    ALTER TABLE products ALTER COLUMN category_id DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'brand_id') THEN
    ALTER TABLE products ALTER COLUMN brand_id DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'size') THEN
    ALTER TABLE products ALTER COLUMN size DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'container') THEN
    ALTER TABLE products ALTER COLUMN container DROP NOT NULL;
  END IF;
END $$;

-- Unique index allowing NULL brand
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_category_brand_name 
  ON products (category, COALESCE(brand, ''), name);

-- Enforce category rules at DB level
DO $$
BEGIN
  BEGIN
    ALTER TABLE products
      ADD CONSTRAINT products_softdrink_needs_brand
      CHECK (
        (category = 'Soft Drinks' AND brand IS NOT NULL AND brand <> '')
        OR (category IN ('Water','Juice') AND (brand IS NULL OR brand = ''))
      );
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER TABLE products
      ADD CONSTRAINT products_softdrink_no_size
      CHECK (
        (category = 'Soft Drinks' AND (sizes IS NULL OR array_length(sizes,1) IS NULL))
        OR (category IN ('Water','Juice'))
      );
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;

-- Grants
DO $$
BEGIN
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON products TO wube_user';
  EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE products_product_id_seq TO wube_user';
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

DO $$
BEGIN
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON products TO beverage_user';
  EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE products_product_id_seq TO beverage_user';
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

-- Seed with currently-known products
INSERT INTO products (category, brand, name, sizes, description) VALUES
  ('Water',       NULL,      'Dega Water',   ARRAY['0.25L','0.5L','1L','2L'], 'Purified water'),
  ('Water',       NULL,      'One Water',    ARRAY['0.5L','1L','2L'],         'Purified water'),
  ('Water',       NULL,      'Selam Water',  ARRAY['0.5L','1L','2L'],         'Purified water'),
  ('Water',       NULL,      'Delta Water',  ARRAY['1L','2L'],                'Purified water'),
  ('Juice',       NULL,      'Orange Juice', ARRAY['0.5L','1L'],              'Fresh orange'),
  ('Juice',       NULL,      'Mango Juice',  ARRAY['0.5L','1L'],              'Sweet mango'),
  ('Juice',       NULL,      'Apple Juice',  ARRAY['0.5L','1L'],              'Crisp apple'),
  ('Soft Drinks', 'Mirinda', 'Mirinda',        '{}',  'Classic orange soda'),
  ('Soft Drinks', 'Mirinda', 'Apple Mirinda',  '{}',  'Apple-flavored soda'),
  ('Soft Drinks', 'Mirinda', 'Pepsi',          '{}',  'Cola'),
  ('Soft Drinks', 'Mirinda', '7UP',            '{}',  'Lemon-lime'),
  ('Soft Drinks', 'Coca',    'Coca-Cola',      '{}',  'Classic cola'),
  ('Soft Drinks', 'Coca',    'Fanta Ananas',   '{}',  'Pineapple'),
  ('Soft Drinks', 'Coca',    'Fanta Orange',   '{}',  'Orange'),
  ('Soft Drinks', 'Coca',    'Sprite',         '{}',  'Lemon-lime')
ON CONFLICT (category, COALESCE(brand, ''), name) DO NOTHING;
