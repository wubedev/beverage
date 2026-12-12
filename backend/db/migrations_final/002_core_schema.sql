BEGIN;

-- Migration 002: Core schema - all tables, constraints, triggers
-- Phase 2: Database

-- ═══════════════════════════════════════════════════════════════════
-- CATALOGUE
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE categories (
  category_id   SERIAL PRIMARY KEY,
  name          TEXT UNIQUE NOT NULL,
  description   TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE brands (
  brand_id      SERIAL PRIMARY KEY,
  name          TEXT UNIQUE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  product_id    SERIAL PRIMARY KEY,
  category_id   INTEGER NOT NULL REFERENCES categories(category_id),
  brand_id      INTEGER NOT NULL REFERENCES brands(brand_id),
  name          TEXT NOT NULL,
  size          TEXT NOT NULL,
  container     TEXT NOT NULL CHECK (container IN ('glass', 'pet')),
  unit_price    NUMERIC(14,2),
  reorder_level INTEGER NOT NULL DEFAULT 10,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand_id, name, size, container)
);

CREATE INDEX idx_products_category ON products (category_id);
CREATE INDEX idx_products_brand ON products (brand_id);

CREATE TRIGGER trg_products_updated
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

CREATE TABLE product_price_history (
  history_id    SERIAL PRIMARY KEY,
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  old_price     NUMERIC(14,2),
  new_price     NUMERIC(14,2) NOT NULL,
  changed_by    INTEGER NOT NULL REFERENCES users(user_id),
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_price_history_product ON product_price_history (product_id);

-- Trigger: record price changes automatically
CREATE OR REPLACE FUNCTION fn_record_price_change()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.unit_price IS DISTINCT FROM NEW.unit_price THEN
    INSERT INTO product_price_history (product_id, old_price, new_price, changed_by)
    VALUES (NEW.product_id, OLD.unit_price, NEW.unit_price, COALESCE(current_setting('app.current_user_id', true)::INTEGER, 0));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_product_price_change
  AFTER UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION fn_record_price_change();

CREATE TABLE delivery_rates (
  rate_id       SERIAL PRIMARY KEY,
  category_id   INTEGER NOT NULL REFERENCES categories(category_id),
  zone          TEXT NOT NULL,
  fee_per_order NUMERIC(14,2) NOT NULL CHECK (fee_per_order >= 0),
  fee_per_crate NUMERIC(14,2) NOT NULL CHECK (fee_per_crate >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category_id, zone)
);

CREATE TRIGGER trg_delivery_rates_updated
  BEFORE UPDATE ON delivery_rates
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

-- ═══════════════════════════════════════════════════════════════════
-- SUPPLIERS AND BUYING
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE suppliers (
  supplier_id   SERIAL PRIMARY KEY,
  name          TEXT UNIQUE NOT NULL,
  phone         TEXT,
  email         TEXT,
  address       TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_suppliers_updated
  BEFORE UPDATE ON suppliers
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

CREATE TABLE supplier_categories (
  supplier_id   INTEGER NOT NULL REFERENCES suppliers(supplier_id),
  category_id   INTEGER NOT NULL REFERENCES categories(category_id),
  PRIMARY KEY (supplier_id, category_id)
);

CREATE TABLE purchases (
  purchase_id   SERIAL PRIMARY KEY,
  supplier_id   INTEGER NOT NULL REFERENCES suppliers(supplier_id),
  purchased_by  INTEGER NOT NULL REFERENCES users(user_id),
  total_cost    NUMERIC(14,2) NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  void_reason   TEXT,
  voided_by     INTEGER REFERENCES users(user_id),
  voided_at     TIMESTAMPTZ,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_purchases_supplier ON purchases (supplier_id);

CREATE TABLE purchase_items (
  item_id       SERIAL PRIMARY KEY,
  purchase_id   INTEGER NOT NULL REFERENCES purchases(purchase_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost     NUMERIC(14,2) NOT NULL CHECK (unit_cost >= 0),
  expiry_date   DATE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_purchase_items_purchase ON purchase_items (purchase_id);
CREATE INDEX idx_purchase_items_product ON purchase_items (product_id);

-- Prevent editing purchase items
CREATE OR REPLACE FUNCTION fn_purchase_items_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Purchase items cannot be modified after creation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_purchase_items_no_update
  BEFORE UPDATE ON purchase_items
  FOR EACH ROW EXECUTE FUNCTION fn_purchase_items_immutable();

CREATE TABLE supplier_payments (
  payment_id    SERIAL PRIMARY KEY,
  supplier_id   INTEGER NOT NULL REFERENCES suppliers(supplier_id),
  purchase_id   INTEGER REFERENCES purchases(purchase_id),
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method        TEXT NOT NULL CHECK (method IN ('cash', 'bank', 'mobile')),
  reference     TEXT,
  paid_by       INTEGER NOT NULL REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_supplier_payments_supplier ON supplier_payments (supplier_id);

-- Bank and mobile payments need a reference
CREATE OR REPLACE FUNCTION fn_supplier_payment_reference()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.method IN ('bank', 'mobile') AND (NEW.reference IS NULL OR NEW.reference = '') THEN
    RAISE EXCEPTION 'Bank and mobile payments require a reference';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_supplier_payment_reference
  BEFORE INSERT ON supplier_payments
  FOR EACH ROW EXECUTE FUNCTION fn_supplier_payment_reference();

-- ═══════════════════════════════════════════════════════════════════
-- STOCK
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE stock_batches (
  batch_id      SERIAL PRIMARY KEY,
  purchase_item_id INTEGER NOT NULL REFERENCES purchase_items(item_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
  quantity_on_hand  INTEGER NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  unit_cost     NUMERIC(14,2) NOT NULL,
  expiry_date   DATE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_on_hand_not_exceed_received CHECK (quantity_on_hand <= quantity_received)
);

CREATE INDEX idx_stock_batches_product ON stock_batches (product_id);
CREATE INDEX idx_stock_batches_expiry ON stock_batches (expiry_date);

-- Composite FK: batch can only serve its own product
-- (batch_id, product_id) will be referenced by sale_allocations

CREATE TABLE stock_movements (
  movement_id   BIGSERIAL PRIMARY KEY,
  batch_id      INTEGER NOT NULL REFERENCES stock_batches(batch_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale', 'void_sale', 'void_purchase', 'damage', 'adjustment', 'reservation', 'release_reservation')),
  quantity      INTEGER NOT NULL,
  reference_id  INTEGER,
  reference_type TEXT,
  created_by    INTEGER REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_movements_batch ON stock_movements (batch_id);
CREATE INDEX idx_stock_movements_product ON stock_movements (product_id);

-- stock_movements is append-only
CREATE OR REPLACE FUNCTION fn_stock_movements_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'stock_movements rows cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_no_update
  BEFORE UPDATE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION fn_stock_movements_immutable();

CREATE TRIGGER trg_stock_movements_no_delete
  BEFORE DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION fn_stock_movements_immutable();

CREATE TABLE damage_reports (
  damage_id     SERIAL PRIMARY KEY,
  batch_id      INTEGER NOT NULL REFERENCES stock_batches(batch_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  reason        TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reported_by   INTEGER NOT NULL REFERENCES users(user_id),
  approved_by   INTEGER REFERENCES users(user_id),
  approved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE alerts (
  alert_id      SERIAL PRIMARY KEY,
  alert_type    TEXT NOT NULL CHECK (alert_type IN ('low_stock', 'expiring', 'expired', 'payment_due')),
  entity        TEXT NOT NULL,
  entity_id     INTEGER,
  message       TEXT NOT NULL,
  is_read       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════════
-- SELLING
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE retailers (
  retailer_id   SERIAL PRIMARY KEY,
  user_id       INTEGER UNIQUE REFERENCES users(user_id),
  business_name TEXT NOT NULL,
  phone         TEXT UNIQUE NOT NULL,
  address       TEXT,
  zone          TEXT,
  is_approved   BOOLEAN NOT NULL DEFAULT false,
  credit_limit  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  approved_by   INTEGER REFERENCES users(user_id),
  approved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_retailers_updated
  BEFORE UPDATE ON retailers
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

-- Walk-in retailer will be created with a unique phone

CREATE TABLE sales (
  sale_id       SERIAL PRIMARY KEY,
  retailer_id   INTEGER NOT NULL REFERENCES retailers(retailer_id),
  sold_by       INTEGER NOT NULL REFERENCES users(user_id),
  subtotal      NUMERIC(14,2) NOT NULL DEFAULT 0,
  delivery_fee  NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total         NUMERIC(14,2) NOT NULL DEFAULT 0,
  delivery_type TEXT NOT NULL DEFAULT 'pickup' CHECK (delivery_type IN ('pickup', 'owner_delivery')),
  delivery_zone TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'voided')),
  void_reason   TEXT,
  voided_by     INTEGER REFERENCES users(user_id),
  voided_at     TIMESTAMPTZ,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sales_retailer ON sales (retailer_id);
CREATE INDEX idx_sales_status ON sales (status);

CREATE TABLE sale_items (
  item_id       SERIAL PRIMARY KEY,
  sale_id       INTEGER NOT NULL REFERENCES sales(sale_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_price    NUMERIC(14,2) NOT NULL,
  line_total    NUMERIC(14,2) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sale_items_sale ON sale_items (sale_id);
CREATE INDEX idx_sale_items_product ON sale_items (product_id);

CREATE TABLE sale_allocations (
  allocation_id BIGSERIAL PRIMARY KEY,
  sale_item_id  INTEGER NOT NULL REFERENCES sale_items(item_id),
  batch_id      INTEGER NOT NULL REFERENCES stock_batches(batch_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost     NUMERIC(14,2) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sale_allocations_sale_item ON sale_allocations (sale_item_id);
CREATE INDEX idx_sale_allocations_batch ON sale_allocations (batch_id);

-- sale_allocations is append-only
CREATE OR REPLACE FUNCTION fn_sale_allocations_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'sale_allocations rows cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sale_allocations_no_update
  BEFORE UPDATE ON sale_allocations
  FOR EACH ROW EXECUTE FUNCTION fn_sale_allocations_immutable();

CREATE TRIGGER trg_sale_allocations_no_delete
  BEFORE DELETE ON sale_allocations
  FOR EACH ROW EXECUTE FUNCTION fn_sale_allocations_immutable();

CREATE TABLE payments (
  payment_id    SERIAL PRIMARY KEY,
  sale_id       INTEGER NOT NULL REFERENCES sales(sale_id),
  retailer_id   INTEGER NOT NULL REFERENCES retailers(retailer_id),
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method        TEXT NOT NULL CHECK (method IN ('cash', 'bank', 'mobile', 'chapa')),
  reference     TEXT,
  received_by   INTEGER REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_sale ON payments (sale_id);
CREATE INDEX idx_payments_retailer ON payments (retailer_id);

-- Bank and mobile payments need a reference; duplicate references refused
CREATE OR REPLACE FUNCTION fn_payment_reference()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.method IN ('bank', 'mobile', 'chapa') AND (NEW.reference IS NULL OR NEW.reference = '') THEN
    RAISE EXCEPTION 'Bank, mobile, and Chapa payments require a reference';
  END IF;
  IF NEW.reference IS NOT NULL AND NEW.reference != '' THEN
    IF EXISTS (SELECT 1 FROM payments WHERE reference = NEW.reference AND payment_id != COALESCE(NEW.payment_id, 0)) THEN
      RAISE EXCEPTION 'Duplicate payment reference: %', NEW.reference;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payment_reference
  BEFORE INSERT ON payments
  FOR EACH ROW EXECUTE FUNCTION fn_payment_reference();

-- ═══════════════════════════════════════════════════════════════════
-- ONLINE
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE carts (
  cart_id       SERIAL PRIMARY KEY,
  retailer_id   INTEGER NOT NULL REFERENCES retailers(retailer_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_carts_updated
  BEFORE UPDATE ON carts
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

CREATE TABLE cart_items (
  cart_item_id  SERIAL PRIMARY KEY,
  cart_id       INTEGER NOT NULL REFERENCES carts(cart_id) ON DELETE CASCADE,
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  UNIQUE (cart_id, product_id)
);

CREATE TABLE stock_reservations (
  reservation_id SERIAL PRIMARY KEY,
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  retailer_id   INTEGER NOT NULL REFERENCES retailers(retailer_id),
  sale_id       INTEGER REFERENCES sales(sale_id),
  expires_at    TIMESTAMPTZ NOT NULL,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'expired')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_reservations_expires ON stock_reservations (expires_at) WHERE status = 'active';

CREATE TABLE deliveries (
  delivery_id   SERIAL PRIMARY KEY,
  sale_id       INTEGER NOT NULL REFERENCES sales(sale_id),
  driver_id     INTEGER REFERENCES users(user_id),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'assigned', 'in_transit', 'delivered')),
  delivered_at  TIMESTAMPTZ,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_deliveries_updated
  BEFORE UPDATE ON deliveries
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

CREATE TABLE reviews (
  review_id     SERIAL PRIMARY KEY,
  sale_id       INTEGER NOT NULL REFERENCES sales(sale_id),
  product_id    INTEGER NOT NULL REFERENCES products(product_id),
  retailer_id   INTEGER NOT NULL REFERENCES retailers(retailer_id),
  rating        INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (sale_id, product_id, retailer_id)
);

-- Reviews only after delivery
CREATE OR REPLACE FUNCTION fn_review_after_delivery()
RETURNS TRIGGER AS $$
BEGIN
  -- Check that the sale has been delivered
  IF NOT EXISTS (
    SELECT 1 FROM deliveries
    WHERE sale_id = NEW.sale_id AND status = 'delivered'
  ) THEN
    -- For pickup orders, check sale is completed
    IF NOT EXISTS (
      SELECT 1 FROM sales
      WHERE sale_id = NEW.sale_id AND status = 'completed' AND delivery_type = 'pickup'
    ) THEN
      RAISE EXCEPTION 'Reviews are only allowed after delivery or pickup completion';
    END IF;
  END IF;

  -- Check that the product was in that order
  IF NOT EXISTS (
    SELECT 1 FROM sale_items
    WHERE sale_id = NEW.sale_id AND product_id = NEW.product_id
  ) THEN
    RAISE EXCEPTION 'Can only review products from this order';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_review_after_delivery
  BEFORE INSERT ON reviews
  FOR EACH ROW EXECUTE FUNCTION fn_review_after_delivery();

CREATE TABLE chapa_transactions (
  chapa_id      SERIAL PRIMARY KEY,
  sale_id       INTEGER NOT NULL REFERENCES sales(sale_id),
  tx_ref        TEXT UNIQUE NOT NULL,
  amount        NUMERIC(14,2) NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'ETB',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
  checkout_url  TEXT,
  verified_at   TIMESTAMPTZ,
  raw_response  JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chapa_tx_ref ON chapa_transactions (tx_ref);

-- ═══════════════════════════════════════════════════════════════════
-- MONEY OUT
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE expenses (
  expense_id    SERIAL PRIMARY KEY,
  description   TEXT NOT NULL,
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  category      TEXT NOT NULL,
  recorded_by   INTEGER NOT NULL REFERENCES users(user_id),
  expense_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE owner_withdrawals (
  withdrawal_id SERIAL PRIMARY KEY,
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reason        TEXT,
  withdrawn_by  INTEGER NOT NULL REFERENCES users(user_id),
  withdrawal_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════════════════
-- MONTH CLOSE
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE monthly_snapshots (
  snapshot_id   SERIAL PRIMARY KEY,
  month         DATE NOT NULL UNIQUE,
  revenue       NUMERIC(14,2) NOT NULL,
  cost_of_goods NUMERIC(14,2) NOT NULL,
  gross_profit  NUMERIC(14,2) NOT NULL,
  expenses      NUMERIC(14,2) NOT NULL,
  damage_loss   NUMERIC(14,2) NOT NULL DEFAULT 0,
  net_profit    NUMERIC(14,2) NOT NULL,
  cash_in       NUMERIC(14,2) NOT NULL,
  cash_out      NUMERIC(14,2) NOT NULL,
  cash_flow     NUMERIC(14,2) NOT NULL,
  inventory_value NUMERIC(14,2) NOT NULL,
  closed_by     INTEGER NOT NULL REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- monthly_snapshots is append-only
CREATE OR REPLACE FUNCTION fn_monthly_snapshots_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'monthly_snapshots rows cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_monthly_snapshots_no_update
  BEFORE UPDATE ON monthly_snapshots
  FOR EACH ROW EXECUTE FUNCTION fn_monthly_snapshots_immutable();

CREATE TRIGGER trg_monthly_snapshots_no_delete
  BEFORE DELETE ON monthly_snapshots
  FOR EACH ROW EXECUTE FUNCTION fn_monthly_snapshots_immutable();

INSERT INTO _migrations (name) VALUES ('002_core_schema.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
