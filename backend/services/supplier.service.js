'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { normalizeEthiopianPhone, ethiopianPhoneVariants } = require('../utils/phone');

const ETHIOPIAN_MOBILE_REGEX = /^0[79]\d{8}$/;

async function listSuppliers({ include_summary = false, q, is_active = true } = {}) {
  const params = [];
  let idx = 1;
  let sql = `SELECT s.supplier_id, s.name, s.phone, s.email, s.address, s.is_active, s.created_at`;

  if (include_summary) {
    sql += `,
      COALESCE(SUM(pu.total_cost), 0)::NUMERIC AS total_purchased,
      COALESCE(SUM(pu.amount_paid), 0)::NUMERIC AS total_paid,
      (COALESCE(SUM(pu.total_cost), 0) - COALESCE(SUM(pu.amount_paid), 0))::NUMERIC AS outstanding,
      COUNT(DISTINCT pu.purchase_id) AS purchase_count`;
  }

  sql += `
    FROM suppliers s`;

  if (include_summary) {
    sql += `
    LEFT JOIN purchases pu ON pu.supplier_id = s.supplier_id AND pu.status != 'voided'`;
  }

  sql += `
    WHERE 1=1`;

  if (is_active !== undefined) {
    sql += ` AND s.is_active = $${idx++}`;
    params.push(is_active);
  }

  if (q && String(q).trim()) {
    const rawQ = String(q).trim();
    const variants = ethiopianPhoneVariants(rawQ);
    if (variants.length > 0) {
      sql += ` AND (s.name ILIKE $${idx} OR COALESCE(s.phone, '') ILIKE $${idx} OR s.phone = ANY($${idx + 1}::text[]))`;
      params.push(`%${rawQ}%`, variants);
      idx += 2;
    } else {
      sql += ` AND (s.name ILIKE $${idx} OR COALESCE(s.phone, '') ILIKE $${idx})`;
      params.push(`%${rawQ}%`);
      idx++;
    }
  }

  if (include_summary) {
    sql += `
    GROUP BY s.supplier_id`;
  }

  sql += `
    ORDER BY s.name ASC`;

  const { rows } = await query(sql, params);

  for (const row of rows) {
    const { rows: cats } = await query(`
      SELECT c.category_id, c.name
      FROM supplier_categories sc
      JOIN categories c ON c.category_id = sc.category_id
      WHERE sc.supplier_id = $1
      ORDER BY c.name
    `, [row.supplier_id]);
    row.categories = cats;
  }

  return rows;
}

async function getSupplier(id) {
  const { rows: [s] } = await query(`
    SELECT s.supplier_id, s.name, s.phone, s.email, s.address, s.is_active, s.created_at
    FROM suppliers s
    WHERE s.supplier_id = $1
  `, [id]);
  if (!s) throw new AppError(404, 'NOT_FOUND', 'Supplier not found');

  const { rows: cats } = await query(`
    SELECT c.category_id, c.name
    FROM supplier_categories sc
    JOIN categories c ON c.category_id = sc.category_id
    WHERE sc.supplier_id = $1
    ORDER BY c.name
  `, [id]);
  s.categories = cats;

  return s;
}

async function getSupplierByPhone(phone) {
  const { rows: [s] } = await query(`
    SELECT s.supplier_id, s.name, s.phone, s.email, s.address, s.is_active, s.created_at
    FROM suppliers s
    WHERE s.phone = $1
  `, [phone]);
  if (!s) return null;

  const { rows: cats } = await query(`
    SELECT c.category_id, c.name
    FROM supplier_categories sc
    JOIN categories c ON c.category_id = sc.category_id
    WHERE sc.supplier_id = $1
    ORDER BY c.name
  `, [s.supplier_id]);
  s.categories = cats;

  return s;
}

async function createSupplier(data) {
  const { category_ids, ...supplierData } = data;
  const rawPhone = String(supplierData.phone || '').trim();
  const normalizedPhone = normalizeEthiopianPhone(rawPhone);
  if (!ETHIOPIAN_MOBILE_REGEX.test(normalizedPhone)) {
    throw new AppError(400, 'BAD_INPUT', 'Enter a valid Ethiopian phone number (e.g. 09xxxxxxxx or 07xxxxxxxx)');
  }

  // Reuse existing supplier when normalized phone number matches
  const variants = ethiopianPhoneVariants(normalizedPhone);
  const { rows: existingRows } = await query(
    `SELECT supplier_id, name, phone, email, address, is_active, created_at
     FROM suppliers
     WHERE phone = ANY($1::text[])
     ORDER BY is_active DESC, supplier_id ASC
     LIMIT 1`,
    [variants]
  );
  if (existingRows.length > 0) {
    const existing = existingRows[0];
    if (!existing.is_active) {
      await query('UPDATE suppliers SET is_active = true, phone = $2 WHERE supplier_id = $1', [
        existing.supplier_id,
        normalizedPhone,
      ]);
      existing.is_active = true;
      existing.phone = normalizedPhone;
    }
    const { rows: cats } = await query(
      `SELECT c.category_id, c.name
       FROM supplier_categories sc
       JOIN categories c ON c.category_id = sc.category_id
       WHERE sc.supplier_id = $1
       ORDER BY c.name`,
      [existing.supplier_id]
    );
    existing.categories = cats;
    existing.reused = true;
    return existing;
  }

  const cleanName = supplierData.name && String(supplierData.name).trim()
    ? String(supplierData.name).trim()
    : normalizedPhone;

  const { rows: [s] } = await query(`
    INSERT INTO suppliers (name, phone, email, address)
    VALUES ($1, $2, $3, $4)
    RETURNING supplier_id, name, phone, email, address, is_active, created_at
  `, [
    cleanName,
    normalizedPhone,
    supplierData.email || null,
    supplierData.address || null,
  ]);

  if (category_ids && category_ids.length > 0) {
    for (const cid of category_ids) {
      await query(`INSERT INTO supplier_categories (supplier_id, category_id) VALUES ($1, $2)`, [s.supplier_id, cid]);
    }
  }

  const { rows: cats } = await query(`
    SELECT c.category_id, c.name
    FROM supplier_categories sc
    JOIN categories c ON c.category_id = sc.category_id
    WHERE sc.supplier_id = $1
    ORDER BY c.name
  `, [s.supplier_id]);
  s.categories = cats;

  return s;
}

async function updateSupplier(id, data) {
  const existing = await getSupplier(id);
  const { category_ids, ...supplierData } = data;

  const fields = [];
  const values = [];
  let idx = 1;
  for (const [key, value] of Object.entries(supplierData)) {
    if (value === undefined) continue;
    if (key === 'phone') {
      const trimmedPhone = String(value || '').trim();
      if (!trimmedPhone) {
        if (String(existing.phone || '').startsWith('unknown-')) {
          continue; // Keep existing non-phone placeholder until real phone is entered
        }
        throw new AppError(400, 'BAD_INPUT', 'Enter a valid Ethiopian phone number (e.g. 09xxxxxxxx or 07xxxxxxxx)');
      }
      const normalizedPhone = normalizeEthiopianPhone(trimmedPhone);
      if (!ETHIOPIAN_MOBILE_REGEX.test(normalizedPhone)) {
        throw new AppError(400, 'BAD_INPUT', 'Enter a valid Ethiopian phone number (e.g. 09xxxxxxxx or 07xxxxxxxx)');
      }
      const variants = ethiopianPhoneVariants(normalizedPhone);
      const { rows: dupPhone } = await query(
        `SELECT supplier_id FROM suppliers WHERE phone = ANY($1::text[]) AND supplier_id <> $2 LIMIT 1`,
        [variants, id]
      );
      if (dupPhone.length > 0) {
        throw new AppError(409, 'CONFLICT', 'Another supplier is already using this phone number');
      }
      fields.push(`phone = $${idx++}`);
      values.push(normalizedPhone);
      continue;
    }
    if (key === 'email' || key === 'address') {
      const cleanVal = value === null ? null : String(value).trim() || null;
      fields.push(`${key} = $${idx++}`);
      values.push(cleanVal);
      continue;
    }
    fields.push(`${key} = $${idx++}`);
    values.push(value);
  }

  if (fields.length === 0 && category_ids === undefined) {
    throw new AppError(400, 'BAD_INPUT', 'At least one supplier field or category must be supplied');
  }

  let s = existing;
  if (fields.length > 0) {
    values.push(id);
    const { rows } = await query(`
      UPDATE suppliers
      SET ${fields.join(', ')}
      WHERE supplier_id = $${idx}
      RETURNING supplier_id, name, phone, email, address, is_active, created_at
    `, values);
    s = rows[0];
  }

  if (category_ids !== undefined) {
    await query(`DELETE FROM supplier_categories WHERE supplier_id = $1`, [id]);
    if (category_ids.length > 0) {
      for (const cid of category_ids) {
        await query(`INSERT INTO supplier_categories (supplier_id, category_id) VALUES ($1, $2)`, [id, cid]);
      }
    }
  }

  const { rows: cats } = await query(`
    SELECT c.category_id, c.name
    FROM supplier_categories sc
    JOIN categories c ON c.category_id = sc.category_id
    WHERE sc.supplier_id = $1
    ORDER BY c.name
  `, [id]);
  s.categories = cats;

  return s;
}

async function deleteSupplier(id) {
  await getSupplier(id);
  await query(`UPDATE suppliers SET is_active = false WHERE supplier_id = $1`, [id]);
}

async function getSupplierAnalytics(id) {
  console.log('[getSupplierAnalytics] Starting for supplier ID:', id);
  
  try {
    const supplier = await getSupplier(id);
    console.log('[getSupplierAnalytics] Supplier found:', supplier.name);

    // Summary without row multiplication: aggregate purchases and purchase_payments independently
    const { rows: [purchaseSummary] } = await query(`
      SELECT
        COALESCE(SUM(total_cost), 0)  AS total_spent,
        COALESCE(SUM(amount_paid), 0) AS total_paid,
        COUNT(*)                      AS purchase_count
      FROM purchases
      WHERE supplier_id = $1 AND status != 'voided'
    `, [id]);

    const { rows: [methodSummary] } = await query(`
      SELECT
        COALESCE(SUM(CASE WHEN pp.method = 'cash' THEN pp.amount ELSE 0 END), 0)   AS total_paid_cash,
        COALESCE(SUM(CASE WHEN pp.method = 'bank' THEN pp.amount ELSE 0 END), 0)   AS total_paid_bank,
        COALESCE(SUM(CASE WHEN pp.method = 'mobile' THEN pp.amount ELSE 0 END), 0) AS total_paid_mobile
      FROM purchase_payments pp
      JOIN purchases p ON p.purchase_id = pp.purchase_id
      WHERE p.supplier_id = $1 AND p.status != 'voided'
    `, [id]);

    const totalSpent = Number(purchaseSummary.total_spent);
    const totalPaid = Number(purchaseSummary.total_paid);
    const outstanding = totalSpent - totalPaid;
    const purchaseCount = Number(purchaseSummary.purchase_count);

    const totalPaidCash = Number(methodSummary.total_paid_cash);
    const totalPaidBank = Number(methodSummary.total_paid_bank);
    const totalPaidMobile = Number(methodSummary.total_paid_mobile);

    // Payment history
    const { rows: payments } = await query(`
      SELECT pp.payment_id, pp.amount, pp.method, pp.reference, pp.paid_at,
             u.full_name AS recorded_by_name,
             p.purchase_id
      FROM purchase_payments pp
      JOIN purchases p ON p.purchase_id = pp.purchase_id
      LEFT JOIN users u ON u.user_id = pp.recorded_by
      WHERE p.supplier_id = $1 AND p.status != 'voided'
      ORDER BY pp.paid_at DESC
      LIMIT 100
    `, [id]);

    // Purchases list
    const { rows: purchasesList } = await query(`
      SELECT p.purchase_id, p.total_cost, p.amount_paid,
             p.total_cost - p.amount_paid AS balance,
             p.payment_status, p.status, p.notes, p.created_at,
             u.full_name AS purchased_by_name
      FROM purchases p
      LEFT JOIN users u ON u.user_id = p.purchased_by
      WHERE p.supplier_id = $1 AND p.status != 'voided'
      ORDER BY p.created_at DESC
      LIMIT 100
    `, [id]);

    // Fetch items and payment method for each purchase
    for (const purchase of purchasesList) {
      const { rows: items } = await query(`
        SELECT pi.item_id, pi.product_id, pi.quantity, pi.unit_cost, pi.purchase_unit,
               pi.quantity * pi.unit_cost AS line_total,
               pr.name AS product_name, pr.size
        FROM purchase_items pi
        JOIN products pr ON pr.product_id = pi.product_id
        WHERE pi.purchase_id = $1
        ORDER BY pi.item_id
      `, [purchase.purchase_id]);
      purchase.items = items;

      // Get payment method from first payment
      const { rows: [pmt] } = await query(`
        SELECT method FROM purchase_payments
        WHERE purchase_id = $1
        ORDER BY paid_at ASC
        LIMIT 1
      `, [purchase.purchase_id]);
      purchase.payment_method = pmt ? pmt.method : null;
    }

    // Build purchases array (purchases table only)
    const purchases = purchasesList.map(p => ({
      purchase_id: p.purchase_id,
      date: p.created_at,
      total: Number(p.total_cost),
      amount_paid: Number(p.amount_paid),
      balance: Number(p.balance),
      payment_status: p.payment_status,
      payment_method: p.payment_method,
      items: p.items.map(item => ({
        product_name: item.product_name,
        size: item.size,
        purchase_unit: item.purchase_unit || 'Crate',
        quantity: item.quantity,
        unit_cost: Number(item.unit_cost),
        line_total: Number(item.line_total)
      }))
    }));

    console.log('[getSupplierAnalytics] Success! Total purchases:', purchases.length);

    return {
      supplier,
      summary: { 
        total_spent: totalSpent, 
        total_paid: totalPaid, 
        outstanding, 
        purchase_count: purchaseCount, 
        payment_count: payments.length,
        total_paid_cash: totalPaidCash,
        total_paid_bank: totalPaidBank,
        total_paid_mobile: totalPaidMobile
      },
      purchases,
      payments,
    };
  } catch (error) {
    console.error('[getSupplierAnalytics] ERROR:', error.message);
    console.error('[getSupplierAnalytics] Stack:', error.stack);
    console.error('[getSupplierAnalytics] Full error:', error);
    throw error;
  }
}

module.exports = { listSuppliers, getSupplier, getSupplierByPhone, createSupplier, updateSupplier, deleteSupplier, getSupplierAnalytics };
