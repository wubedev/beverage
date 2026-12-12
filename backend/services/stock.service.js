'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function getStockByProduct() {
  const { rows } = await query('SELECT * FROM v_stock_by_product ORDER BY product_name');
  return rows;
}

async function getStockByBatch({ product_id } = {}) {
  const hasExt = await checkDamageExt();
  let sql = `
    SELECT 
      sb.batch_id,
      sb.product_id,
      p.name AS product_name,
      p.size,
      p.container,
      c.name AS category_name,
      c.category_unit AS unit,
      b.name AS brand_name,
      pi.item_id AS purchase_item_id,
      pu.purchase_id,
      'PO-' || pu.purchase_id::text AS purchase_reference,
      pu.created_at AS purchase_date,
      s.supplier_id,
      s.name AS supplier_name,
      s.phone AS supplier_phone,
      sb.quantity_received,
      sb.quantity_on_hand,
      sb.unit_cost,
      (sb.quantity_on_hand * sb.unit_cost)::numeric(12,2) AS batch_value,
      sb.expiry_date,
      (sb.expiry_date - CURRENT_DATE)::integer AS days_to_expiry,
      sb.stock_unit,
      sb.created_at,
      ${hasExt ? 'COALESCE(sb.loose_units, 0)' : '0'} AS loose_units,
      ${hasExt ? 'p.pieces_per_unit' : 'NULL::integer'} AS pieces_per_unit,
      COALESCE(dmg.approved_damaged, 0) AS approved_damaged_qty,
      (sb.quantity_received - sb.quantity_on_hand - COALESCE(dmg.approved_damaged, 0)) AS sold_qty
    FROM stock_batches sb
    JOIN products p ON p.product_id = sb.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    LEFT JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
    LEFT JOIN purchases pu ON pu.purchase_id = pi.purchase_id
    LEFT JOIN suppliers s ON s.supplier_id = pu.supplier_id
    LEFT JOIN (
      SELECT batch_id, SUM(quantity) AS approved_damaged
      FROM damage_reports
      WHERE status = 'approved'
      GROUP BY batch_id
    ) dmg ON dmg.batch_id = sb.batch_id
    WHERE 1=1
  `;
  const params = [];
  let idx = 1;
  if (product_id !== undefined && !isNaN(product_id)) {
    sql += ` AND sb.product_id = $${idx++}`;
    params.push(product_id);
  }
  sql += ' ORDER BY sb.expiry_date ASC, sb.created_at ASC';
  const { rows } = await query(sql, params);
  return rows.map(r => ({
    ...r,
    quantity_received: Number(r.quantity_received || 0),
    quantity_on_hand: Number(r.quantity_on_hand || 0),
    loose_units: Number(r.loose_units || 0),
    unit_cost: Number(r.unit_cost || 0),
    batch_value: Number(r.batch_value || 0),
    pieces_per_unit: r.pieces_per_unit ? Number(r.pieces_per_unit) : null,
    approved_damaged_qty: Number(r.approved_damaged_qty || 0),
    sold_qty: Number(r.sold_qty || 0),
  }));
}

async function getExpiringBatches({ days = 60 } = {}) {
  const sql = `
    SELECT
      sb.batch_id,
      sb.product_id,
      p.name AS product_name,
      p.size,
      p.container,
      c.name AS category_name,
      c.category_unit AS unit,
      b.name AS brand_name,
      sb.quantity_on_hand,
      sb.stock_unit,
      sb.expiry_date,
      (sb.expiry_date - CURRENT_DATE)::integer AS days_until_expiry,
      s.name AS supplier_name,
      s.phone AS supplier_phone,
      'PO-' || pu.purchase_id::text AS purchase_reference,
      pi.item_id AS purchase_item_id
    FROM stock_batches sb
    JOIN products p ON p.product_id = sb.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    LEFT JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
    LEFT JOIN purchases pu ON pu.purchase_id = pi.purchase_id
    LEFT JOIN suppliers s ON s.supplier_id = pu.supplier_id
    WHERE sb.quantity_on_hand > 0
      AND sb.expiry_date <= CURRENT_DATE + ($1 || ' days')::interval
    ORDER BY sb.expiry_date ASC
  `;
  const { rows } = await query(sql, [days]);
  return rows;
}

async function getLowStock() {
  const { rows } = await query('SELECT * FROM v_low_stock ORDER BY product_name');
  return rows;
}

async function getStockConsistency() {
  const { rows } = await query('SELECT * FROM v_stock_consistency');
  return rows;
}

async function getStockMovements({ product_id, batch_id, movement_type, from_date, to_date, user_id, limit: lim = 500 } = {}) {
  let sql = `
    SELECT
      sm.movement_id,
      sm.batch_id,
      sm.product_id,
      p.name AS product_name,
      c.name AS category_name,
      sm.movement_type,
      sm.quantity,
      sm.unit,
      sm.reference_id,
      sm.reference_type,
      sm.created_by,
      u.full_name AS created_by_name,
      sm.created_at
    FROM stock_movements sm
    JOIN products p ON p.product_id = sm.product_id
    JOIN categories c ON c.category_id = p.category_id
    LEFT JOIN users u ON u.user_id = sm.created_by
    WHERE 1=1
  `;
  const params = [];
  let idx = 1;

  if (product_id !== undefined) { sql += ` AND sm.product_id = $${idx++}`; params.push(product_id); }
  if (batch_id !== undefined) { sql += ` AND sm.batch_id = $${idx++}`; params.push(batch_id); }
  if (movement_type) { sql += ` AND sm.movement_type = $${idx++}`; params.push(movement_type); }
  if (from_date) { sql += ` AND sm.created_at >= $${idx++}`; params.push(from_date); }
  if (to_date) { sql += ` AND sm.created_at < $${idx++} + interval '1 day'`; params.push(to_date); }
  if (user_id !== undefined) { sql += ` AND sm.created_by = $${idx++}`; params.push(user_id); }

  sql += ` ORDER BY sm.created_at DESC LIMIT $${idx++}`;
  params.push(lim);

  const { rows } = await query(sql, params);
  return rows;
}

// ── Stock KPI Summary ────────────────────────────────────────────────

async function getStockKpis() {
  const sql = `
    SELECT
      -- Total available sellable stock by category (non-expired batches only)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand)
        FROM stock_batches sb
        WHERE sb.quantity_on_hand > 0 AND sb.expiry_date >= CURRENT_DATE
      ), 0)::integer AS total_sellable_units,

      -- Inventory cost value (non-expired on-hand only)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand * sb.unit_cost)
        FROM stock_batches sb
        WHERE sb.quantity_on_hand > 0 AND sb.expiry_date >= CURRENT_DATE
      ), 0)::numeric(14,2) AS sellable_inventory_value,

      -- Total inventory value (all on-hand including expired)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand * sb.unit_cost)
        FROM stock_batches sb
        WHERE sb.quantity_on_hand > 0
      ), 0)::numeric(14,2) AS total_inventory_value,

      -- Active product variants count
      (SELECT COUNT(*) FROM products WHERE is_active = true AND active = true)::integer AS active_products,

      -- Low stock count
      (SELECT COUNT(*) FROM v_low_stock)::integer AS low_stock_count,

      -- Out of stock active products
      (SELECT COUNT(*)
       FROM products p
       WHERE p.is_active = true AND p.active = true
         AND COALESCE((
           SELECT SUM(sb.quantity_on_hand)
           FROM stock_batches sb
           WHERE sb.product_id = p.product_id
             AND sb.quantity_on_hand > 0
             AND sb.expiry_date >= CURRENT_DATE
         ), 0) = 0
      )::integer AS out_of_stock_count,

      -- Near expiry batches (within 60 days)
      (SELECT COUNT(*)
       FROM stock_batches
       WHERE quantity_on_hand > 0
         AND expiry_date > CURRENT_DATE
         AND expiry_date <= CURRENT_DATE + INTERVAL '60 days'
      )::integer AS near_expiry_batches,

      -- Expired batches still with stock
      (SELECT COUNT(*)
       FROM stock_batches
       WHERE quantity_on_hand > 0
         AND expiry_date < CURRENT_DATE
      )::integer AS expired_batches_with_stock,

      -- Pending damage reports
      (SELECT COUNT(*) FROM damage_reports WHERE status = 'pending')::integer AS pending_damage_reports,

      -- Approved damaged total quantity
      COALESCE((
        SELECT SUM(quantity)
        FROM damage_reports
        WHERE status = 'approved'
      ), 0)::integer AS total_approved_damaged,

      -- Soft Drinks (Crates) on hand (non-expired)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand)
        FROM stock_batches sb
        JOIN products p ON p.product_id = sb.product_id
        JOIN categories c ON c.category_id = p.category_id
        WHERE c.name = 'Soft Drinks'
          AND sb.quantity_on_hand > 0
          AND sb.expiry_date >= CURRENT_DATE
      ), 0)::integer AS soft_drinks_crates,

      -- Water (Dozens) on hand (non-expired)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand)
        FROM stock_batches sb
        JOIN products p ON p.product_id = sb.product_id
        JOIN categories c ON c.category_id = p.category_id
        WHERE c.name = 'Water'
          AND sb.quantity_on_hand > 0
          AND sb.expiry_date >= CURRENT_DATE
      ), 0)::integer AS water_dozens,

      -- Juice (Dozens) on hand (non-expired)
      COALESCE((
        SELECT SUM(sb.quantity_on_hand)
        FROM stock_batches sb
        JOIN products p ON p.product_id = sb.product_id
        JOIN categories c ON c.category_id = p.category_id
        WHERE c.name = 'Juice'
          AND sb.quantity_on_hand > 0
          AND sb.expiry_date >= CURRENT_DATE
      ), 0)::integer AS juice_dozens
  `;
  const { rows } = await query(sql);
  return rows[0] || {};
}

// ── Damage Reports & Packaging Conversions ──────────────────────────

let hasDamageExtPromise = null;
async function checkDamageExt() {
  if (hasDamageExtPromise) return hasDamageExtPromise;
  hasDamageExtPromise = (async () => {
    try {
      const { rows } = await query(`
        SELECT column_name FROM information_schema.columns 
        WHERE table_name = 'damage_reports' AND column_name = 'damage_unit'
      `);
      return rows.length > 0;
    } catch {
      return false;
    }
  })();
  return hasDamageExtPromise;
}

async function getDamageSummary() {
  const hasExt = await checkDamageExt();
  const lossCol = hasExt ? 'COALESCE(d.damage_value, sb.unit_cost * d.quantity)' : '(sb.unit_cost * d.quantity)';
  
  // Check if loose_units exists on stock_batches
  let hasLooseUnits = false;
  try {
    const { rows } = await query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'stock_batches' AND column_name = 'loose_units'
    `);
    hasLooseUnits = rows.length > 0;
  } catch (_err) {
    hasLooseUnits = false;
  }

  const sql = `
    SELECT
      COUNT(*)::integer AS total_reports,
      COUNT(*) FILTER (WHERE d.status = 'pending')::integer AS pending_reports,
      COUNT(*) FILTER (WHERE d.status = 'approved')::integer AS approved_reports,
      COUNT(*) FILTER (WHERE d.status = 'rejected')::integer AS rejected_reports,
      COALESCE(SUM(${lossCol}) FILTER (WHERE d.status = 'approved'), 0)::numeric(12,2) AS total_approved_loss,
      COALESCE(SUM(${lossCol}) FILTER (WHERE d.status = 'pending'), 0)::numeric(12,2) AS pending_estimated_loss,
      ${hasLooseUnits ? 'COALESCE((SELECT SUM(COALESCE(loose_units, 0)) FROM stock_batches WHERE loose_units > 0), 0)::integer' : '0'} AS total_loose_bottles
    FROM damage_reports d
    JOIN stock_batches sb ON sb.batch_id = d.batch_id
  `;
  const { rows } = await query(sql);
  const r = rows[0] || {};
  return {
    total_reports: Number(r.total_reports || 0),
    pending_reports: Number(r.pending_reports || 0),
    approved_reports: Number(r.approved_reports || 0),
    rejected_reports: Number(r.rejected_reports || 0),
    total_approved_loss: Number(r.total_approved_loss || 0),
    pending_estimated_loss: Number(r.pending_estimated_loss || 0),
    total_loose_bottles: Number(r.total_loose_bottles || 0),
  };
}

async function listDamageReports({ status: s, category_id, product_id, from, to, search, limit = 50, offset = 0 } = {}) {
  const hasExt = await checkDamageExt();

  let sql = `
    SELECT
      d.damage_id,
      d.batch_id,
      d.product_id,
      p.name AS product_name,
      p.size,
      p.container,
      c.category_id,
      c.name AS category_name,
      c.category_unit,
      b.name AS brand_name,
      d.quantity,
      d.reason,
      d.status,
      d.reported_by,
      u1.full_name AS reported_by_name,
      d.approved_by,
      u2.full_name AS approved_by_name,
      d.approved_at,
      d.created_at,
      sb.unit_cost,
      sb.stock_unit AS batch_stock_unit,
      sb.quantity_on_hand AS batch_quantity_on_hand,
      sb.expiry_date AS batch_expiry_date,
      sb.created_at AS batch_received_date,
      ${hasExt ? 'COALESCE(sb.loose_units, 0)' : '0'} AS batch_loose_units,
      ${hasExt ? 'COALESCE(d.damage_unit, sb.stock_unit)' : 'COALESCE(sb.stock_unit, \'package\')'} AS damage_unit,
      ${hasExt ? 'COALESCE(d.package_equivalent, d.quantity::numeric)' : 'd.quantity::numeric'}::numeric(12,4) AS package_equivalent,
      ${hasExt ? 'COALESCE(d.damage_value, (sb.unit_cost * d.quantity))' : '(sb.unit_cost * d.quantity)'}::numeric(12,2) AS damage_value,
      ${hasExt ? 'd.description' : 'NULL::text'} AS description,
      ${hasExt ? 'd.rejection_reason' : 'NULL::text'} AS rejection_reason,
      ${hasExt ? 'd.evidence_url' : 'NULL::text'} AS evidence_url,
      ${hasExt ? 'p.pieces_per_unit' : 'NULL::integer'} AS pieces_per_unit,
      'PO-' || pu.purchase_id::text AS purchase_reference,
      pu.purchase_id,
      pu.created_at AS purchase_date,
      s.supplier_id,
      s.name AS supplier_name,
      s.phone AS supplier_phone
    FROM damage_reports d
    JOIN products p ON p.product_id = d.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    JOIN stock_batches sb ON sb.batch_id = d.batch_id
    JOIN users u1 ON u1.user_id = d.reported_by
    LEFT JOIN users u2 ON u2.user_id = d.approved_by
    LEFT JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
    LEFT JOIN purchases pu ON pu.purchase_id = pi.purchase_id
    LEFT JOIN suppliers s ON s.supplier_id = pu.supplier_id
    WHERE 1=1
  `;
  const params = [];
  let idx = 1;

  if (s && s !== 'all' && s !== 'undefined') {
    sql += ` AND LOWER(d.status) = LOWER($${idx++})`;
    params.push(s.toLowerCase());
  }
  if (category_id && !isNaN(category_id)) {
    sql += ` AND c.category_id = $${idx++}`;
    params.push(parseInt(category_id, 10));
  }
  if (product_id && !isNaN(product_id)) {
    sql += ` AND d.product_id = $${idx++}`;
    params.push(parseInt(product_id, 10));
  }
  if (from && from !== 'undefined' && String(from).trim()) {
    sql += ` AND d.created_at >= $${idx++}::timestamptz`;
    params.push(`${String(from).trim()}T00:00:00+03:00`);
  }
  if (to && to !== 'undefined' && String(to).trim()) {
    sql += ` AND d.created_at <= $${idx++}::timestamptz`;
    params.push(`${String(to).trim()}T23:59:59.999+03:00`);
  }
  if (search && search !== 'undefined' && String(search).trim()) {
    const descClause = hasExt ? ` OR d.description ILIKE $${idx}` : '';
    sql += ` AND (p.name ILIKE $${idx} OR b.name ILIKE $${idx} OR d.reason ILIKE $${idx}${descClause} OR s.name ILIKE $${idx} OR ('PO-' || pu.purchase_id::text) ILIKE $${idx})`;
    params.push(`%${String(search).trim()}%`);
    idx++;
  }

  sql += ` ORDER BY d.created_at DESC LIMIT $${idx++} OFFSET $${idx++}`;
  params.push(limit, offset);

  const { rows } = await query(sql, params);
  return rows.map(r => ({
    ...r,
    quantity: Number(r.quantity),
    package_equivalent: Number(r.package_equivalent),
    damage_value: Number(r.damage_value),
    unit_cost: Number(r.unit_cost),
    batch_quantity_on_hand: Number(r.batch_quantity_on_hand),
    batch_loose_units: Number(r.batch_loose_units),
    pieces_per_unit: r.pieces_per_unit ? Number(r.pieces_per_unit) : null,
  }));
}

async function createDamageReport({ batch_id, product_id, damage_unit = 'package', quantity, reason = null, description = null, evidence_url = null }, userId) {
  const hasExt = await checkDamageExt();
  
  const { rows: batchRows } = await query(`
    SELECT sb.batch_id, sb.product_id, sb.quantity_on_hand, sb.stock_unit, sb.unit_cost,
           p.name AS product_name, p.is_active,
           c.name AS category_name, c.category_unit
           ${hasExt ? ', COALESCE(sb.loose_units, 0) AS loose_units, p.pieces_per_unit' : ''}
    FROM stock_batches sb
    JOIN products p ON p.product_id = sb.product_id
    JOIN categories c ON c.category_id = p.category_id
    WHERE sb.batch_id = $1
  `, [batch_id]);

  if (batchRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Batch not found');
  const b = batchRows[0];
  if (b.product_id !== product_id) {
    throw new AppError(400, 'BAD_INPUT', 'Selected batch does not belong to the selected product');
  }

  const categoryPkgUnit = b.category_unit || b.stock_unit;
  const isBottle = String(damage_unit).toLowerCase() === 'bottle';

  // Category unit verification
  if (!isBottle && damage_unit !== categoryPkgUnit && damage_unit !== 'package') {
    throw new AppError(400, 'BAD_INPUT', `Invalid unit '${damage_unit}' for ${b.category_name}. Allowed units are ${categoryPkgUnit} or Bottle.`);
  }

  let packageEquivalent = quantity;
  let estimatedLoss = Number(b.unit_cost) * quantity;
  const piecesPerUnit = b.pieces_per_unit;
  const looseUnits = Number(b.loose_units || 0);

  if (isBottle) {
    if (!piecesPerUnit || piecesPerUnit <= 0) {
      throw new AppError(400, 'BAD_INPUT', `Product '${b.product_name}' has no verified packaging conversion. Bottle-level damage entry is disabled for this product. Please configure bottles per ${categoryPkgUnit} first.`);
    }
    const totalBottlesAvailable = (b.quantity_on_hand * piecesPerUnit) + looseUnits;
    if (quantity > totalBottlesAvailable) {
      throw new AppError(400, 'BAD_INPUT', `Damage quantity (${quantity} bottles) exceeds total available stock in batch (${totalBottlesAvailable} bottles = ${b.quantity_on_hand} ${categoryPkgUnit}s + ${looseUnits} loose).`);
    }
    packageEquivalent = Number((quantity / piecesPerUnit).toFixed(4));
    estimatedLoss = Number(((b.unit_cost / piecesPerUnit) * quantity).toFixed(2));
  } else {
    if (quantity > b.quantity_on_hand) {
      throw new AppError(400, 'BAD_INPUT', `Damage quantity (${quantity} ${categoryPkgUnit}) exceeds available complete packages in batch (${b.quantity_on_hand} ${categoryPkgUnit}).`);
    }
    estimatedLoss = Number((b.unit_cost * quantity).toFixed(2));
  }

  const reportReason = (reason && String(reason).trim()) ? String(reason).trim() : null;
  const fallbackReason = reportReason || 'Unspecified';

  let insertSql = '';
  let params = [];
  if (hasExt) {
    insertSql = `
      INSERT INTO damage_reports (
        batch_id, product_id, quantity, damage_unit, package_equivalent, damage_value,
        reason, description, evidence_url, reported_by, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
      RETURNING *
    `;
    params = [
      batch_id, product_id, quantity, isBottle ? 'Bottle' : categoryPkgUnit,
      packageEquivalent, estimatedLoss, reportReason, description || null, evidence_url || null, userId
    ];
  } else {
    insertSql = `
      INSERT INTO damage_reports (batch_id, product_id, quantity, reason, reported_by, status)
      VALUES ($1, $2, $3, $4, $5, 'pending')
      RETURNING *
    `;
    params = [batch_id, product_id, quantity, fallbackReason, userId];
  }

  const { rows } = await query(insertSql, params);
  const rep = rows[0];

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'CREATE_DAMAGE_REPORT', 'damage_reports', $2, $3)`,
    [userId, rep.damage_id, JSON.stringify({ batch_id, product_id, quantity, damage_unit: isBottle ? 'Bottle' : categoryPkgUnit, estimatedLoss })]
  );

  return rep;
}

async function approveDamage(damageId, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT approve_damage($1, $2)', [damageId, userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function rejectDamage(damageId, rejectionReason, userId) {
  if (!rejectionReason || !rejectionReason.trim()) {
    throw new AppError(400, 'BAD_INPUT', 'Rejection reason is required');
  }
  const hasExt = await checkDamageExt();
  let sql = '';
  let params = [];
  if (hasExt) {
    sql = `
      UPDATE damage_reports 
      SET status = 'rejected', approved_by = $2, approved_at = NOW(), rejection_reason = $3
      WHERE damage_id = $1 AND status = 'pending'
      RETURNING *
    `;
    params = [damageId, userId, rejectionReason.trim()];
  } else {
    sql = `
      UPDATE damage_reports 
      SET status = 'rejected', approved_by = $2, approved_at = NOW()
      WHERE damage_id = $1 AND status = 'pending'
      RETURNING *
    `;
    params = [damageId, userId];
  }

  const { rows } = await query(sql, params);
  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Damage report not found or already processed (not pending)');
  }

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'REJECT_DAMAGE', 'damage_reports', $2, $3)`,
    [userId, damageId, JSON.stringify({ rejection_reason: rejectionReason.trim() })]
  );

  return rows[0];
}

async function getPackagingConversions() {
  const hasExt = await checkDamageExt();
  const convCol = hasExt ? 'p.pieces_per_unit' : 'NULL::integer AS pieces_per_unit';
  const sql = `
    SELECT
      p.product_id,
      p.name AS product_name,
      p.size,
      p.container,
      p.is_active,
      b.name AS brand_name,
      c.category_id,
      c.name AS category_name,
      c.category_unit,
      ${convCol},
      CASE
        WHEN ${hasExt ? 'p.pieces_per_unit IS NOT NULL AND p.pieces_per_unit > 0' : 'false'} THEN true
        ELSE false
      END AS bottle_damage_enabled
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    ORDER BY c.name ASC, p.name ASC
  `;
  const { rows } = await query(sql);
  return rows;
}

async function updatePackagingConversion(productId, piecesPerUnit, userId) {
  const hasExt = await checkDamageExt();
  if (!hasExt) {
    throw new AppError(400, 'BAD_INPUT', 'Packaging conversion extension is not available in current database schema');
  }
  const qty = parseInt(piecesPerUnit, 10);
  if (isNaN(qty) || qty <= 0 || qty > 100) {
    throw new AppError(400, 'BAD_INPUT', 'Pieces per package must be a positive integer between 1 and 100');
  }

  const { rows } = await query(
    `UPDATE products SET pieces_per_unit = $2, updated_at = NOW() WHERE product_id = $1 RETURNING product_id, name, pieces_per_unit`,
    [productId, qty]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Product not found');

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'UPDATE_PACKAGING_CONVERSION', 'products', $2, $3)`,
    [userId, productId, JSON.stringify({ pieces_per_unit: qty })]
  );

  return rows[0];
}

// ── Alerts ──────────────────────────────────────────────────────────

async function listAlerts({ is_read } = {}) {
  let sql = 'SELECT * FROM alerts WHERE 1=1';
  const params = [];
  let idx = 1;
  if (is_read !== undefined) { sql += ` AND is_read = $${idx++}`; params.push(is_read); }
  sql += ' ORDER BY created_at DESC LIMIT 100';
  const { rows } = await query(sql, params);
  return rows;
}

async function markAlertRead(alertId) {
  await query('UPDATE alerts SET is_read = true WHERE alert_id = $1', [alertId]);
}

// ── Expiry Notification Tracking ─────────────────────────────────────

async function getExpiryNotificationsStatus() {
  // Check if expiry_notifications table exists; if not, return empty
  const { rows: tableCheck } = await query(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_name = 'expiry_notifications'
    ) AS exists
  `);
  if (!tableCheck[0].exists) return [];
  const { rows } = await query(`
    SELECT * FROM expiry_notifications
    ORDER BY sent_at DESC LIMIT 200
  `);
  return rows;
}

module.exports = {
  getStockByProduct, getStockByBatch, getExpiringBatches, getLowStock,
  getStockConsistency, getStockMovements,
  getStockKpis,
  getDamageSummary,
  listDamageReports, createDamageReport, approveDamage, rejectDamage,
  getPackagingConversions, updatePackagingConversion,
  listAlerts, markAlertRead,
  getExpiryNotificationsStatus,
};
