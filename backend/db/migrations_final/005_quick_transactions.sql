BEGIN;

-- ============================================================
-- Migration 005+006 combined: quick_purchases, quick_sales
-- with delivery_cost and shop_paid_delivery built in.
-- Safe to run multiple times (IF NOT EXISTS).
-- Run this in pgAdmin Query Tool on wube_db.
-- ============================================================

-- ── quick_purchases ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quick_purchases (
  quick_purchase_id   SERIAL PRIMARY KEY,
  category            VARCHAR(100)   NOT NULL,
  brand               VARCHAR(100),
  product             VARCHAR(150)   NOT NULL,
  size                VARCHAR(20)    NOT NULL,
  quantity_crate      INT            NOT NULL CHECK (quantity_crate > 0),
  price               NUMERIC(14,2)  NOT NULL CHECK (price > 0),
  total               NUMERIC(14,2)  GENERATED ALWAYS AS (quantity_crate * price) STORED,
  supplier_name       VARCHAR(150)   NOT NULL,
  supplier_invoice_no VARCHAR(80),
  created_by          INT            REFERENCES users(user_id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- ── quick_sales (with delivery columns) ──────────────────────
CREATE TABLE IF NOT EXISTS quick_sales (
  quick_sale_id       SERIAL PRIMARY KEY,
  category            VARCHAR(100)   NOT NULL,
  brand               VARCHAR(100),
  product             VARCHAR(150)   NOT NULL,
  size                VARCHAR(20)    NOT NULL,
  quantity_crate      INT            NOT NULL CHECK (quantity_crate > 0),
  price               NUMERIC(14,2)  NOT NULL CHECK (price > 0),
  total               NUMERIC(14,2)  GENERATED ALWAYS AS (quantity_crate * price) STORED,
  delivery_cost       NUMERIC(14,2)  NOT NULL DEFAULT 0,
  shop_paid_delivery  BOOLEAN        NOT NULL DEFAULT FALSE,
  grand_total         NUMERIC(14,2)  GENERATED ALWAYS AS (quantity_crate * price + delivery_cost) STORED,
  customer_name       VARCHAR(150)   NOT NULL,
  customer_phone      VARCHAR(30)    NOT NULL,
  retailer_id         INT            REFERENCES retailers(retailer_id) ON DELETE SET NULL,
  created_by          INT            REFERENCES users(user_id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- ── Add delivery columns if tables already existed (safe no-op) ──
ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS delivery_cost      NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS shop_paid_delivery BOOLEAN       NOT NULL DEFAULT FALSE;

ALTER TABLE quick_sales ALTER COLUMN size DROP NOT NULL;
ALTER TABLE quick_purchases ALTER COLUMN size DROP NOT NULL;

-- ── Grants ───────────────────────────────────────────────────
DO $$
BEGIN
  EXECUTE 'GRANT SELECT, INSERT ON quick_purchases TO wube_user';
  EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE quick_purchases_quick_purchase_id_seq TO wube_user';
  EXECUTE 'GRANT SELECT, INSERT ON quick_sales TO wube_user';
  EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE quick_sales_quick_sale_id_seq TO wube_user';
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

INSERT INTO _migrations (name) VALUES ('005_quick_transactions.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
