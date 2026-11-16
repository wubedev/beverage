'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function getStockByProduct() {
  const { rows } = await query('SELECT * FROM v_stock_by_product ORDER BY product_name');
  return rows;
}

async function getStockByBatch({ product_id } = {}) {
  let sql = 'SELECT * FROM v_stock_by_batch WHERE 1=1';
  const params = [];
  let idx = 1;
  if (product_id !== undefined) { sql += ` AND product_id = $${idx++}`; params.push(product_id); }
  sql += ' ORDER BY expiry_date ASC';
  const { rows } = await query(sql, params);
  return rows;
}

async function getExpiringBatches() {
  const { rows } = await query('SELECT * FROM v_expiring_batches');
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

async function getStockMovements({ product_id, batch_id, limit: lim } = {}) {
  let sql = `SELECT sm.movement_id, sm.batch_id, sm.product_id, p.name AS product_name,
                    sm.movement_type, sm.quantity, sm.reference_id, sm.reference_type,
                    sm.created_by, u.full_name AS created_by_name, sm.created_at
             FROM stock_movements sm
             JOIN products p ON p.product_id = sm.product_id
             LEFT JOIN users u ON u.user_id = sm.created_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (product_id !== undefined) { sql += ` AND sm.product_id = $${idx++}`; params.push(product_id); }
  if (batch_id !== undefined) { sql += ` AND sm.batch_id = $${idx++}`; params.push(batch_id); }

  sql += ' ORDER BY sm.created_at DESC';
  if (lim) { sql += ` LIMIT $${idx++}`; params.push(lim); }

  const { rows } = await query(sql, params);
  return rows;
}

// ── Damage Reports ──────────────────────────────────────────────────

async function listDamageReports({ status: s } = {}) {
  let sql = `SELECT d.damage_id, d.batch_id, d.product_id, p.name AS product_name,
                    p.size, p.container, d.quantity, d.reason, d.status,
                    d.reported_by, u1.full_name AS reported_by_name,
                    d.approved_by, u2.full_name AS approved_by_name,
                    d.approved_at, d.created_at,
                    sb.unit_cost, (sb.unit_cost * d.quantity) AS damage_value
             FROM damage_reports d
             JOIN products p ON p.product_id = d.product_id
             JOIN stock_batches sb ON sb.batch_id = d.batch_id
             JOIN users u1 ON u1.user_id = d.reported_by
             LEFT JOIN users u2 ON u2.user_id = d.approved_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (s !== undefined) { sql += ` AND d.status = $${idx++}`; params.push(s); }

  sql += ' ORDER BY d.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createDamageReport({ batch_id, product_id, quantity, reason }, userId) {
  const { rows } = await query(
    `INSERT INTO damage_reports (batch_id, product_id, quantity, reason, reported_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING damage_id, batch_id, product_id, quantity, reason, status, reported_by, created_at`,
    [batch_id, product_id, quantity, reason, userId]
  );

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'CREATE_DAMAGE_REPORT', 'damage_reports', $2, $3)`,
    [userId, rows[0].damage_id, JSON.stringify({ batch_id, product_id, quantity, reason })]
  );

  return rows[0];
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

async function rejectDamage(damageId, userId) {
  const { rows } = await query(
    `UPDATE damage_reports SET status = 'rejected', approved_by = $2, approved_at = NOW()
     WHERE damage_id = $1 AND status = 'pending'
     RETURNING damage_id`,
    [damageId, userId]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Damage report not found or not pending');

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'REJECT_DAMAGE', 'damage_reports', $2, '{}')`,
    [userId, damageId]
  );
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

module.exports = {
  getStockByProduct, getStockByBatch, getExpiringBatches, getLowStock,
  getStockConsistency, getStockMovements,
  listDamageReports, createDamageReport, approveDamage, rejectDamage,
  listAlerts, markAlertRead,
};
