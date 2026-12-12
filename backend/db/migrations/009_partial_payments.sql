-- ============================================================
-- Migration 009: Partial payment / credit tracking
-- Idempotent: safe to re-run.
-- ============================================================

-- ── 1. sales ─────────────────────────────────────────────────────────
ALTER TABLE sales
  ADD COLUMN IF NOT EXISTS amount_paid    NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)   NOT NULL DEFAULT 'unpaid';

-- Add CHECK constraint idempotently
DO $$ BEGIN
  ALTER TABLE sales ADD CONSTRAINT chk_sales_payment_status
    CHECK (payment_status IN ('unpaid','partial','paid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 2. quick_sales ────────────────────────────────────────────────────
ALTER TABLE quick_sales
  ADD COLUMN IF NOT EXISTS amount_paid    NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)   NOT NULL DEFAULT 'unpaid';

DO $$ BEGIN
  ALTER TABLE quick_sales ADD CONSTRAINT chk_quick_sales_payment_status
    CHECK (payment_status IN ('unpaid','partial','paid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 3. purchases ─────────────────────────────────────────────────────
ALTER TABLE purchases
  ADD COLUMN IF NOT EXISTS amount_paid    NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)   NOT NULL DEFAULT 'unpaid';

DO $$ BEGIN
  ALTER TABLE purchases ADD CONSTRAINT chk_purchases_payment_status
    CHECK (payment_status IN ('unpaid','partial','paid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 4. quick_purchases ───────────────────────────────────────────────
ALTER TABLE quick_purchases
  ADD COLUMN IF NOT EXISTS amount_paid    NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20)   NOT NULL DEFAULT 'unpaid';

DO $$ BEGIN
  ALTER TABLE quick_purchases ADD CONSTRAINT chk_quick_purchases_payment_status
    CHECK (payment_status IN ('unpaid','partial','paid'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 5. sale_payments ledger ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS sale_payments (
  payment_id   SERIAL PRIMARY KEY,
  sale_id      INT          NOT NULL REFERENCES sales(sale_id) ON DELETE CASCADE,
  amount       NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method       VARCHAR(20)  NOT NULL DEFAULT 'cash'
               CHECK (method IN ('cash','bank','mobile','other')),
  reference    VARCHAR(100),
  paid_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by  INT          REFERENCES users(user_id)
);

CREATE INDEX IF NOT EXISTS idx_sale_payments_sale ON sale_payments(sale_id);

-- ── 6. purchase_payments ledger ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase_payments (
  payment_id   SERIAL PRIMARY KEY,
  purchase_id  INT          NOT NULL REFERENCES purchases(purchase_id) ON DELETE CASCADE,
  amount       NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method       VARCHAR(20)  NOT NULL DEFAULT 'cash'
               CHECK (method IN ('cash','bank','mobile','other')),
  reference    VARCHAR(100),
  paid_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_by  INT          REFERENCES users(user_id)
);

CREATE INDEX IF NOT EXISTS idx_purchase_payments_purchase ON purchase_payments(purchase_id);

-- ── 7. Grants ────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON sale_payments     TO beverage_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON purchase_payments TO beverage_user;
GRANT USAGE, SELECT ON SEQUENCE sale_payments_payment_id_seq     TO beverage_user;
GRANT USAGE, SELECT ON SEQUENCE purchase_payments_payment_id_seq TO beverage_user;

-- ── 8. Back-fill: treat all existing rows as fully paid ──────────────

-- sales: amount_paid = total (the payments table still holds the detailed audit)
UPDATE sales
SET
  amount_paid    = total,
  payment_status = 'paid'
WHERE payment_status = 'unpaid';

-- quick_sales: amount_paid = grand_total
UPDATE quick_sales
SET
  amount_paid    = grand_total,
  payment_status = 'paid'
WHERE payment_status = 'unpaid';

-- purchases: amount_paid = total_cost
UPDATE purchases
SET
  amount_paid    = total_cost,
  payment_status = 'paid'
WHERE payment_status = 'unpaid';

-- quick_purchases: amount_paid = total
UPDATE quick_purchases
SET
  amount_paid    = (SELECT qp2.quantity_crate * qp2.price FROM quick_purchases qp2 WHERE qp2.quick_purchase_id = quick_purchases.quick_purchase_id),
  payment_status = 'paid'
WHERE payment_status = 'unpaid';

-- ── 9. Seed sale_payments from existing payments rows ────────────────
-- Only insert where no row exists yet for that sale_id, to stay idempotent.
INSERT INTO sale_payments (sale_id, amount, method, reference, paid_at, recorded_by)
SELECT p.sale_id,
       p.amount,
       CASE p.method
         WHEN 'chapa' THEN 'other'
         ELSE p.method
       END,
       p.reference,
       p.created_at,
       p.received_by
FROM payments p
WHERE NOT EXISTS (
  SELECT 1 FROM sale_payments sp WHERE sp.sale_id = p.sale_id
);

-- ── Done ─────────────────────────────────────────────────────────────
