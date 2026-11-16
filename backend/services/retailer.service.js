'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function listRetailers({ is_approved } = {}) {
  let sql = `SELECT r.retailer_id, r.user_id, r.business_name, r.phone, r.address,
                    r.zone, r.is_approved, r.credit_limit, r.approved_by,
                    u.full_name AS approved_by_name, r.approved_at, r.created_at
             FROM retailers r
             LEFT JOIN users u ON u.user_id = r.approved_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (is_approved !== undefined) { sql += ` AND r.is_approved = $${idx++}`; params.push(is_approved); }

  sql += ' ORDER BY r.business_name';
  const { rows } = await query(sql, params);
  return rows;
}

async function getRetailer(id) {
  const { rows } = await query(
    `SELECT r.retailer_id, r.user_id, r.business_name, r.phone, r.address,
            r.zone, r.is_approved, r.credit_limit, r.approved_by,
            u.full_name AS approved_by_name, r.approved_at, r.created_at
     FROM retailers r
     LEFT JOIN users u ON u.user_id = r.approved_by
     WHERE r.retailer_id = $1`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
  return rows[0];
}

async function createRetailer({ business_name, phone, address, zone, user_id }) {
  const { rows } = await query(
    `INSERT INTO retailers (business_name, phone, address, zone, user_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [business_name, phone, address || null, zone || null, user_id || null]
  );
  return rows[0];
}

async function updateRetailer(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.business_name !== undefined) { fields.push(`business_name = $${idx++}`); values.push(updates.business_name); }
  if (updates.phone !== undefined) { fields.push(`phone = $${idx++}`); values.push(updates.phone); }
  if (updates.address !== undefined) { fields.push(`address = $${idx++}`); values.push(updates.address); }
  if (updates.zone !== undefined) { fields.push(`zone = $${idx++}`); values.push(updates.zone); }
  if (updates.credit_limit !== undefined) { fields.push(`credit_limit = $${idx++}`); values.push(updates.credit_limit); }

  if (fields.length === 0) throw new AppError(400, 'BAD_INPUT', 'No fields to update');

  values.push(id);
  const { rows } = await query(
    `UPDATE retailers SET ${fields.join(', ')} WHERE retailer_id = $${idx} RETURNING *`,
    values
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
  return rows[0];
}

async function approveRetailer(id, creditLimit, userId) {
  const { rows } = await query(
    `UPDATE retailers SET is_approved = true, credit_limit = $2, approved_by = $3, approved_at = NOW()
     WHERE retailer_id = $1
     RETURNING *`,
    [id, creditLimit, userId]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'APPROVE_RETAILER', 'retailers', $2, $3)`,
    [userId, id, JSON.stringify({ credit_limit: creditLimit })]
  );

  return rows[0];
}

async function getRetailerDebt() {
  const { rows } = await query('SELECT * FROM v_retailer_debt ORDER BY business_name');
  return rows;
}

async function getOrCreateWalkIn() {
  const { rows } = await query(
    "SELECT * FROM retailers WHERE phone = 'WALK-IN'"
  );
  if (rows.length > 0) return rows[0];

  const { rows: created } = await query(
    `INSERT INTO retailers (business_name, phone, is_approved, credit_limit)
     VALUES ('Walk-in Customer', 'WALK-IN', true, 0)
     ON CONFLICT (phone) DO UPDATE SET business_name = 'Walk-in Customer'
     RETURNING *`
  );
  return created[0];
}

module.exports = {
  listRetailers, getRetailer, createRetailer, updateRetailer,
  approveRetailer, getRetailerDebt, getOrCreateWalkIn,
};
