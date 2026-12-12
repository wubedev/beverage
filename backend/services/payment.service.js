'use strict';

const { query } = require('../conf/db.config');
const saleService = require('./sale.service');
const { getOrderSchemaFlags } = require('../utils/deliverySchema');

async function listPayments({ sale_id, retailer_id } = {}) {
  const flags = await getOrderSchemaFlags(query);
  const cuCols = [];
  if (flags.hasPaymentUserId) cuCols.push('pay.user_id');
  if (flags.hasSalesCustomerUserId) cuCols.push('s.customer_user_id');
  cuCols.push('s.sold_by');
  let sql = `SELECT pay.payment_id, pay.sale_id, pay.retailer_id,
                    COALESCE(r.business_name, cu.full_name, s.customer_name, 'Online Customer') AS retailer_name,
                    pay.amount, pay.method, pay.reference, pay.status,
                    pay.received_by, u.full_name AS received_by_name, pay.created_at
             FROM payments pay
             LEFT JOIN retailers r ON r.retailer_id = pay.retailer_id
             LEFT JOIN sales s ON s.sale_id = pay.sale_id
             LEFT JOIN users cu ON cu.user_id = COALESCE(${cuCols.join(', ')})
             LEFT JOIN users u ON u.user_id = pay.received_by
             WHERE pay.status = 'active'`;
  const params = [];
  let idx = 1;

  if (sale_id !== undefined) { sql += ` AND pay.sale_id = $${idx++}`; params.push(sale_id); }
  if (retailer_id !== undefined) { sql += ` AND pay.retailer_id = $${idx++}`; params.push(retailer_id); }

  sql += ' ORDER BY pay.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createPayment({ sale_id, amount, method, reference }, userId) {
  await saleService.recordSalePayment(sale_id, { amount, method, reference }, userId);
  const { rows } = await query(
    `SELECT * FROM payments WHERE sale_id = $1 ORDER BY payment_id DESC LIMIT 1`,
    [sale_id]
  );
  return rows[0];
}

module.exports = { listPayments, createPayment };
