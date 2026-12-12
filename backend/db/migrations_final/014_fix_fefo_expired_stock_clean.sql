BEGIN;

-- Migration 014: Fix FEFO to Exclude Expired Stock
-- Purpose: Prevent fn_allocate_fefo from allocating expired batches

CREATE OR REPLACE FUNCTION fn_allocate_fefo(
  p_sale_item_id INTEGER,
  p_product_id INTEGER,
  p_quantity INTEGER
) RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  remaining INTEGER := p_quantity;
  batch RECORD;
BEGIN
  FOR batch IN
    SELECT batch_id, quantity_on_hand, unit_cost
    FROM stock_batches
    WHERE product_id = p_product_id 
      AND quantity_on_hand > 0
      AND expiry_date >= CURRENT_DATE
    ORDER BY expiry_date ASC, batch_id ASC
    FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;

    DECLARE
      take INTEGER := LEAST(remaining, batch.quantity_on_hand);
    BEGIN
      UPDATE stock_batches
      SET quantity_on_hand = quantity_on_hand - take
      WHERE batch_id = batch.batch_id;

      INSERT INTO sale_allocations (sale_item_id, batch_id, product_id, quantity, unit_cost)
      VALUES (p_sale_item_id, batch.batch_id, p_product_id, take, batch.unit_cost);

      INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type)
      VALUES (batch.batch_id, p_product_id, 'sale', -take, p_sale_item_id, 'sale_item');

      remaining := remaining - take;
    END;
  END LOOP;

  IF remaining > 0 THEN
    RAISE EXCEPTION 'Insufficient stock for product %: need % more crates', p_product_id, remaining;
  END IF;
END;
$$;

INSERT INTO _migrations (name) VALUES ('014_fix_fefo_expired_stock_clean.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
