BEGIN;

-- ============================================================
-- Migration 007: Drop NOT NULL constraint on size column
-- Soft Drinks do not have sizes (saved as NULL).
-- ============================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sale' AND column_name = 'size') THEN
    ALTER TABLE sale ALTER COLUMN size DROP NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'quick_sales' AND column_name = 'size') THEN
    ALTER TABLE quick_sales ALTER COLUMN size DROP NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase' AND column_name = 'size') THEN
    ALTER TABLE purchase ALTER COLUMN size DROP NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'quick_purchases' AND column_name = 'size') THEN
    ALTER TABLE quick_purchases ALTER COLUMN size DROP NOT NULL;
  END IF;
END $$;

INSERT INTO _migrations (name) VALUES ('007_size_optional.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
