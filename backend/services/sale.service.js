'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, multiply, formatMoney } = require('../utils/money');

/**
 * Checkout — THE critical flow.
 * Inside ONE transaction:
 * 1. Create sale → add lines (price from DB, NOT request)
 * 2. Set delivery fee from rate table
 * 3. Compare DB total with shown_total (409 PRICE_CHANGED if different)
 * 4. Record payment → complete_sale() (FEFO)
 * 5. Audit
 */
async function checkout({
  retailer_id, items, delivery_type, delivery_zone,
  payment_amount, payment_method, payment_reference, shown_total
}, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Verify retailer is approved
    const { rows: retailers } = await client.query(
      'SELECT retailer_id, is_approved, credit_limit FROM retailers WHERE retailer_id = $1',
      [retailer_id]
    );
    if (retailers.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
    if (!retailers[0].is_approved) throw new AppError(403, 'FORBIDDEN', 'Retailer not approved');

    // Create sale
    const { rows: [sale] } = await client.query(
      `INSERT INTO sales (retailer_id, sold_by, delivery_type, delivery_zone)
       VALUES ($1, $2, $3, $4)
       RETURNING sale_id`,
      [retailer_id, userId, delivery_type || 'pickup', delivery_zone || null]
    );

    // Add sale items — price comes from DB, NOT from request
    let subtotal = money(0);
    for (const item of items) {
      const { rows: products } = await client.query(
        'SELECT product_id, unit_price, category_id FROM products WHERE product_id = $1 AND is_active = true',
        [item.product_id]
      );
      if (products.length === 0) throw new AppError(404, 'NOT_FOUND', `Product ${item.product_id} not found or inactive`);
      if (!products[0].unit_price) throw new AppError(422, 'BUSINESS_RULE', `Product ${item.product_id} has no price set`);

      const unitPrice = money(products[0].unit_price);
      const lineTotal = multiply(unitPrice, item.quantity);

      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
         VALUES ($1, $2, $3, $4, $5)`,
        [sale.sale_id, item.product_id, item.quantity, formatMoney(unitPrice), formatMoney(lineTotal)]
      );

      subtotal = subtotal.plus(lineTotal);
    }

    // Calculate delivery fee if owner_delivery
    let deliveryFee = money(0);
    if (delivery_type === 'owner_delivery') {
      if (!delivery_zone) throw new AppError(400, 'BAD_INPUT', 'Delivery zone required for owner delivery');

      // Get delivery rates for each product's category
      for (const item of items) {
        const { rows: products } = await client.query(
          'SELECT category_id FROM products WHERE product_id = $1', [item.product_id]
        );
        const { rows: rates } = await client.query(
          'SELECT fee_per_order, fee_per_crate FROM delivery_rates WHERE category_id = $1 AND zone = $2',
          [products[0].category_id, delivery_zone]
        );
        if (rates.length > 0) {
          deliveryFee = deliveryFee.plus(money(rates[0].fee_per_order));
          deliveryFee = deliveryFee.plus(multiply(rates[0].fee_per_crate, item.quantity));
        }
      }
    }

    const total = subtotal.plus(deliveryFee);

    // Update sale totals
    await client.query(
      `UPDATE sales SET subtotal = $1, delivery_fee = $2, total = $3 WHERE sale_id = $4`,
      [formatMoney(subtotal), formatMoney(deliveryFee), formatMoney(total), sale.sale_id]
    );

    // Compare DB total with shown_total — 409 PRICE_CHANGED if different
    if (shown_total !== undefined && shown_total !== null) {
      const shownMoney = money(shown_total);
      if (!total.equals(shownMoney)) {
        throw new AppError(409, 'PRICE_CHANGED',
          `Price changed since screen was shown. Expected ${formatMoney(shownMoney)}, actual ${formatMoney(total)}`
        );
      }
    }

    // Check credit limit for credit sales
    const payAmount = money(payment_amount || 0);
    const credit = total.minus(payAmount);
    if (credit.gt(0)) {
      // Check retailer credit limit
      const { rows: debtRows } = await client.query(
        `SELECT COALESCE(SUM(balance), 0) AS current_debt FROM v_sale_balance WHERE retailer_id = $1 AND balance > 0`,
        [retailer_id]
      );
      const currentDebt = money(debtRows[0].current_debt);
      const newTotal = currentDebt.plus(credit);
      const limit = money(retailers[0].credit_limit);
      if (newTotal.gt(limit)) {
        throw new AppError(422, 'BUSINESS_RULE',
          `Credit limit exceeded. Limit: ${formatMoney(limit)}, current debt: ${formatMoney(currentDebt)}, new credit: ${formatMoney(credit)}`
        );
      }
    }

    // Record payment if amount > 0
    if (payAmount.gt(0)) {
      await client.query(
        `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [sale.sale_id, retailer_id, formatMoney(payAmount), payment_method || 'cash', payment_reference || null, userId]
      );
    }

    // Complete sale (FEFO allocation)
    await client.query('SELECT complete_sale($1)', [sale.sale_id]);

    await client.query('COMMIT');
    return getSale(sale.sale_id);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listSales({ retailer_id, status, from, to } = {}) {
  let sql = `SELECT s.sale_id, s.retailer_id, r.business_name AS retailer_name,
                    s.sold_by, u.full_name AS sold_by_name,
                    s.subtotal, s.delivery_fee, s.total, s.delivery_type, s.delivery_zone,
                    s.status, s.void_reason, s.notes, s.created_at,
                    COALESCE(p.total_paid, 0) AS total_paid,
                    s.total - COALESCE(p.total_paid, 0) AS balance
             FROM sales s
             JOIN retailers r ON r.retailer_id = s.retailer_id
             JOIN users u ON u.user_id = s.sold_by
             LEFT JOIN (SELECT sale_id, SUM(amount) AS total_paid FROM payments GROUP BY sale_id) p ON p.sale_id = s.sale_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (retailer_id !== undefined) { sql += ` AND s.retailer_id = $${idx++}`; params.push(retailer_id); }
  if (status !== undefined) { sql += ` AND s.status = $${idx++}`; params.push(status); }
  if (from) { sql += ` AND s.created_at >= $${idx++}`; params.push(from); }
  if (to) { sql += ` AND s.created_at < $${idx++}`; params.push(to); }

  sql += ' ORDER BY s.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function getSale(id) {
  const { rows: sales } = await query(
    `SELECT s.sale_id, s.retailer_id, r.business_name AS retailer_name,
            s.sold_by, u.full_name AS sold_by_name,
            s.subtotal, s.delivery_fee, s.total, s.delivery_type, s.delivery_zone,
            s.status, s.void_reason, s.voided_by, s.voided_at, s.notes, s.created_at
     FROM sales s
     JOIN retailers r ON r.retailer_id = s.retailer_id
     JOIN users u ON u.user_id = s.sold_by
     WHERE s.sale_id = $1`,
    [id]
  );
  if (sales.length === 0) throw new AppError(404, 'NOT_FOUND', 'Sale not found');

  const { rows: saleItems } = await query(
    `SELECT si.item_id, si.product_id, p.name AS product_name, p.size, p.container,
            si.quantity, si.unit_price, si.line_total
     FROM sale_items si
     JOIN products p ON p.product_id = si.product_id
     WHERE si.sale_id = $1
     ORDER BY si.item_id`,
    [id]
  );

  const { rows: payments } = await query(
    `SELECT pay.payment_id, pay.amount, pay.method, pay.reference,
            pay.received_by, u.full_name AS received_by_name, pay.created_at
     FROM payments pay
     LEFT JOIN users u ON u.user_id = pay.received_by
     WHERE pay.sale_id = $1
     ORDER BY pay.created_at`,
    [id]
  );

  const { rows: allocations } = await query(
    `SELECT sa.allocation_id, sa.sale_item_id, sa.batch_id, sa.product_id,
            sa.quantity, sa.unit_cost
     FROM sale_allocations sa
     JOIN sale_items si ON si.item_id = sa.sale_item_id
     WHERE si.sale_id = $1
     ORDER BY sa.allocation_id`,
    [id]
  );

  return { ...sales[0], items: saleItems, payments, allocations };
}

async function voidSale(id, reason, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT void_sale($1, $2, $3)', [id, reason, userId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getPosCatalog() {
  const { rows } = await query('SELECT * FROM v_pos_catalog ORDER BY category_name, product_name');
  return rows;
}

async function getSaleBalance({ retailer_id } = {}) {
  let sql = 'SELECT * FROM v_sale_balance WHERE 1=1';
  const params = [];
  let idx = 1;
  if (retailer_id !== undefined) { sql += ` AND retailer_id = $${idx++}`; params.push(retailer_id); }
  sql += ' ORDER BY created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

module.exports = {
  checkout, listSales, getSale, voidSale, getPosCatalog, getSaleBalance,
};
