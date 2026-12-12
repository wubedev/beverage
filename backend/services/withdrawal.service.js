'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function listWithdrawals({ from, to } = {}) {
  let sql = `SELECT w.withdrawal_id, w.amount, w.reason,
                    w.withdrawn_by, u.full_name AS withdrawn_by_name,
                    w.withdrawal_date::text AS withdrawal_date, w.created_at
             FROM owner_withdrawals w
             JOIN users u ON u.user_id = w.withdrawn_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (from) { sql += ` AND w.withdrawal_date >= $${idx++}`; params.push(from); }
  if (to) { sql += ` AND w.withdrawal_date <= $${idx++}`; params.push(to); }

  sql += ' ORDER BY w.withdrawal_date DESC, w.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createWithdrawal({ amount, reason, withdrawal_date }, userId) {
  const { rows } = await query(
    `INSERT INTO owner_withdrawals (amount, reason, withdrawn_by, withdrawal_date)
     VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE))
     RETURNING withdrawal_id, amount, reason, withdrawn_by, withdrawal_date::text AS withdrawal_date, created_at`,
    [amount, reason || null, userId, withdrawal_date || null]
  );

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'OWNER_WITHDRAWAL', 'owner_withdrawals', $2, $3)`,
    [userId, rows[0].withdrawal_id, JSON.stringify({ amount, withdrawal_date: rows[0].withdrawal_date })]
  );

  return rows[0];
}

module.exports = { listWithdrawals, createWithdrawal };
