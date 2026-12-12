'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, multiply, sum, formatMoney } = require('../utils/money');

async function resolvePurchaseProduct(client, item, userId) {
  if (item.product_id) {
    const { rows: productRows } = await client.query(
      `SELECT p.product_id, p.name, c.name AS category_name, c.category_unit
       FROM products p
       JOIN categories c ON c.category_id = p.category_id
       WHERE p.product_id = $1 AND p.is_active = true AND p.active = true`,
      [item.product_id]
    );
    if (productRows.length === 0) {
      throw new AppError(400, 'INVALID_PRODUCT', `Product ID ${item.product_id} is not available for purchase`);
    }
    return productRows[0];
  }

  const catName = String(item.category || '').trim();
  const brandName = String(item.brand || '').trim();
  const sizeVal = item.size ? String(item.size).trim() : null;

  if (!catName || !brandName) {
    throw new AppError(400, 'BAD_INPUT', 'Category and brand are required when product_id is omitted');
  }

  const { rows: catRows } = await client.query(
    'SELECT category_id, name, category_unit, requires_size, allowed_sizes, default_container FROM categories WHERE LOWER(name) = LOWER($1) LIMIT 1',
    [catName]
  );
  if (catRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', `Category "${catName}" not found`);
  }
  const cat = catRows[0];

  const { rows: brandRows } = await client.query(
    'SELECT brand_id, name, category_id FROM brands WHERE LOWER(name) = LOWER($1) AND category_id = $2 LIMIT 1',
    [brandName, cat.category_id]
  );
  if (brandRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', `Brand "${brandName}" not found in category "${cat.name}"`);
  }
  const brand = brandRows[0];

  if (!cat.requires_size) {
    throw new AppError(400, 'INVALID_PRODUCT', `${cat.name} must select an existing product`);
  }

  const allowedSizes = Array.isArray(cat.allowed_sizes) ? cat.allowed_sizes : [];
  if (!sizeVal || (allowedSizes.length > 0 && !allowedSizes.includes(sizeVal))) {
    throw new AppError(400, 'VALIDATION_ERROR', `${cat.name} requires a valid size (${allowedSizes.join(', ')})`);
  }

  // 1. Reuse existing active product for same (category, brand, size)
  const { rows: existingActive } = await client.query(
    `SELECT p.product_id, p.name, $4::text AS category_name, $5::text AS category_unit
     FROM products p
     WHERE p.category_id = $1
       AND p.brand_id = $2
       AND COALESCE(p.size, '') = $3
       AND p.is_active = true
       AND p.active = true
     ORDER BY p.product_id ASC
     LIMIT 1`,
    [cat.category_id, brand.brand_id, sizeVal, cat.name, cat.category_unit]
  );
  if (existingActive.length > 0) {
    return existingActive[0];
  }

  // 2. Reactivate matching inactive variant if present (prevents duplicates)
  const candidateName = (item.product_name && String(item.product_name).trim())
    ? String(item.product_name).trim()
    : `${brand.name} ${cat.name}`;

  const { rows: existingInactive } = await client.query(
    `SELECT product_id, name
     FROM products
     WHERE category_id = $1
       AND brand_id = $2
       AND COALESCE(size, '') = $3
       AND LOWER(TRIM(name)) = LOWER(TRIM($4))
     ORDER BY product_id ASC
     LIMIT 1`,
    [cat.category_id, brand.brand_id, sizeVal, candidateName]
  );
  if (existingInactive.length > 0) {
    await client.query(
      'UPDATE products SET active = true, is_active = true, updated_at = NOW() WHERE product_id = $1',
      [existingInactive[0].product_id]
    );
    return {
      product_id: existingInactive[0].product_id,
      name: existingInactive[0].name,
      category_name: cat.name,
      category_unit: cat.category_unit,
    };
  }

  // 3. Create missing Water/Juice variant in catalogue automatically
  const { rows: [created] } = await client.query(
    `INSERT INTO products
       (category_id, brand_id, category, brand, name, size, sizes, container, price, unit_price, active, is_active, reorder_level, created_by, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'pet', 0, NULL, true, true, 10, $8, NOW())
     RETURNING product_id, name`,
    [cat.category_id, brand.brand_id, cat.name, brand.name, candidateName, sizeVal, [sizeVal], userId]
  );
  return {
    product_id: created.product_id,
    name: created.name,
    category_name: cat.name,
    category_unit: cat.category_unit,
  };
}

async function createPurchase({ supplier_id, items, notes, amount_paid = 0, payment_method = 'cash', payment_reference }, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Validate supplier exists, is active, and is not Eden
    const { rows: supCheck } = await client.query(
      'SELECT supplier_id, name, is_active FROM suppliers WHERE supplier_id = $1',
      [supplier_id]
    );
    if (supCheck.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Supplier not found');
    }
    if (!supCheck[0].is_active || supCheck[0].name.toLowerCase().includes('eden')) {
      throw new AppError(400, 'INACTIVE_SUPPLIER', `Supplier "${supCheck[0].name}" is inactive and cannot accept new purchases`);
    }

    // Calculate total cost
    let totalCost = money(0);
    for (const item of items) {
      totalCost = totalCost.plus(multiply(item.unit_cost, item.quantity));
    }

    const paidM = money(amount_paid);
    if (paidM.lt(0)) {
      throw new AppError(400, 'BAD_INPUT', 'Amount paid cannot be negative');
    }
    if (paidM.gt(totalCost)) {
      throw new AppError(422, 'BUSINESS_RULE', `Amount paid ${formatMoney(paidM)} cannot exceed total cost ${formatMoney(totalCost)}`);
    }

    const payStatus = paidM.eq(0) ? 'unpaid'
                    : paidM.gte(totalCost) ? 'paid'
                    : 'partial';

    // Create purchase
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [supplier_id, userId, totalCost.toFixed(2), paidM.toFixed(2), payStatus, notes || null]
    );

    // Add items and create stock batches
    for (const item of items) {
      const resolved = await resolvePurchaseProduct(client, item, userId);
      const prodUnit = resolved.category_unit || 'Crate';
      const itemUnit = item.purchase_unit || prodUnit;
      if (itemUnit !== prodUnit) {
        throw new AppError(422, 'UNIT_MISMATCH', `Product "${resolved.name}" must be purchased in ${prodUnit}, not ${itemUnit}`);
      }

      const lineTotal = multiply(item.unit_cost, item.quantity);
      const { rows: [pi] } = await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING item_id`,
        [purchase.purchase_id, resolved.product_id, item.quantity, item.unit_cost, item.expiry_date, prodUnit]
      );

      // Create stock batch
      const { rows: [batch] } = await client.query(
        `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
         VALUES ($1, $2, $3, $3, $4, $5, $6)
         RETURNING batch_id`,
        [pi.item_id, resolved.product_id, item.quantity, item.unit_cost, item.expiry_date, prodUnit]
      );

      // Record stock movement
      await client.query(
        `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by, unit)
         VALUES ($1, $2, 'purchase', $3, $4, 'purchase', $5, $6)`,
        [batch.batch_id, resolved.product_id, item.quantity, purchase.purchase_id, userId, prodUnit]
      );
    }

    // Audit
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'CREATE_PURCHASE', 'purchases', $2, $3)`,
      [userId, purchase.purchase_id, JSON.stringify({ supplier_id, total_cost: totalCost.toFixed(2), item_count: items.length })]
    );

    // Insert purchase_payments ledger row if initial payment > 0
    if (paidM.gt(0)) {
      await client.query(
        `INSERT INTO purchase_payments (purchase_id, amount, method, reference, recorded_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [purchase.purchase_id, paidM.toFixed(2),
         ['cash','bank','mobile','other'].includes(payment_method) ? payment_method : 'cash',
         payment_reference || null, userId]
      );
      
      // Also insert into legacy supplier_payments for compatibility
      await client.query(
        `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [supplier_id, purchase.purchase_id, paidM.toFixed(2),
         ['cash','bank','mobile'].includes(payment_method) ? payment_method : 'cash',
         payment_reference || null, userId]
      );
    }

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
                    p.total_cost, p.amount_paid,
                    p.total_cost - p.amount_paid AS balance,
                    p.payment_status,
                    p.status, p.void_reason, p.notes, p.created_at,
                    COALESCE(
                      json_agg(
                        json_build_object(
                          'product_id', pi.product_id,
                          'product_name', prod.name,
                          'size', prod.size,
                          'quantity', pi.quantity,
                          'unit_cost', pi.unit_cost,
                          'purchase_unit', pi.purchase_unit,
                          'total', pi.quantity * pi.unit_cost
                        ) ORDER BY pi.item_id
                      ) FILTER (WHERE pi.item_id IS NOT NULL),
                      '[]'::json
                    ) AS items
             FROM purchases p
             JOIN suppliers s ON s.supplier_id = p.supplier_id
             JOIN users u ON u.user_id = p.purchased_by
             LEFT JOIN purchase_items pi ON pi.purchase_id = p.purchase_id
             LEFT JOIN products prod ON prod.product_id = pi.product_id
             WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (supplier_id !== undefined) { sql += ` AND p.supplier_id = $${idx++}`; params.push(supplier_id); }
  if (status !== undefined) { sql += ` AND p.status = $${idx++}`; params.push(status); }

  sql += ' GROUP BY p.purchase_id, s.name, u.full_name ORDER BY p.created_at DESC';
  const { rows } = await query(sql, params);
  return rows;
}

async function getPurchase(id) {
  const { rows: purchases } = await query(
    `SELECT p.purchase_id, p.supplier_id, s.name AS supplier_name,
            p.purchased_by, u.full_name AS purchased_by_name,
            p.total_cost, p.amount_paid,
            p.total_cost - p.amount_paid AS balance,
            p.payment_status,
            p.status, p.void_reason, p.voided_by, p.voided_at, p.notes, p.created_at
     FROM purchases p
     JOIN suppliers s ON s.supplier_id = p.supplier_id
     JOIN users u ON u.user_id = p.purchased_by
     WHERE p.purchase_id = $1`,
    [id]
  );
  if (purchases.length === 0) throw new AppError(404, 'NOT_FOUND', 'Purchase not found');

  const { rows: items } = await query(
    `SELECT pi.item_id, pi.product_id, pr.name AS product_name, pr.size, pr.container,
            pi.quantity, pi.unit_cost, pi.expiry_date, pi.purchase_unit,
            (pi.quantity * pi.unit_cost) AS line_total
     FROM purchase_items pi
     JOIN products pr ON pr.product_id = pi.product_id
     WHERE pi.purchase_id = $1
     ORDER BY pi.item_id`,
    [id]
  );

  const { rows: payments } = await query(
    `SELECT pp.payment_id, pp.amount, pp.method, pp.reference,
            pp.recorded_by, u2.full_name AS recorded_by_name, pp.paid_at AS created_at
     FROM purchase_payments pp
     LEFT JOIN users u2 ON u2.user_id = pp.recorded_by
     WHERE pp.purchase_id = $1
     ORDER BY pp.paid_at`,
    [id]
  );

  return { ...purchases[0], items, payments };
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
  const amtM = money(amount);
  if (amtM.lte(0)) throw new AppError(400, 'BAD_INPUT', 'Payment amount must be greater than 0');

  if (purchase_id) {
    await recordPurchasePayment(purchase_id, { amount, method, reference }, userId);
    const { rows } = await query(
      `SELECT payment_id, supplier_id, purchase_id, amount, method, reference, paid_by, created_at
       FROM supplier_payments WHERE purchase_id = $1 ORDER BY payment_id DESC LIMIT 1`,
      [purchase_id]
    );
    return rows[0];
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: supRows } = await client.query(
      'SELECT supplier_id, is_active FROM suppliers WHERE supplier_id = $1 FOR UPDATE',
      [supplier_id]
    );
    if (supRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Supplier not found');

    const { rows: openPurchases } = await client.query(
      `SELECT purchase_id, total_cost, amount_paid
       FROM purchases
       WHERE supplier_id = $1 AND status <> 'voided' AND total_cost > amount_paid
       ORDER BY created_at ASC, purchase_id ASC
       FOR UPDATE`,
      [supplier_id]
    );

    const totalOutstanding = openPurchases.reduce(
      (sum, p) => sum.plus(money(p.total_cost).minus(money(p.amount_paid))),
      money(0)
    );
    if (totalOutstanding.lte(0)) {
      throw new AppError(422, 'BUSINESS_RULE', 'Supplier has no unpaid purchases');
    }
    if (amtM.gt(totalOutstanding)) {
      throw new AppError(
        422,
        'BUSINESS_RULE',
        `Amount ${formatMoney(amtM)} exceeds supplier outstanding balance ${formatMoney(totalOutstanding)}`
      );
    }

    let remaining = amtM;
    let lastPaymentRow = null;
    const safeMethod = ['cash', 'bank', 'mobile'].includes(method) ? method : 'cash';
    const ppMethod = ['cash', 'bank', 'mobile', 'other'].includes(method) ? method : 'cash';

    for (const p of openPurchases) {
      if (remaining.lte(0)) break;
      const pBalance = money(p.total_cost).minus(money(p.amount_paid));
      const alloc = remaining.lte(pBalance) ? remaining : pBalance;
      const newPaid = money(p.amount_paid).plus(alloc);
      const newStatus = newPaid.gte(money(p.total_cost)) ? 'paid' : 'partial';

      await client.query(
        `INSERT INTO purchase_payments (purchase_id, amount, method, reference, recorded_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [p.purchase_id, formatMoney(alloc), ppMethod, reference || null, userId]
      );

      const { rows: spRows } = await client.query(
        `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING payment_id, supplier_id, purchase_id, amount, method, reference, paid_by, created_at`,
        [supplier_id, p.purchase_id, formatMoney(alloc), safeMethod, reference || null, userId]
      );
      lastPaymentRow = spRows[0];

      await client.query(
        `UPDATE purchases SET amount_paid = $1, payment_status = $2 WHERE purchase_id = $3`,
        [formatMoney(newPaid), newStatus, p.purchase_id]
      );
      remaining = remaining.minus(alloc);
    }

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'SUPPLIER_PAYMENT', 'supplier_payments', $2, $3)`,
      [userId, lastPaymentRow.payment_id, JSON.stringify({ supplier_id, amount: formatMoney(amtM), method: safeMethod })]
    );

    await client.query('COMMIT');
    return lastPaymentRow;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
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

// ── Record additional payment on an existing purchase ─────────────

async function recordPurchasePayment(purchaseId, { amount, method, reference }, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: pRows } = await client.query(
      `SELECT purchase_id, supplier_id, total_cost, amount_paid, payment_status, status
       FROM purchases WHERE purchase_id = $1 FOR UPDATE`,
      [purchaseId]
    );
    if (pRows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Purchase not found');
    const purchase = pRows[0];
    if (purchase.status === 'voided') {
      throw new AppError(422, 'PURCHASE_VOIDED', 'Cannot record payment against a voided purchase');
    }

    const amtM      = money(amount);
    const paidSoFar = money(purchase.amount_paid);
    const totalM    = money(purchase.total_cost);
    const balance   = totalM.minus(paidSoFar);

    if (amtM.lte(0)) throw new AppError(400, 'BAD_INPUT', 'Amount must be greater than 0');
    if (amtM.gt(balance)) throw new AppError(422, 'BUSINESS_RULE', `Amount ${formatMoney(amtM)} exceeds balance ${formatMoney(balance)}`);

    const newPaid   = paidSoFar.plus(amtM);
    const newStatus = newPaid.gte(totalM) ? 'paid' : 'partial';

    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, reference, recorded_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [purchaseId, formatMoney(amtM),
       ['cash','bank','mobile','other'].includes(method) ? method : 'cash',
       reference || null, userId]
    );

    // Also insert into legacy supplier_payments for compatibility with v_supplier_debt view
    await client.query(
      `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, reference, paid_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [purchase.supplier_id, purchaseId, formatMoney(amtM),
       ['cash','bank','mobile'].includes(method) ? method : 'cash',
       reference || null, userId]
    );

    await client.query(
      `UPDATE purchases SET amount_paid = $1, payment_status = $2 WHERE purchase_id = $3`,
      [formatMoney(newPaid), newStatus, purchaseId]
    );

    await client.query('COMMIT');
    return getPurchase(purchaseId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  createPurchase, listPurchases, getPurchase, voidPurchase,
  listSupplierPayments, createSupplierPayment, getSupplierDebt, getPurchaseBalance,
  recordPurchasePayment,
};
