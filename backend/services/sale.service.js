'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, multiply, formatMoney } = require('../utils/money');
const { normalizeEthiopianPhone, ethiopianPhoneVariants } = require('../utils/phone');
const stockAvailability = require('./stockAvailability.service');

function normalizeActor(actor) {
  if (actor && typeof actor === 'object') {
    return {
      userId: actor.user_id,
      userRole: actor.role || null,
      fullName: actor.full_name || null,
    };
  }
  return { userId: actor, userRole: null, fullName: null };
}

function isOwnerOrAdmin(role) {
  return role === 'admin' || role === 'owner';
}

async function resolveOrCreateCreditRetailer(client, { customer_name, customer_phone }) {
  const name = (customer_name || '').trim();
  const normPhone = normalizeEthiopianPhone(customer_phone);
  if (!name || !normPhone) {
    throw new AppError(400, 'BAD_INPUT', 'Customer name and phone are required to authorize credit');
  }
  if (normPhone.toUpperCase() === 'WALK-IN') {
    throw new AppError(400, 'BAD_INPUT', 'A real customer phone number is required to authorize credit');
  }

  const variants = ethiopianPhoneVariants(customer_phone);
  const { rows: existing } = await client.query(
    'SELECT retailer_id, business_name, phone, is_active, is_approved, credit_limit FROM retailers WHERE phone = ANY($1::text[]) LIMIT 1',
    [variants]
  );
  if (existing.length > 0) {
    if (!existing[0].is_active) {
      throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');
    }
    return existing[0];
  }

  const { rows: [created] } = await client.query(
    `INSERT INTO retailers (business_name, phone, is_active, is_approved, credit_limit)
     VALUES ($1, $2, TRUE, FALSE, 0)
     RETURNING retailer_id, business_name, phone, is_active, is_approved, credit_limit`,
    [name, normPhone]
  );
  return created;
}

async function recordCreditAuthAudit(client, {
  userId, userRole, fullName, entity, entityId,
  retailerId, customerName, customerPhone, total, paid, credit,
}) {
  await client.query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'AUTHORIZE_SALE_CREDIT', $2, $3, $4)`,
    [
      userId,
      entity,
      entityId,
      JSON.stringify({
        authorized_by: userId,
        authorized_by_name: fullName,
        authorized_by_role: userRole,
        authorized_at: new Date().toISOString(),
        sale_reference: entity === 'quick_sales' ? `Q${entityId}` : String(entityId),
        retailer_id: retailerId,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        sale_total: total,
        amount_paid: paid,
        credit_amount: credit,
      }),
    ]
  );
}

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
  payment_amount, payment_method, payment_reference, shown_total,
  is_online_order = false, notes = null,
  authorize_credit = false, customer_name = null, customer_phone = null,
}, actor) {
  const { userId, userRole, fullName } = normalizeActor(actor);
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Verify retailer is active
    const { rows: retailers } = await client.query(
      'SELECT retailer_id, business_name, phone, is_active, is_approved, credit_limit FROM retailers WHERE retailer_id = $1',
      [retailer_id]
    );
    if (retailers.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
    if (!retailers[0].is_active) throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');

    let effectiveRetailer = retailers[0];
    let effectiveRetailerId = retailer_id;

    // Lock involved products deterministically and verify physical unreserved stock
    const availMap = await stockAvailability.lockAndCheckAvailability(client, items);

    // Create sale
    const { rows: [sale] } = await client.query(
      `INSERT INTO sales (retailer_id, sold_by, delivery_type, delivery_zone, notes)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING sale_id`,
      [effectiveRetailerId, userId, delivery_type || 'pickup', delivery_zone || null, notes || null]
    );

    // Add sale items — price comes from DB, NOT from request
    let subtotal = money(0);
    const categoryTotals = new Map();
    for (const item of items) {
      const prod = availMap.get(Number(item.product_id));
      const unitPrice = money(prod.unit_price);
      const lineTotal = multiply(unitPrice, item.quantity);

      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total, sale_unit)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [sale.sale_id, item.product_id, item.quantity, formatMoney(unitPrice), formatMoney(lineTotal), prod.unit]
      );

      subtotal = subtotal.plus(lineTotal);
      const catId = prod.category_id;
      if (catId) {
        categoryTotals.set(catId, (categoryTotals.get(catId) || 0) + item.quantity);
      }
    }

    // Calculate delivery fee if owner_delivery: fee_per_order once per category + fee_per_unit per unit
    let deliveryFee = money(0);
    let deliveryRateApplied = null;
    if (delivery_type === 'owner_delivery') {
      if (!delivery_zone) throw new AppError(400, 'BAD_INPUT', 'Delivery zone required for owner delivery');

      for (const [catId, catQty] of categoryTotals.entries()) {
        const { rows: rates } = await client.query(
          'SELECT fee_per_order, fee_per_unit, fee_per_crate FROM delivery_rates WHERE category_id = $1 AND LOWER(TRIM(zone)) = LOWER(TRIM($2)) AND COALESCE(is_active, true) = true',
          [catId, delivery_zone]
        );
        if (rates.length === 0) {
          throw new AppError(
            422,
            'DELIVERY_RATE_NOT_CONFIGURED',
            `No active delivery rate configured for Qebele zone "${delivery_zone}" and category ID ${catId}. Ask Admin to configure Qebele delivery rates first.`
          );
        }
        deliveryFee = deliveryFee.plus(money(rates[0].fee_per_order));
        const unitRate = rates[0].fee_per_unit !== undefined && rates[0].fee_per_unit !== null ? rates[0].fee_per_unit : rates[0].fee_per_crate;
        deliveryFee = deliveryFee.plus(multiply(unitRate, catQty));
        if (deliveryRateApplied === null && unitRate !== null && unitRate !== undefined) {
          deliveryRateApplied = Number(unitRate);
        }
      }
    }

    const total = subtotal.plus(deliveryFee);

    // Update sale totals
    await client.query(
      `UPDATE sales SET subtotal = $1, delivery_fee = $2, delivery_rate_applied = $3, total = $4 WHERE sale_id = $5`,
      [formatMoney(subtotal), formatMoney(deliveryFee), deliveryRateApplied, formatMoney(total), sale.sale_id]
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

    // Validate payment amount and check credit authorization / limits
    const payAmount = money(payment_amount || 0);
    if (payAmount.lt(0)) {
      throw new AppError(400, 'BAD_INPUT', 'Payment amount cannot be negative');
    }
    if (payAmount.gt(total)) {
      throw new AppError(400, 'BAD_INPUT', `Payment amount (${formatMoney(payAmount)}) cannot exceed sale total (${formatMoney(total)})`);
    }

    const credit = total.minus(payAmount);
    let creditAuthorizedThisSale = false;

    if (!is_online_order && credit.gt(0)) {
      if (authorize_credit) {
        if (!isOwnerOrAdmin(userRole)) {
          throw new AppError(403, 'FORBIDDEN', 'Only authorized owner/admin users can authorize credit for this sale');
        }
        if (effectiveRetailer.phone === 'WALK-IN') {
          effectiveRetailer = await resolveOrCreateCreditRetailer(client, { customer_name, customer_phone });
          effectiveRetailerId = effectiveRetailer.retailer_id;
          await client.query('UPDATE sales SET retailer_id = $1 WHERE sale_id = $2', [effectiveRetailerId, sale.sale_id]);
        }
        creditAuthorizedThisSale = true;
      } else {
        if (effectiveRetailer.phone === 'WALK-IN') {
          throw new AppError(422, 'BUSINESS_RULE', 'Walk-in customers must pay in full');
        }
        if (!effectiveRetailer.is_approved) {
          throw new AppError(422, 'BUSINESS_RULE', 'Retailer is not approved for credit purchases');
        }

        // Lock retailer row and check total outstanding debt (regular sales + quick_sales)
        const { rows: lockedRet } = await client.query(
          `SELECT retailer_id, credit_limit FROM retailers WHERE retailer_id = $1 FOR UPDATE`,
          [effectiveRetailerId]
        );
        const { rows: debtRows } = await client.query(
          `SELECT
             COALESCE((SELECT SUM(balance) FROM v_sale_balance WHERE retailer_id = $1 AND balance > 0), 0)
             + COALESCE((
               SELECT SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0))
               FROM quick_sales WHERE retailer_id = $1 AND COALESCE(status, 'active') = 'active'
             ), 0) AS current_debt`,
          [effectiveRetailerId]
        );
        const currentDebt = money(debtRows[0].current_debt);
        const newTotal = currentDebt.plus(credit);
        const limit = money(lockedRet[0]?.credit_limit ?? effectiveRetailer.credit_limit);
        if (newTotal.gt(limit)) {
          throw new AppError(422, 'BUSINESS_RULE',
            `Credit limit exceeded. Limit: ${formatMoney(limit)}, current debt: ${formatMoney(currentDebt)}, new credit: ${formatMoney(credit)}`
          );
        }
      }
    } else if (is_online_order && effectiveRetailer.phone === 'WALK-IN' && credit.gt(0)) {
      throw new AppError(422, 'BUSINESS_RULE', 'Walk-in customers must pay in full');
    }

    // Set payment_status
    const payStatus = payAmount.eq(0) ? 'unpaid'
                    : payAmount.gte(total) ? 'paid'
                    : 'partial';

    // Record payment if amount > 0 — both in legacy payments table and new sale_payments ledger
    if (payAmount.gt(0)) {
      await client.query(
        `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [sale.sale_id, effectiveRetailerId, formatMoney(payAmount), payment_method || 'cash', payment_reference || null, userId]
      );
      await client.query(
        `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [sale.sale_id, formatMoney(payAmount),
         ['cash','bank','mobile','chapa','other'].includes(payment_method) ? payment_method : 'cash',
         payment_reference || null, userId]
      );
    }

    // Update amount_paid and payment_status on the sale row
    await client.query(
      `UPDATE sales SET amount_paid = $1, payment_status = $2 WHERE sale_id = $3`,
      [formatMoney(payAmount), payStatus, sale.sale_id]
    );

    // Complete sale (FEFO allocation)
    await client.query('SELECT complete_sale($1)', [sale.sale_id]);

    // Record audit entry if one-time credit was authorized by owner/admin
    if (creditAuthorizedThisSale) {
      await recordCreditAuthAudit(client, {
        userId,
        userRole,
        fullName,
        entity: 'sales',
        entityId: sale.sale_id,
        retailerId: effectiveRetailerId,
        customerName: customer_name || effectiveRetailer.business_name,
        customerPhone: customer_phone || effectiveRetailer.phone,
        total: formatMoney(total),
        paid: formatMoney(payAmount),
        credit: formatMoney(credit),
      });
    }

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
  let sql = `SELECT s.sale_id, s.retailer_id,
                    COALESCE(r.business_name, s.customer_name, u.full_name, 'Online Customer') AS retailer_name,
                    s.sold_by, u.full_name AS sold_by_name,
                    s.subtotal, s.delivery_fee, s.total, s.delivery_type, s.delivery_zone,
                    s.status, s.payment_status, s.void_reason, s.notes, s.created_at,
                    s.amount_paid                             AS total_paid,
                    s.total - s.amount_paid                   AS balance
             FROM sales s
             LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
             JOIN users u ON u.user_id = s.sold_by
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
    `SELECT s.sale_id, s.retailer_id,
            COALESCE(r.business_name, s.customer_name, u.full_name, 'Online Customer') AS retailer_name,
            s.sold_by, u.full_name AS sold_by_name,
            s.subtotal, s.delivery_fee, s.total,
            s.amount_paid, s.total - s.amount_paid AS balance, s.payment_status,
            s.delivery_type, s.delivery_zone,
            s.status, s.void_reason, s.voided_by, s.voided_at, s.notes, s.created_at
     FROM sales s
     LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
     JOIN users u ON u.user_id = s.sold_by
     WHERE s.sale_id = $1`,
    [id]
  );
  if (sales.length === 0) throw new AppError(404, 'NOT_FOUND', 'Sale not found');

  const { rows: saleItems } = await query(
    `SELECT si.item_id, si.product_id, p.name AS product_name, p.size, p.container,
            si.quantity, si.unit_price, si.line_total, si.sale_unit, c.name AS category_name
     FROM sale_items si
     JOIN products p ON p.product_id = si.product_id
     JOIN categories c ON c.category_id = p.category_id
     WHERE si.sale_id = $1
     ORDER BY si.item_id`,
    [id]
  );

  const { rows: payments } = await query(
    `SELECT sp.payment_id, sp.amount, sp.method, sp.reference, sp.status, sp.voided_at,
            sp.recorded_by, u.full_name AS received_by_name, sp.paid_at AS created_at
     FROM sale_payments sp
     LEFT JOIN users u ON u.user_id = sp.recorded_by
     WHERE sp.sale_id = $1
     ORDER BY sp.paid_at`,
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

async function recordQuickSalePayment(quickSaleId, { amount, method, reference }, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: qsRows } = await client.query(
      `SELECT quick_sale_id, retailer_id, status,
              (quantity_crate * price + COALESCE(delivery_cost, 0)) AS total,
              amount_paid, payment_status
       FROM quick_sales WHERE quick_sale_id = $1 FOR UPDATE`,
      [quickSaleId]
    );
    if (qsRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Quick sale not found');
    const qs = qsRows[0];
    if (qs.status === 'voided') throw new AppError(422, 'BUSINESS_RULE', 'Cannot pay a voided quick sale');

    const amtM      = money(amount);
    const paidSoFar = money(qs.amount_paid);
    const totalM    = money(qs.total);
    const balance   = totalM.minus(paidSoFar);

    if (amtM.lte(0)) throw new AppError(400, 'BAD_INPUT', 'Amount must be greater than 0');
    if (amtM.gt(balance)) throw new AppError(422, 'BUSINESS_RULE', `Amount ${formatMoney(amtM)} exceeds balance ${formatMoney(balance)}`);

    const newPaid   = paidSoFar.plus(amtM);
    const newStatus = newPaid.gte(totalM) ? 'paid' : 'partial';

    const { rows: updated } = await client.query(
      `UPDATE quick_sales SET amount_paid = $1, payment_status = $2 WHERE quick_sale_id = $3 RETURNING *`,
      [formatMoney(newPaid), newStatus, quickSaleId]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PAYMENT', 'quick_sales', $2, $3)`,
      [userId, quickSaleId, JSON.stringify({ amount: formatMoney(amtM), method: method || 'cash', reference: reference || null, new_status: newStatus })]
    );

    await client.query('COMMIT');
    return updated[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  checkout, listSales, getSale, voidSale, getPosCatalog, getSaleBalance,
  quickSale, listQuickSales, recordSalePayment, recordQuickSalePayment,
};

// ── Quick Sale (crate-level, free-text customer) ───────────────────

async function quickSale({
  category, brand, product, size,
  quantity_crate, price,
  customer_name, customer_phone, retailer_id,
  delivery_cost = 0, shop_paid_delivery = false,
  amount_paid = 0, payment_method = 'cash', payment_reference,
  authorize_credit = false,
}, actor) {
  const { userId, userRole, fullName } = normalizeActor(actor);

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Resolve matching active product first so DB selling price, stock, and FEFO cost stay authoritative.
    // For sized categories (Water/Juice) that have no flavor level in Quick Sale, allow brand-as-product lookups.
    const { rows: matchedProds } = await client.query(
      `SELECT p.product_id, p.name, p.unit_price, COALESCE(c.category_unit, 'Crate') AS category_unit
       FROM products p
       LEFT JOIN categories c ON c.category_id = p.category_id
       LEFT JOIN brands b ON b.brand_id = p.brand_id
       WHERE p.is_active = true
         AND LOWER(TRIM(COALESCE(c.name, p.category, ''))) = LOWER(TRIM($1))
         AND (COALESCE(TRIM($2), '') = '' OR LOWER(TRIM(COALESCE(b.name, p.brand, ''))) = LOWER(TRIM($2)))
         AND (COALESCE(TRIM($4), '') = '' OR LOWER(TRIM(COALESCE(p.size, ''))) = LOWER(TRIM($4)))
         AND (
           LOWER(TRIM(p.name)) = LOWER(TRIM($3))
           OR (
             COALESCE(TRIM($2), '') <> ''
             AND COALESCE(TRIM($4), '') <> ''
             AND LOWER(TRIM($3)) = LOWER(TRIM($2))
           )
         )
       ORDER BY (LOWER(TRIM(p.name)) = LOWER(TRIM($3))) DESC, p.product_id ASC
       LIMIT 1`,
      [category, brand || null, product, size || null]
    );
    if (matchedProds.length === 0) {
      throw new AppError(
        422,
        'INVALID_PRODUCT',
        'Quick sale item must match an active catalogue product so inventory and FEFO cost stay synchronized'
      );
    }
    const matchedProd = matchedProds[0];
    const dbUnitPrice = Number(matchedProd.unit_price);
    if (
      userRole !== 'admin' &&
      price !== undefined &&
      price !== null &&
      !money(price).eq(money(dbUnitPrice))
    ) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only admin users can submit custom selling prices in quick sales'
      );
    }
    const effectivePrice = userRole === 'admin' && price !== undefined && price !== null
      ? Number(price)
      : dbUnitPrice;

    const productTotal = money(effectivePrice).times(quantity_crate).toFixed(2);
    const grandTotal   = money(productTotal).plus(money(delivery_cost)).toFixed(2);

    const paidM    = money(amount_paid);
    const grandM   = money(grandTotal);
    if (paidM.lt(0)) {
      throw new AppError(400, 'BAD_INPUT', 'Payment amount cannot be negative');
    }
    if (paidM.gt(grandM)) {
      throw new AppError(400, 'BAD_INPUT', `Payment amount (${formatMoney(paidM)}) cannot exceed sale total (${formatMoney(grandM)})`);
    }

    const creditM  = grandM.minus(paidM);
    const payStatus = paidM.eq(0) ? 'unpaid'
                    : paidM.gte(grandM) ? 'paid'
                    : 'partial';

    let effectiveRetailer = null;
    let effectiveRetailerId = retailer_id || null;

    if (effectiveRetailerId) {
      const { rows: retRows } = await client.query(
        'SELECT retailer_id, business_name, phone, is_active, is_approved, credit_limit FROM retailers WHERE retailer_id = $1 FOR UPDATE',
        [effectiveRetailerId]
      );
      if (retRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
      if (!retRows[0].is_active) throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');
      effectiveRetailer = retRows[0];
    }

    let creditAuthorizedThisSale = false;
    if (creditM.gt(0)) {
      if (authorize_credit) {
        if (!isOwnerOrAdmin(userRole)) {
          throw new AppError(403, 'FORBIDDEN', 'Only authorized owner/admin users can authorize credit for this sale');
        }
        if (!effectiveRetailer || effectiveRetailer.phone === 'WALK-IN') {
          effectiveRetailer = await resolveOrCreateCreditRetailer(client, { customer_name, customer_phone });
          effectiveRetailerId = effectiveRetailer.retailer_id;
        }
        creditAuthorizedThisSale = true;
      } else {
        if (!effectiveRetailer || effectiveRetailer.phone === 'WALK-IN') {
          throw new AppError(422, 'BUSINESS_RULE', 'Walk-in customers must pay in full');
        }
        if (!effectiveRetailer.is_approved) {
          throw new AppError(422, 'BUSINESS_RULE', 'Retailer is not approved for credit purchases');
        }
        const { rows: debtRows } = await client.query(
          `SELECT
             COALESCE((SELECT SUM(balance) FROM v_sale_balance WHERE retailer_id = $1 AND balance > 0), 0)
             + COALESCE((
               SELECT SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0))
               FROM quick_sales WHERE retailer_id = $1 AND COALESCE(status, 'active') = 'active'
             ), 0) AS current_debt`,
          [effectiveRetailerId]
        );
        const currentDebt = money(debtRows[0].current_debt);
        const newTotal = currentDebt.plus(creditM);
        const limit = money(effectiveRetailer.credit_limit);
        if (newTotal.gt(limit)) {
          throw new AppError(422, 'BUSINESS_RULE',
            `Credit limit exceeded. Limit: ${formatMoney(limit)}, current debt: ${formatMoney(currentDebt)}, new credit: ${formatMoney(creditM)}`
          );
        }
      }
    }

    // Lock product & verify non-expired unreserved stock before deducting FEFO batches
    await stockAvailability.lockAndCheckAvailability(client, [
      { product_id: matchedProd.product_id, quantity: quantity_crate },
    ]);

    const { rows: fefoBatches } = await client.query(
      `SELECT batch_id, quantity_on_hand, unit_cost
       FROM stock_batches
       WHERE product_id = $1
         AND stock_unit::text = $2
         AND quantity_on_hand > 0
         AND expiry_date >= CURRENT_DATE
       ORDER BY expiry_date ASC, batch_id ASC
       FOR UPDATE`,
      [matchedProd.product_id, matchedProd.category_unit]
    );

    let remaining = quantity_crate;
    let totalFefoCost = money(0);
    const deductedAllocations = [];
    for (const batch of fefoBatches) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Number(batch.quantity_on_hand));
      if (take <= 0) continue;
      await client.query(
        'UPDATE stock_batches SET quantity_on_hand = quantity_on_hand - $1 WHERE batch_id = $2',
        [take, batch.batch_id]
      );
      totalFefoCost = totalFefoCost.plus(multiply(batch.unit_cost, take));
      deductedAllocations.push({ batch_id: batch.batch_id, take });
      remaining -= take;
    }
    if (remaining > 0) {
      throw new AppError(
        422,
        'INSUFFICIENT_STOCK',
        `Insufficient non-expired stock for ${matchedProd.name}: need ${remaining} more ${matchedProd.category_unit}`
      );
    }

    const resolvedQuickUnitCost = totalFefoCost.div(quantity_crate).toFixed(2);
    const normalizedMethod = ['cash', 'bank', 'mobile', 'chapa', 'other'].includes(payment_method)
      ? payment_method
      : 'cash';

    const { rows } = await client.query(
      `INSERT INTO quick_sales
         (category, brand, product, size, product_id, quantity_crate, price, unit_cost,
          customer_name, customer_phone, retailer_id,
          delivery_cost, shop_paid_delivery,
          amount_paid, payment_status, payment_method, payment_reference, status,
          created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'active',$18)
       RETURNING *`,
      [
        category, brand || null, matchedProd.name, size || null, matchedProd.product_id,
        quantity_crate, effectivePrice, resolvedQuickUnitCost,
        customer_name, customer_phone,
        effectiveRetailerId,
        delivery_cost, shop_paid_delivery,
        paidM.toFixed(2), payStatus, normalizedMethod, payment_reference || null,
        userId,
      ]
    );
    const row = rows[0];

    for (const alloc of deductedAllocations) {
      await client.query(
        `INSERT INTO stock_movements
           (batch_id, product_id, movement_type, quantity, unit, reference_id, reference_type, created_by)
         VALUES ($1, $2, 'sale', $3, $4, $5, 'quick_sale', $6)`,
        [alloc.batch_id, matchedProd.product_id, -alloc.take, matchedProd.category_unit, row.quick_sale_id, userId]
      );
    }

    if (creditAuthorizedThisSale) {
      await recordCreditAuthAudit(client, {
        userId,
        userRole,
        fullName,
        entity: 'quick_sales',
        entityId: row.quick_sale_id,
        retailerId: effectiveRetailerId,
        customerName: customer_name || effectiveRetailer?.business_name,
        customerPhone: customer_phone || effectiveRetailer?.phone,
        total: formatMoney(grandM),
        paid: formatMoney(paidM),
        credit: formatMoney(creditM),
      });
    }

    await client.query('COMMIT');
    return {
      ...row,
      product_total: Number(productTotal),
      delivery_cost: Number(delivery_cost),
      grand_total:   Number(grandTotal),
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listQuickSales() {
  const { rows } = await query(
    `SELECT qs.*,
            u.full_name AS created_by_name,
            r.business_name AS retailer_name,
            (qs.quantity_crate * qs.price)::NUMERIC(14,2)                                        AS product_total,
            (qs.quantity_crate * qs.price + COALESCE(qs.delivery_cost,0))::NUMERIC(14,2)         AS grand_total,
            qs.amount_paid,
            (qs.quantity_crate * qs.price + COALESCE(qs.delivery_cost,0)) - qs.amount_paid       AS balance,
            qs.payment_status
     FROM quick_sales qs
     LEFT JOIN users u ON u.user_id = qs.created_by
     LEFT JOIN retailers r ON r.retailer_id = qs.retailer_id
     WHERE COALESCE(qs.status, 'active') = 'active'
     ORDER BY qs.created_at DESC`
  );
  return rows;
}

// ── Record additional payment on an existing sale ─────────────────

async function recordSalePayment(saleId, { amount, method, reference }, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Lock the sale row
    const { rows: saleRows } = await client.query(
      `SELECT sale_id, retailer_id, total, amount_paid, payment_status, status
       FROM sales WHERE sale_id = $1 FOR UPDATE`,
      [saleId]
    );
    if (saleRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Sale not found');
    const sale = saleRows[0];
    if (sale.status === 'voided' || sale.payment_status === 'void') throw new AppError(422, 'BUSINESS_RULE', 'Cannot pay a voided sale');

    const amtM     = money(amount);
    const paidSoFar = money(sale.amount_paid);
    const totalM   = money(sale.total);
    const balance  = totalM.minus(paidSoFar);

    if (amtM.lte(0)) throw new AppError(400, 'BAD_INPUT', 'Amount must be greater than 0');
    if (amtM.gt(balance)) throw new AppError(422, 'BUSINESS_RULE', `Amount ${formatMoney(amtM)} exceeds balance ${formatMoney(balance)}`);

    const newPaid   = paidSoFar.plus(amtM);
    const newStatus = newPaid.gte(totalM) ? 'paid' : 'partial';

    // Insert ledger row
    await client.query(
      `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [saleId, formatMoney(amtM),
       ['cash','bank','mobile','chapa','other'].includes(method) ? method : 'cash',
       reference || null, userId]
    );

    // Insert into legacy payments table as well (keeps v_sale_balance and v_cash_flow consistent)
    await client.query(
      `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [saleId, sale.retailer_id, formatMoney(amtM),
       ['cash','bank','mobile','chapa'].includes(method) ? method : 'cash',
       reference || null, userId]
    );

    // Update sale row
    await client.query(
      `UPDATE sales SET amount_paid = $1, payment_status = $2 WHERE sale_id = $3`,
      [formatMoney(newPaid), newStatus, saleId]
    );

    // Audit
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PAYMENT', 'sales', $2, $3)`,
      [userId, saleId, JSON.stringify({ amount: formatMoney(amtM), method, new_status: newStatus })]
    );

    await client.query('COMMIT');
    return getSale(saleId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
