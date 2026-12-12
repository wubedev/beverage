BEGIN;

-- Migration 004: Database functions
-- Phase 2: Database

-- ═══════════════════════════════════════════════════════════════════
-- FEFO STOCK ALLOCATION
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION fn_allocate_fefo(
  p_sale_item_id INTEGER,
  p_product_id INTEGER,
  p_quantity INTEGER
)
RETURNS VOID AS $$
DECLARE
  remaining INTEGER := p_quantity;
  batch RECORD;
BEGIN
  FOR batch IN
    SELECT batch_id, quantity_on_hand, unit_cost
    FROM stock_batches
    WHERE product_id = p_product_id AND quantity_on_hand > 0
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
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- COMPLETE SALE
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION complete_sale(p_sale_id INTEGER)
RETURNS VOID AS $$
DECLARE
  sale RECORD;
  item RECORD;
BEGIN
  SELECT * INTO sale FROM sales WHERE sale_id = p_sale_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale % not found', p_sale_id;
  END IF;

  IF sale.status != 'pending' THEN
    RAISE EXCEPTION 'Sale % is not pending (status: %)', p_sale_id, sale.status;
  END IF;

  -- Allocate stock FEFO for each line
  FOR item IN
    SELECT item_id, product_id, quantity FROM sale_items WHERE sale_id = p_sale_id
  LOOP
    PERFORM fn_allocate_fefo(item.item_id, item.product_id, item.quantity);
  END LOOP;

  -- Mark sale as completed
  UPDATE sales SET status = 'completed' WHERE sale_id = p_sale_id;

  -- Write audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (
    sale.sold_by,
    'COMPLETE_SALE',
    'sales',
    p_sale_id,
    jsonb_build_object('total', sale.total, 'retailer_id', sale.retailer_id)
  );
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- VOID SALE
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION void_sale(
  p_sale_id INTEGER,
  p_reason TEXT,
  p_voided_by INTEGER
)
RETURNS VOID AS $$
DECLARE
  sale RECORD;
  alloc RECORD;
BEGIN
  SELECT * INTO sale FROM sales WHERE sale_id = p_sale_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale % not found', p_sale_id;
  END IF;

  IF sale.status = 'voided' THEN
    RAISE EXCEPTION 'Sale % is already voided', p_sale_id;
  END IF;

  -- Restore stock from allocations
  FOR alloc IN
    SELECT sa.batch_id, sa.product_id, sa.quantity
    FROM sale_allocations sa
    JOIN sale_items si ON si.item_id = sa.sale_item_id
    WHERE si.sale_id = p_sale_id
  LOOP
    UPDATE stock_batches
    SET quantity_on_hand = quantity_on_hand + alloc.quantity
    WHERE batch_id = alloc.batch_id;

    INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
    VALUES (alloc.batch_id, alloc.product_id, 'void_sale', alloc.quantity, p_sale_id, 'sale', p_voided_by);
  END LOOP;

  -- Mark as voided
  UPDATE sales
  SET status = 'voided',
      void_reason = p_reason,
      voided_by = p_voided_by,
      voided_at = NOW()
  WHERE sale_id = p_sale_id;

  -- Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_voided_by, 'VOID_SALE', 'sales', p_sale_id,
    jsonb_build_object('reason', p_reason, 'total', sale.total));
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- VOID PURCHASE
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION void_purchase(
  p_purchase_id INTEGER,
  p_reason TEXT,
  p_voided_by INTEGER
)
RETURNS VOID AS $$
DECLARE
  purchase RECORD;
  batch RECORD;
BEGIN
  SELECT * INTO purchase FROM purchases WHERE purchase_id = p_purchase_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase % not found', p_purchase_id;
  END IF;

  IF purchase.status = 'voided' THEN
    RAISE EXCEPTION 'Purchase % is already voided', p_purchase_id;
  END IF;

  -- Check that all batch stock is still available (nothing sold)
  FOR batch IN
    SELECT sb.batch_id, sb.quantity_on_hand, sb.quantity_received, sb.product_id
    FROM stock_batches sb
    JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
    WHERE pi.purchase_id = p_purchase_id
  LOOP
    IF batch.quantity_on_hand != batch.quantity_received THEN
      RAISE EXCEPTION 'Cannot void: batch % has been partially used (% of % remaining)',
        batch.batch_id, batch.quantity_on_hand, batch.quantity_received;
    END IF;

    UPDATE stock_batches SET quantity_on_hand = 0 WHERE batch_id = batch.batch_id;

    INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
    VALUES (batch.batch_id, batch.product_id, 'void_purchase', -batch.quantity_received, p_purchase_id, 'purchase', p_voided_by);
  END LOOP;

  UPDATE purchases
  SET status = 'voided',
      void_reason = p_reason,
      voided_by = p_voided_by,
      voided_at = NOW()
  WHERE purchase_id = p_purchase_id;

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_voided_by, 'VOID_PURCHASE', 'purchases', p_purchase_id,
    jsonb_build_object('reason', p_reason, 'total_cost', purchase.total_cost));
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- APPROVE DAMAGE
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION approve_damage(
  p_damage_id INTEGER,
  p_approved_by INTEGER
)
RETURNS VOID AS $$
DECLARE
  dmg RECORD;
BEGIN
  SELECT * INTO dmg FROM damage_reports WHERE damage_id = p_damage_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Damage report % not found', p_damage_id;
  END IF;

  IF dmg.status != 'pending' THEN
    RAISE EXCEPTION 'Damage report % is not pending (status: %)', p_damage_id, dmg.status;
  END IF;

  -- Check batch has enough stock
  IF (SELECT quantity_on_hand FROM stock_batches WHERE batch_id = dmg.batch_id) < dmg.quantity THEN
    RAISE EXCEPTION 'Insufficient stock in batch % for damage of %', dmg.batch_id, dmg.quantity;
  END IF;

  -- Deduct stock
  UPDATE stock_batches
  SET quantity_on_hand = quantity_on_hand - dmg.quantity
  WHERE batch_id = dmg.batch_id;

  -- Record movement
  INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
  VALUES (dmg.batch_id, dmg.product_id, 'damage', -dmg.quantity, p_damage_id, 'damage_report', p_approved_by);

  -- Update report
  UPDATE damage_reports
  SET status = 'approved',
      approved_by = p_approved_by,
      approved_at = NOW()
  WHERE damage_id = p_damage_id;

  -- Audit
  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_approved_by, 'APPROVE_DAMAGE', 'damage_reports', p_damage_id,
    jsonb_build_object('batch_id', dmg.batch_id, 'quantity', dmg.quantity));
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- RESERVE / RELEASE STOCK (Online)
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION reserve_stock(
  p_product_id INTEGER,
  p_quantity INTEGER,
  p_retailer_id INTEGER
)
RETURNS INTEGER AS $$
DECLARE
  available INTEGER;
  res_id INTEGER;
BEGIN
  SELECT COALESCE(SUM(quantity_on_hand), 0) INTO available
  FROM stock_batches WHERE product_id = p_product_id;

  -- Subtract existing active reservations
  available := available - COALESCE((
    SELECT SUM(quantity) FROM stock_reservations
    WHERE product_id = p_product_id AND status = 'active'
  ), 0);

  IF available < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock: only % available for product %', available, p_product_id;
  END IF;

  INSERT INTO stock_reservations (product_id, quantity, retailer_id, expires_at)
  VALUES (p_product_id, p_quantity, p_retailer_id, NOW() + INTERVAL '30 minutes')
  RETURNING reservation_id INTO res_id;

  RETURN res_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION release_expired_reservations()
RETURNS INTEGER AS $$
DECLARE
  released INTEGER;
BEGIN
  UPDATE stock_reservations
  SET status = 'expired'
  WHERE status = 'active' AND expires_at < NOW();

  GET DIAGNOSTICS released = ROW_COUNT;
  RETURN released;
END;
$$ LANGUAGE plpgsql;

-- ═══════════════════════════════════════════════════════════════════
-- CLOSE MONTH
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION close_month(
  p_month DATE,
  p_closed_by INTEGER
)
RETURNS VOID AS $$
DECLARE
  m_start DATE := DATE_TRUNC('month', p_month)::DATE;
  m_end DATE := (DATE_TRUNC('month', p_month) + INTERVAL '1 month')::DATE;
  v_revenue NUMERIC(14,2);
  v_cogs NUMERIC(14,2);
  v_gross NUMERIC(14,2);
  v_expenses NUMERIC(14,2);
  v_damage_loss NUMERIC(14,2);
  v_net NUMERIC(14,2);
  v_cash_in NUMERIC(14,2);
  v_cash_out NUMERIC(14,2);
  v_cash_flow NUMERIC(14,2);
  v_inventory NUMERIC(14,2);
BEGIN
  -- Check if already closed
  IF EXISTS (SELECT 1 FROM monthly_snapshots WHERE month = m_start) THEN
    RAISE EXCEPTION 'Month % is already closed', m_start;
  END IF;

  -- Revenue (subtotal of completed sales, no delivery fee)
  SELECT COALESCE(SUM(subtotal), 0) INTO v_revenue
  FROM sales WHERE status = 'completed'
    AND created_at >= m_start AND created_at < m_end;

  -- Cost of goods sold
  SELECT COALESCE(SUM(sa.quantity * sa.unit_cost), 0) INTO v_cogs
  FROM sale_allocations sa
  JOIN sale_items si ON si.item_id = sa.sale_item_id
  JOIN sales s ON s.sale_id = si.sale_id
  WHERE s.status = 'completed'
    AND s.created_at >= m_start AND s.created_at < m_end;

  v_gross := v_revenue - v_cogs;

  -- Expenses
  SELECT COALESCE(SUM(amount), 0) INTO v_expenses
  FROM expenses
  WHERE expense_date >= m_start AND expense_date < m_end;

  -- Damage loss
  SELECT COALESCE(SUM(sb.unit_cost * d.quantity), 0) INTO v_damage_loss
  FROM damage_reports d
  JOIN stock_batches sb ON sb.batch_id = d.batch_id
  WHERE d.status = 'approved'
    AND d.approved_at >= m_start AND d.approved_at < m_end;

  v_net := v_gross - v_expenses - v_damage_loss;

  -- Cash in (customer payments)
  SELECT COALESCE(SUM(amount), 0) INTO v_cash_in
  FROM payments
  WHERE created_at >= m_start AND created_at < m_end;

  -- Cash out (supplier payments + expenses + withdrawals)
  SELECT COALESCE(SUM(amount), 0) INTO v_cash_out
  FROM (
    SELECT amount FROM supplier_payments WHERE created_at >= m_start AND created_at < m_end
    UNION ALL
    SELECT amount FROM expenses WHERE expense_date >= m_start AND expense_date < m_end
    UNION ALL
    SELECT amount FROM owner_withdrawals WHERE withdrawal_date >= m_start AND withdrawal_date < m_end
  ) combined;

  v_cash_flow := v_cash_in - v_cash_out;

  -- Inventory value
  SELECT COALESCE(SUM(quantity_on_hand * unit_cost), 0) INTO v_inventory
  FROM stock_batches;

  INSERT INTO monthly_snapshots (
    month, revenue, cost_of_goods, gross_profit, expenses, damage_loss,
    net_profit, cash_in, cash_out, cash_flow, inventory_value, closed_by
  ) VALUES (
    m_start, v_revenue, v_cogs, v_gross, v_expenses, v_damage_loss,
    v_net, v_cash_in, v_cash_out, v_cash_flow, v_inventory, p_closed_by
  );

  INSERT INTO audit_log (user_id, action, entity, entity_id, details)
  VALUES (p_closed_by, 'CLOSE_MONTH', 'monthly_snapshots', currval('monthly_snapshots_snapshot_id_seq'),
    jsonb_build_object('month', m_start, 'net_profit', v_net, 'cash_flow', v_cash_flow));
END;
$$ LANGUAGE plpgsql;

INSERT INTO _migrations (name) VALUES ('004_functions.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
