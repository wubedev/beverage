BEGIN;

-- 011_supplier_phone_unique.sql
-- Backfill NULL phones
UPDATE suppliers
SET phone = 'unknown-' || supplier_id
WHERE phone IS NULL OR TRIM(phone) = '';

-- Guard: list duplicates before altering (will raise if any exist)
DO $$
DECLARE
  dup_count INT;
  dup_list  TEXT;
BEGIN
  SELECT COUNT(*), STRING_AGG(phone || ' (x' || cnt || ')', ', ')
    INTO dup_count, dup_list
  FROM (
    SELECT phone, COUNT(*) cnt FROM suppliers
    GROUP BY phone HAVING COUNT(*) > 1
  ) t;
  IF dup_count > 0 THEN
    RAISE EXCEPTION
      'Duplicate phones found — fix before running migration: %', dup_list;
  END IF;
END $$;

-- Make phone NOT NULL + UNIQUE
ALTER TABLE suppliers ALTER COLUMN phone SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_phone_unique ON suppliers (phone);

-- Add supplier_phone to purchase tables (idempotent)
ALTER TABLE purchases     ADD COLUMN IF NOT EXISTS supplier_phone VARCHAR(30);
ALTER TABLE quick_purchases ADD COLUMN IF NOT EXISTS supplier_phone VARCHAR(30);

-- Backfill supplier_phone on purchases from FK
UPDATE purchases p
SET supplier_phone = s.phone
FROM suppliers s
WHERE p.supplier_id = s.supplier_id AND p.supplier_phone IS NULL;

-- Backfill quick_purchases.supplier_phone by name match
UPDATE quick_purchases qp
SET supplier_phone = s.phone
FROM suppliers s
WHERE qp.supplier_phone IS NULL
  AND LOWER(TRIM(qp.supplier_name)) = LOWER(TRIM(s.name));

INSERT INTO _migrations (name) VALUES ('011_supplier_phone_unique.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
