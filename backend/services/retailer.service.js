'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { normalizeEthiopianPhone, ethiopianPhoneVariants } = require('../utils/phone');

const BASE_RETAILER_CTE = `
  WITH quick_agg AS (
    SELECT retailer_id,
           COUNT(*)::int AS quick_sales_count,
           COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0) AS quick_sales_amount,
           COALESCE(SUM(amount_paid), 0) AS quick_paid,
           COALESCE(SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0)), 0) AS quick_debt
    FROM quick_sales
    WHERE retailer_id IS NOT NULL AND COALESCE(status, 'active') = 'active'
    GROUP BY retailer_id
  ),
  sales_agg AS (
    SELECT retailer_id,
           COUNT(*)::int AS sales_count,
           COALESCE(SUM(total), 0) AS sales_amount
    FROM sales
    WHERE status = 'completed'
    GROUP BY retailer_id
  ),
  payments_agg AS (
    SELECT p.retailer_id,
           COALESCE(SUM(p.amount), 0) AS sales_paid
    FROM payments p
    JOIN sales s ON s.sale_id = p.sale_id
    WHERE p.status = 'active' AND s.status = 'completed'
    GROUP BY p.retailer_id
  ),
  retailer_base AS (
    SELECT r.retailer_id,
           r.user_id,
           r.business_name,
           r.phone,
           r.address,
           r.zone,
           r.is_active,
           r.is_approved,
           r.credit_limit,
           r.approved_by,
           u.full_name AS approved_by_name,
           r.approved_at,
           r.created_at,
           (COALESCE(sa.sales_count, 0) + COALESCE(qa.quick_sales_count, 0))::int AS total_sales_count,
           (COALESCE(sa.sales_amount, 0) + COALESCE(qa.quick_sales_amount, 0))::numeric(14,2) AS total_sales_amount,
           (COALESCE(pa.sales_paid, 0) + COALESCE(qa.quick_paid, 0))::numeric(14,2) AS total_paid,
           (COALESCE(d.total_debt, 0) + COALESCE(qa.quick_debt, 0))::numeric(14,2) AS outstanding_balance,
           GREATEST(r.credit_limit - (COALESCE(d.total_debt, 0) + COALESCE(qa.quick_debt, 0)), 0)::numeric(14,2) AS available_credit,
           CASE
             WHEN (COALESCE(sa.sales_count, 0) + COALESCE(qa.quick_sales_count, 0)) = 0 THEN 'No Orders'
             WHEN (COALESCE(d.total_debt, 0) + COALESCE(qa.quick_debt, 0)) = 0 THEN 'Fully Settled'
             WHEN (COALESCE(pa.sales_paid, 0) + COALESCE(qa.quick_paid, 0)) > 0 THEN 'Partially Settled'
             ELSE 'Unpaid Credit'
           END AS standing
    FROM retailers r
    LEFT JOIN users u ON u.user_id = r.approved_by
    LEFT JOIN v_retailer_debt d ON d.retailer_id = r.retailer_id
    LEFT JOIN quick_agg qa ON qa.retailer_id = r.retailer_id
    LEFT JOIN sales_agg sa ON sa.retailer_id = r.retailer_id
    LEFT JOIN payments_agg pa ON pa.retailer_id = r.retailer_id
  )
`;

function mapRetailerRow(r) {
  const debt = Number(r.outstanding_balance ?? r.total_debt ?? 0);
  return {
    ...r,
    credit_limit: Number(r.credit_limit || 0),
    total_debt: debt,
    outstanding_balance: debt,
    available_credit: Number(r.available_credit || 0),
    total_sales_count: Number(r.total_sales_count || 0),
    total_sales_amount: Number(r.total_sales_amount || 0),
    total_paid: Number(r.total_paid || 0),
  };
}

async function listRetailers({
  is_approved,
  is_active,
  search,
  standing,
  from_date,
  to_date,
  sort_by = 'created_at',
  sort_dir = 'desc',
  page,
  page_size = 20,
  exclude_walkin = false,
} = {}) {
  const conditions = ['1=1'];
  const params = [];
  let idx = 1;

  if (exclude_walkin) {
    conditions.push(`phone != 'WALK-IN'`);
  }
  if (is_approved !== undefined) {
    conditions.push(`is_approved = $${idx++}`);
    params.push(is_approved);
  }
  if (is_active !== undefined) {
    conditions.push(`is_active = $${idx++}`);
    params.push(is_active);
  }
  if (search) {
    const variants = ethiopianPhoneVariants(search);
    const searchParam = `%${search}%`;
    if (variants.length > 0) {
      conditions.push(`(business_name ILIKE $${idx} OR phone ILIKE $${idx} OR COALESCE(zone, '') ILIKE $${idx} OR phone = ANY($${idx + 1}::text[]))`);
      params.push(searchParam, variants);
      idx += 2;
    } else {
      conditions.push(`(business_name ILIKE $${idx} OR phone ILIKE $${idx} OR COALESCE(zone, '') ILIKE $${idx})`);
      params.push(searchParam);
      idx += 1;
    }
  }
  if (standing && standing !== 'all') {
    const standingMap = {
      fully_settled: 'Fully Settled',
      partially_settled: 'Partially Settled',
      unpaid_credit: 'Unpaid Credit',
      no_orders: 'No Orders',
    };
    const mapped = standingMap[standing] || standing;
    conditions.push(`standing = $${idx++}`);
    params.push(mapped);
  }
  if (from_date) {
    conditions.push(`created_at::date >= $${idx++}::date`);
    params.push(from_date);
  }
  if (to_date) {
    conditions.push(`created_at::date <= $${idx++}::date`);
    params.push(to_date);
  }

  const sortCols = {
    created_at: 'created_at',
    name: 'business_name',
    purchases: 'total_sales_amount',
    paid: 'total_paid',
    debt: 'outstanding_balance',
  };
  const orderCol = sortCols[sort_by] || 'created_at';
  const orderDir = String(sort_dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const whereClause = conditions.join(' AND ');

  if (page !== undefined && page !== null) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(page_size, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const countSql = `${BASE_RETAILER_CTE} SELECT COUNT(*)::int AS total FROM retailer_base WHERE ${whereClause}`;
    const { rows: countRows } = await query(countSql, params);
    const total = countRows[0]?.total || 0;

    const dataSql = `
      ${BASE_RETAILER_CTE}
      SELECT * FROM retailer_base
      WHERE ${whereClause}
      ORDER BY ${orderCol} ${orderDir}, retailer_id DESC
      LIMIT $${idx++} OFFSET $${idx++}
    `;
    const { rows } = await query(dataSql, [...params, limitNum, offset]);

    return {
      rows: rows.map(mapRetailerRow),
      pagination: {
        total,
        page: pageNum,
        page_size: limitNum,
        total_pages: Math.max(1, Math.ceil(total / limitNum)),
      },
    };
  }

  const sql = `
    ${BASE_RETAILER_CTE}
    SELECT * FROM retailer_base
    WHERE ${whereClause}
    ORDER BY ${orderCol} ${orderDir}, retailer_id DESC
  `;
  const { rows } = await query(sql, params);
  return rows.map(mapRetailerRow);
}

async function getRetailer(id) {
  const { rows } = await query(
    `${BASE_RETAILER_CTE}
     SELECT * FROM retailer_base WHERE retailer_id = $1`,
    [id]
  );
  if (rows.length === 0) throw new AppError(404, 'NOT_FOUND', 'Retailer not found');
  return mapRetailerRow(rows[0]);
}

async function createRetailer({ business_name, phone, address, zone, user_id }) {
  const normPhone = normalizeEthiopianPhone(phone);
  if (!normPhone) throw new AppError(400, 'BAD_INPUT', 'Phone number is required');

  const variants = ethiopianPhoneVariants(phone);
  const existing = await query('SELECT retailer_id, business_name, phone FROM retailers WHERE phone = ANY($1::text[]) LIMIT 1', [variants]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'DUPLICATE_PHONE', `A retailer with phone ${normPhone} already exists: "${existing.rows[0].business_name}"`);
  }

  const { rows } = await query(
    `INSERT INTO retailers (business_name, phone, address, zone, user_id, is_active, is_approved, credit_limit)
     VALUES ($1, $2, $3, $4, $5, TRUE, FALSE, 0)
     RETURNING *`,
    [business_name.trim(), normPhone, address || null, zone || null, user_id || null]
  );
  return rows[0];
}

async function updateRetailer(id, updates) {
  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.business_name !== undefined) { fields.push(`business_name = $${idx++}`); values.push(updates.business_name.trim()); }
  if (updates.phone !== undefined) {
    const normPhone = normalizeEthiopianPhone(updates.phone);
    if (!normPhone) throw new AppError(400, 'BAD_INPUT', 'Invalid phone number');
    const variants = ethiopianPhoneVariants(updates.phone);
    const existing = await query(
      'SELECT retailer_id, business_name FROM retailers WHERE phone = ANY($1::text[]) AND retailer_id != $2 LIMIT 1',
      [variants, id]
    );
    if (existing.rows.length > 0) {
      throw new AppError(409, 'DUPLICATE_PHONE', `Phone ${normPhone} is already used by "${existing.rows[0].business_name}"`);
    }
    fields.push(`phone = $${idx++}`);
    values.push(normPhone);
  }
  if (updates.address !== undefined) { fields.push(`address = $${idx++}`); values.push(updates.address); }
  if (updates.zone !== undefined) { fields.push(`zone = $${idx++}`); values.push(updates.zone); }
  if (updates.credit_limit !== undefined) { fields.push(`credit_limit = $${idx++}`); values.push(updates.credit_limit); }
  if (updates.is_active !== undefined) { fields.push(`is_active = $${idx++}`); values.push(updates.is_active); }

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
  const { rows } = await query(`
    SELECT d.retailer_id, d.business_name, d.phone, d.credit_limit,
           (COALESCE(d.total_debt, 0) + COALESCE(qd.quick_debt, 0)) AS total_debt
    FROM v_retailer_debt d
    LEFT JOIN (
      SELECT retailer_id,
             SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0)) AS quick_debt
      FROM quick_sales
      WHERE retailer_id IS NOT NULL AND COALESCE(status, 'active') = 'active'
      GROUP BY retailer_id
    ) qd ON qd.retailer_id = d.retailer_id
    ORDER BY d.business_name
  `);
  return rows;
}

async function getOrCreateWalkIn() {
  const { rows } = await query(
    "SELECT * FROM retailers WHERE phone = 'WALK-IN'"
  );
  if (rows.length > 0) return rows[0];

  const { rows: created } = await query(
    `INSERT INTO retailers (business_name, phone, is_approved, is_active, credit_limit)
     VALUES ('Walk-in Customer', 'WALK-IN', true, true, 0)
     ON CONFLICT (phone) DO UPDATE SET business_name = 'Walk-in Customer'
     RETURNING *`
  );
  return created[0];
}

async function getRetailerAnalytics(id) {
  const retailer = await getRetailer(id);

  // Full sales
  const { rows: regularSales } = await query(
    `SELECT s.sale_id,
            'sale'::text AS sale_type,
            '#' || s.sale_id::text AS reference,
            s.sold_by,
            u.full_name AS sold_by_name,
            s.subtotal, s.delivery_fee, s.total,
            s.delivery_type, s.delivery_zone,
            s.status, s.payment_status, s.notes, s.created_at,
            s.amount_paid,
            GREATEST(s.total - s.amount_paid, 0) AS balance,
            COUNT(si.item_id)::integer AS items_count,
            STRING_AGG(pr.name || ' x' || si.quantity, ', ') AS product_summary
     FROM sales s
     LEFT JOIN users u ON u.user_id = s.sold_by
     LEFT JOIN sale_items si ON si.sale_id = s.sale_id
     LEFT JOIN products pr ON pr.product_id = si.product_id
     WHERE s.retailer_id = $1
     GROUP BY s.sale_id, u.full_name
     ORDER BY s.created_at DESC`,
    [id]
  );

  // Quick sales
  const { rows: quickSales } = await query(
    `SELECT qs.quick_sale_id AS sale_id,
            'quick_sale'::text AS sale_type,
            'Q#' || qs.quick_sale_id::text AS reference,
            qs.created_by AS sold_by,
            u.full_name AS sold_by_name,
            (qs.quantity_crate * qs.price)::numeric(14,2) AS subtotal,
            COALESCE(qs.delivery_cost, 0)::numeric(14,2) AS delivery_fee,
            (qs.quantity_crate * qs.price + COALESCE(qs.delivery_cost, 0))::numeric(14,2) AS total,
            CASE WHEN qs.delivery_cost > 0 THEN 'owner_delivery' ELSE 'pickup' END AS delivery_type,
            NULL::text AS delivery_zone,
            'completed'::text AS status,
            qs.payment_status,
            NULL::text AS notes,
            COALESCE(qs.payment_method, 'cash') AS payment_method,
            qs.created_at,
            qs.amount_paid,
            GREATEST((qs.quantity_crate * qs.price + COALESCE(qs.delivery_cost, 0)) - qs.amount_paid, 0)::numeric(14,2) AS balance,
            qs.quantity_crate AS items_count,
            qs.product || COALESCE(' ' || qs.size, '') || ' (' || qs.quantity_crate || ' crates)' AS product_summary
     FROM quick_sales qs
     LEFT JOIN users u ON u.user_id = qs.created_by
     WHERE qs.retailer_id = $1 AND COALESCE(qs.status, 'active') = 'active'
     ORDER BY qs.created_at DESC`,
    [id]
  );

  const sales = [...regularSales, ...quickSales].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  // Active payments from canonical `payments` table (non-voided regular sales)
  const { rows: regularPayments } = await query(
    `SELECT p.payment_id::text AS payment_id,
            p.sale_id,
            '#' || p.sale_id::text AS sale_ref,
            p.amount, p.method, p.reference, p.created_at,
            u.full_name AS received_by_name
     FROM payments p
     JOIN sales s ON s.sale_id = p.sale_id
     LEFT JOIN users u ON u.user_id = p.received_by
     WHERE p.retailer_id = $1 AND p.status = 'active' AND s.status <> 'voided'
     ORDER BY p.created_at DESC`,
    [id]
  );

  // Inline payments from quick_sales
  const quickPayments = quickSales
    .filter(qs => Number(qs.amount_paid || 0) > 0)
    .map(qs => ({
      payment_id: `Q-${qs.sale_id}`,
      sale_id: qs.sale_id,
      sale_ref: `Quick #Q${qs.sale_id}`,
      amount: Number(qs.amount_paid),
      method: qs.payment_method || 'cash',
      reference: 'Quick Sale Payment',
      created_at: qs.created_at,
      received_by_name: qs.sold_by_name || 'Staff',
    }));

  const payments = [...regularPayments, ...quickPayments].sort(
    (a, b) => new Date(b.created_at) - new Date(a.created_at)
  );

  const activeSales = sales.filter(s => s.status !== 'voided' && s.payment_status !== 'void');
  const totalSalesCount = activeSales.length;
  const totalSalesAmount = activeSales.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const totalPaid = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const outstandingBalance = Number(retailer.outstanding_balance || 0);
  const creditLimit = Number(retailer.credit_limit || 0);
  const availableCredit = Math.max(0, creditLimit - outstandingBalance);

  let fullyPaidCount = 0;
  let partiallyPaidCount = 0;
  let unpaidCount = 0;
  for (const s of activeSales) {
    const bal = Number(s.balance || 0);
    const paid = Number(s.amount_paid || 0);
    if (bal <= 0) fullyPaidCount++;
    else if (paid > 0) partiallyPaidCount++;
    else unpaidCount++;
  }

  return {
    retailer: {
      ...retailer,
      available_credit: availableCredit,
    },
    summary: {
      total_sales_count: totalSalesCount,
      total_sales_amount: totalSalesAmount,
      total_payments_count: payments.length,
      total_paid: totalPaid,
      outstanding_balance: outstandingBalance,
      credit_limit: creditLimit,
      available_credit: availableCredit,
      fully_paid_sales_count: fullyPaidCount,
      partially_paid_sales_count: partiallyPaidCount,
      unpaid_sales_count: unpaidCount,
      standing: retailer.standing,
    },
    sales,
    payments,
  };
}

async function getRetailerPaymentOverview() {
  const { rows } = await query(`
    ${BASE_RETAILER_CTE}
    SELECT
      COUNT(*)::int AS total_retailers,
      COUNT(*) FILTER (WHERE is_active = true)::int AS active_retailers,
      COUNT(*) FILTER (WHERE is_active = false)::int AS inactive_retailers,
      COUNT(*) FILTER (WHERE is_approved = true)::int AS credit_approved_retailers,
      COUNT(*) FILTER (WHERE outstanding_balance > 0)::int AS retailers_with_debt,
      COALESCE(SUM(credit_limit), 0)::numeric(14,2) AS total_credit_limit,
      COALESCE(SUM(outstanding_balance), 0)::numeric(14,2) AS total_outstanding_debt,
      COUNT(*) FILTER (WHERE standing = 'Fully Settled')::int AS fully_settled,
      COUNT(*) FILTER (WHERE standing = 'Partially Settled')::int AS partially_settled,
      COUNT(*) FILTER (WHERE standing = 'Unpaid Credit')::int AS unpaid_credit,
      COUNT(*) FILTER (WHERE standing = 'No Orders')::int AS no_orders
    FROM retailer_base
    WHERE phone != 'WALK-IN'
  `);
  const r = rows[0] || {};
  return {
    total_retailers: Number(r.total_retailers || 0),
    active_retailers: Number(r.active_retailers || 0),
    inactive_retailers: Number(r.inactive_retailers || 0),
    credit_approved_retailers: Number(r.credit_approved_retailers || 0),
    retailers_with_debt: Number(r.retailers_with_debt || 0),
    total_credit_limit: Number(r.total_credit_limit || 0),
    total_outstanding_debt: Number(r.total_outstanding_debt || 0),
    settlement_counts: {
      fully_settled: Number(r.fully_settled || 0),
      partially_settled: Number(r.partially_settled || 0),
      unpaid_credit: Number(r.unpaid_credit || 0),
      no_orders: Number(r.no_orders || 0),
    },
  };
}

module.exports = {
  listRetailers,
  getRetailer,
  createRetailer,
  updateRetailer,
  approveRetailer,
  getRetailerDebt,
  getOrCreateWalkIn,
  getRetailerAnalytics,
  getRetailerPaymentOverview,
  getRetailerSummary: getRetailerPaymentOverview,
};
