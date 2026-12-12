BEGIN;

-- ============================================================
-- Migration 006: delivery_cost on quick_sales
-- ============================================================

ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS delivery_cost      NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shop_paid_delivery BOOLEAN       NOT NULL DEFAULT FALSE;

-- Backfill (safe no-op if columns are brand new)
UPDATE quick_sales
SET delivery_cost = 0, shop_paid_delivery = FALSE
WHERE delivery_cost IS NULL OR shop_paid_delivery IS NULL;

-- Grand total as a generated column
-- (product total stays quantity_crate * price — delivery is on top)
ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS grand_total NUMERIC(14,2)
    GENERATED ALWAYS AS (quantity_crate * price + delivery_cost) STORED;

INSERT INTO _migrations (name) VALUES ('006_delivery_cost.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
