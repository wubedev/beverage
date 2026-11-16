'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, multiply, sum } = require('../utils/money');

async function createPurchase({ supplier_id, items, notes }, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Calculate total cost
    let totalCost = money(0);
    for (const item of items) {
      totalCost = totalCost.plus(multiply(item.unit_cost, item.quantity));
    }

    // Create purchase
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, notes)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [supplier_id, userId, totalCost.toFixed(2), notes || null]
    );

    // Add items and create stock batches
    for (const item of items) {
      const lineTotal = multiply(item.unit_cost, item.quantity);
      const { rows: [pi] } = await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING item_id`,
        [purchase.purchase_id, item.product_id, item.quantity, item.unit_cost, item.expiry_date]
      );

      // Create stock batch
      const { rows: [batch] } = await client.query(
        `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
         VALUES ($1, $2, $3, $3, $4, $5)
         RETURNING batch_id`,
        [pi.item_id, item.product_id, item.quantity, item.unit_cost, item.expiry_date]
      );

      // Record stock movement
      await client.query(
        `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
         VALUES ($1, $2, 'purchase', $3, $4, 'purchase', $5)`,
        [batch.batch_id, item.product_id, item.quantity, purchase.purchase_id, userId]
      );
    }

    // Audit
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'CREATE_PURCHASE', 'purchases', $2, $3)`,
      [userId, purchase.purchase_id, JSON.stringify({ supplier_id, total_cost: totalCost.toFixed(2), item_count: items.length })]
    );

    await client.query('COMMIT');
    return getPurchase(purchase.purchase_id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listPurchases({ supplier_id, status } = {}) {
  let sql = `SELECT p.purchase_id, p.supplier_id, s.name AS supplier_name,
                    p.purchased_by, u.full_name AS purchased_by_name,
                    p.total_cost, p.status, p.void_reason, p.notes, p.created_at
             FROM purchases p
             JOIN suppliers s ON s.supplier_id = p.supplier_id
             JOIN users u ON u.user_id = p.purchased_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (supplier_id !== undefined) { sql += ` AND p.supplier_id = $${idx++}`; params.push(supplier_id); }
  if (status !== undefined) { sql += ` AND p.status = $${idx++}`; params.push(status); }

  sql += ' ORDER BY p.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function getPurchase(id) {
  const { rows: purchases } = await query(
    `SELECT p.purchase_id, p.supplier_id, s.name AS supplier_name,
            p.purchased_by, u.full_name AS purchased_by_name,
            p.total_cost, p.status, p.void_reason, p.voided_by, p.voided_at, p.notes, p.created_at
     FROM purchases p
     JOIN suppliers s ON s.supplier_id = p.supplier_id
     JOIN users u ON u.user_id = p.purchased_by
     WHERE p.purchase_id = $1`,
    [id]
  );
  if (purchases.length === 0) throw new AppError(404, 'NOT_FOUND', 'Purchase not found');

  const { rows: items } = await query(
    `SELECT pi.item_id, pi.product_id, pr.name AS product_name, pr.size, pr.container,
            pi.quantity, pi.unit_cost, pi.expiry_date,
            (pi.quantity * pi.unit_cost) AS line_total
     FROM purchase_items pi
     JOIN products pr ON pr.product_id = pi.product_id
     WHERE pi.purchase_id = $1
     ORDER BY pi.item_id`,
    [id]
  );

  return { ...purchases[0], items };
}

async function voidPurchase(id, reason, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT void_purchase($1, $2, $3)', [id, reason, userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// ── Supplier Payments ──────────────────────────────────────────────

async function listSupplierPayments({ supplier_id } = {}) {
  let sql = `SELECT sp.payment_id, sp.supplier_id, s.name AS supplier_name,
                    sp.purchase_id, sp.amount, sp.method, sp.reference,
                    sp.paid_by, u.full_name AS paid_by_name, sp.created_at
             FROM supplier_payments sp
             JOIN suppliers s ON s.supplier_id = sp.supplier_id
             JOIN users u ON u.user_id = sp.paid_by
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (supplier_id !== undefined) { sql += ` AND sp.supplier_id = $${idx++}`; params.push(supplier_id); }

  sql += ' ORDER BY sp.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function createSupplierPayment({ supplier_id, purchase_id, amount, method, reference }, userId) {
  const { rows } = await query(
    `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING payment_id, supplier_id, purchase_id, amount, method, reference, paid_by, created_at`,
    [supplier_id, purchase_id || null, amount, method, reference || null, userId]
  );

  // Audit
  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'SUPPLIER_PAYMENT', 'supplier_payments', $2, $3)`,
    [userId, rows[0].payment_id, JSON.stringify({ supplier_id, amount, method })]
  );

  return rows[0];
}

async function getSupplierDebt() {
  const { rows } = await query('SELECT * FROM v_supplier_debt ORDER BY supplier_name');
  return rows;
}

async function getPurchaseBalance({ supplier_id } = {}) {
  let sql = 'SELECT * FROM v_purchase_balance WHERE 1=1';
  const params = [];
  let idx = 1;
  if (supplier_id !== undefined) { sql += ` AND supplier_id = $${idx++}`; params.push(supplier_id); }
  sql += ' ORDER BY created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

module.exports = {
  createPurchase, listPurchases, getPurchase, voidPurchase,
  listSupplierPayments, createSupplierPayment, getSupplierDebt, getPurchaseBalance,
};
