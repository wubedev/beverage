-- Migration 005: Create quick_purchases and quick_sales tables
-- Fixed version with correct user grants

-- Create quick_purchases table
CREATE TABLE IF NOT EXISTS quick_purchases (
  quick_purchase_id   SERIAL PRIMARY KEY,
  category            VARCHAR(100)   NOT NULL,
  brand               VARCHAR(100),
  product             VARCHAR(150)   NOT NULL,
  size                VARCHAR(20),
  quantity_crate      INT            NOT NULL CHECK (quantity_crate > 0),
  price               NUMERIC(14,2)  NOT NULL CHECK (price > 0),
  total               NUMERIC(14,2)  GENERATED ALWAYS AS (quantity_crate * price) STORED,
  supplier_name       VARCHAR(150)   NOT NULL,
  supplier_invoice_no VARCHAR(80),
  created_by          INT            REFERENCES users(user_id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- Create quick_sales table with delivery columns
CREATE TABLE IF NOT EXISTS quick_sales (
  quick_sale_id       SERIAL PRIMARY KEY,
  category            VARCHAR(100)   NOT NULL,
  brand               VARCHAR(100),
  product             VARCHAR(150)   NOT NULL,
  size                VARCHAR(20),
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

-- Grants for quick_purchases
GRANT SELECT, INSERT, UPDATE, DELETE ON quick_purchases TO beverage_user;
GRANT USAGE, SELECT ON SEQUENCE quick_purchases_quick_purchase_id_seq TO beverage_user;

-- Grants for quick_sales
GRANT SELECT, INSERT, UPDATE, DELETE ON quick_sales TO beverage_user;
GRANT USAGE, SELECT ON SEQUENCE quick_sales_quick_sale_id_seq TO beverage_user;
