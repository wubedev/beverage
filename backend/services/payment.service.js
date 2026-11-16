'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, formatMoney } = require('../utils/money');

async function listPayments({ sale_id, retailer_id } = {}) {
  let sql = `SELECT pay.payment_id, pay.sale_id, pay.retailer_id,
                    r.business_name AS retailer_name,
                    pay.amount, pay.method, pay.reference,
                    pay.received_by, u.full_name AS received_by_name, pay.created_at
             FROM payments pay
             JOIN retailers r ON r.retailer_id = pay.retailer_id
             LEFT JOIN users u ON u.user_id = pay.received_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (sale_id !== undefined) { sql += ` AND pay.sale_id = $${idx++}`; params.push(sale_id); }
  if (retailer_id !== undefined) { sql += ` AND pay.retailer_id = $${idx++}`; params.push(retailer_id); }

  sql += ' ORDER BY pay.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createPayment({ sale_id, amount, method, reference }, userId) {
  // Check balance first
  const { rows: balanceRows } = await query(
    'SELECT sale_id, retailer_id, balance FROM v_sale_balance WHERE sale_id = $1',
    [sale_id]
  );
  if (balanceRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Sale not found');

  const balance = money(balanceRows[0].balance);
  const payAmount = money(amount);

  if (payAmount.gt(balance)) {
    throw new AppError(422, 'BUSINESS_RULE',
      `Payment ${formatMoney(payAmount)} exceeds balance ${formatMoney(balance)}`
    );
  }

  const { rows } = await query(
    `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [sale_id, balanceRows[0].retailer_id, formatMoney(payAmount), method, reference || null, userId]
  );

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'PAYMENT', 'payments', $2, $3)`,
    [userId, rows[0].payment_id, JSON.stringify({ sale_id, amount: formatMoney(payAmount), method })]
  );

  return rows[0];
}

module.exports = { listPayments, createPayment };
