'use strict';

const Decimal = require('decimal.js');
const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function getExpenseSummary() {
  const { rows: [agg] } = await query(`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND expense_date = CURRENT_DATE), 0)::numeric(14,2) AS today_total,
      COUNT(*) FILTER (WHERE status = 'active' AND expense_date = CURRENT_DATE)::int AS today_count,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND DATE_TRUNC('month', expense_date) = DATE_TRUNC('month', CURRENT_DATE)), 0)::numeric(14,2) AS month_total,
      COUNT(*) FILTER (WHERE status = 'active' AND DATE_TRUNC('month', expense_date) = DATE_TRUNC('month', CURRENT_DATE))::int AS month_count,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND DATE_TRUNC('year', expense_date) = DATE_TRUNC('year', CURRENT_DATE)), 0)::numeric(14,2) AS year_total,
      COUNT(*) FILTER (WHERE status = 'active' AND DATE_TRUNC('year', expense_date) = DATE_TRUNC('year', CURRENT_DATE))::int AS year_count,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active'), 0)::numeric(14,2) AS total_amount,
      COUNT(*) FILTER (WHERE status = 'active')::int AS active_count,
      COUNT(*) FILTER (WHERE status = 'voided')::int AS voided_count,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND payment_method = 'cash'), 0)::numeric(14,2) AS cash_total,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND payment_method = 'bank'), 0)::numeric(14,2) AS bank_total,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND payment_method = 'mobile'), 0)::numeric(14,2) AS mobile_total,
      COALESCE(SUM(amount) FILTER (WHERE status = 'active' AND payment_method = 'credit'), 0)::numeric(14,2) AS credit_total,
      COALESCE(SUM(GREATEST(amount - COALESCE(amount_paid, 0), 0)) FILTER (WHERE status = 'active' AND payment_method = 'credit'), 0)::numeric(14,2) AS unpaid_credit_total
    FROM expenses
  `);

  const { rows: byCategory } = await query(`
    SELECT category,
           COALESCE(SUM(amount), 0)::numeric(14,2) AS total,
           COUNT(*)::int AS count
    FROM expenses
    WHERE status = 'active'
    GROUP BY category
    ORDER BY total DESC
  `);

  const topCat = byCategory[0] || null;

  return {
    today_total: Number(agg.today_total || 0),
    today_count: Number(agg.today_count || 0),
    month_total: Number(agg.month_total || 0),
    month_count: Number(agg.month_count || 0),
    year_total: Number(agg.year_total || 0),
    year_count: Number(agg.year_count || 0),
    total_amount: Number(agg.total_amount || 0),
    active_count: Number(agg.active_count || 0),
    voided_count: Number(agg.voided_count || 0),
    cash_total: Number(agg.cash_total || 0),
    bank_total: Number(agg.bank_total || 0),
    mobile_total: Number(agg.mobile_total || 0),
    credit_total: Number(agg.credit_total || 0),
    unpaid_credit_total: Number(agg.unpaid_credit_total || 0),
    top_category: topCat ? topCat.category : null,
    top_category_amount: topCat ? Number(topCat.total) : 0,
    by_category: byCategory.map(c => ({
      category: c.category,
      total: Number(c.total),
      count: Number(c.count),
    })),
  };
}

async function listExpenses({
  from,
  to,
  category,
  payment_method,
  status,
  search,
  page,
  page_size = 20,
} = {}) {
  const conditions = ['1=1'];
  const params = [];
  let idx = 1;

  if (from) {
    conditions.push(`e.expense_date >= $${idx++}::date`);
    params.push(from);
  }
  if (to) {
    conditions.push(`e.expense_date <= $${idx++}::date`);
    params.push(to);
  }
  if (category && category !== 'all') {
    conditions.push(`e.category = $${idx++}`);
    params.push(category);
  }
  if (payment_method && payment_method !== 'all') {
    conditions.push(`e.payment_method = $${idx++}`);
    params.push(payment_method);
  }
  if (status && status !== 'all') {
    conditions.push(`e.status = $${idx++}`);
    params.push(status);
  }
  if (search) {
    conditions.push(`(e.description ILIKE $${idx} OR e.category ILIKE $${idx} OR COALESCE(e.reason, '') ILIKE $${idx} OR COALESCE(e.reference, '') ILIKE $${idx})`);
    params.push(`%${search}%`);
    idx++;
  }

  const whereClause = conditions.join(' AND ');
  const selectFields = `
    SELECT e.expense_id, e.description, e.amount,
           COALESCE(e.amount_paid, CASE WHEN e.payment_method = 'credit' THEN 0 ELSE e.amount END)::numeric(14,2) AS amount_paid,
           GREATEST(e.amount - COALESCE(e.amount_paid, CASE WHEN e.payment_method = 'credit' THEN 0 ELSE e.amount END), 0)::numeric(14,2) AS balance,
           COALESCE(e.payment_status, CASE WHEN e.payment_method = 'credit' THEN 'unpaid' ELSE 'paid' END) AS payment_status,
           e.paid_at,
           e.category,
           e.payment_method, e.reference, e.reason,
           e.status, e.voided_at, e.voided_by, vu.full_name AS voided_by_name, e.void_reason,
           e.recorded_by, u.full_name AS recorded_by_name,
           e.expense_date, e.created_at
    FROM expenses e
    JOIN users u ON u.user_id = e.recorded_by
    LEFT JOIN users vu ON vu.user_id = e.voided_by
    WHERE ${whereClause}
  `;

  if (page !== undefined && page !== null) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(page_size, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    const { rows: [agg] } = await query(
      `SELECT COUNT(*)::int AS total,
              COALESCE(SUM(e.amount) FILTER (WHERE e.status = 'active'), 0)::numeric(14,2) AS filtered_active_total
       FROM expenses e
       WHERE ${whereClause}`,
      params
    );

    const { rows } = await query(
      `${selectFields}
       ORDER BY e.expense_date DESC, e.created_at DESC, e.expense_id DESC
       LIMIT $${idx++} OFFSET $${idx++}`,
      [...params, limitNum, offset]
    );

    return {
      rows,
      filtered_active_total: Number(agg.filtered_active_total || 0),
      pagination: {
        total: Number(agg.total || 0),
        page: pageNum,
        page_size: limitNum,
        total_pages: Math.max(1, Math.ceil((agg.total || 0) / limitNum)),
      },
    };
  }

  const { rows } = await query(
    `${selectFields} ORDER BY e.expense_date DESC, e.created_at DESC, e.expense_id DESC`,
    params
  );
  return rows;
}

async function createExpense({
  description,
  amount,
  category,
  payment_method = 'cash',
  reference = null,
  reason = null,
  expense_date,
}, userId) {
  let amtDec;
  try {
    amtDec = new Decimal(amount).toDecimalPlaces(2);
  } catch {
    throw new AppError(400, 'BAD_INPUT', 'Invalid expense amount');
  }
  if (!amtDec.isFinite() || amtDec.lte(0)) {
    throw new AppError(400, 'BAD_INPUT', 'Expense amount must be greater than 0');
  }

  const method = ['cash', 'bank', 'mobile', 'credit', 'other'].includes(payment_method) ? payment_method : 'cash';
  const isCredit = method === 'credit';
  const amtPaidStr = isCredit ? '0.00' : amtDec.toFixed(2);
  const payStatus = isCredit ? 'unpaid' : 'paid';

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO expenses (description, amount, amount_paid, payment_status, paid_at, category, payment_method, reference, reason, status, recorded_by, expense_date)
       VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'paid' THEN NOW() ELSE NULL END, $5, $6, $7, $8, 'active', $9, $10)
       RETURNING *`,
      [
        description.trim(),
        amtDec.toFixed(2),
        amtPaidStr,
        payStatus,
        category.trim(),
        method,
        reference ? reference.trim() : null,
        reason ? reason.trim() : null,
        userId,
        expense_date || new Date().toISOString().split('T')[0],
      ]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'CREATE_EXPENSE', 'expenses', $2, $3)`,
      [
        userId,
        rows[0].expense_id,
        JSON.stringify({
          description: rows[0].description,
          amount: rows[0].amount,
          amount_paid: rows[0].amount_paid,
          payment_status: rows[0].payment_status,
          category: rows[0].category,
          payment_method: rows[0].payment_method,
          reference: rows[0].reference,
        }),
      ]
    );

    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function payExpense(id, { amount, method = 'cash', reference = null }, userId) {
  let payDec;
  try {
    payDec = new Decimal(amount).toDecimalPlaces(2);
  } catch {
    throw new AppError(400, 'BAD_INPUT', 'Invalid payment amount');
  }
  if (!payDec.isFinite() || payDec.lte(0)) {
    throw new AppError(400, 'BAD_INPUT', 'Payment amount must be greater than 0');
  }

  const payMethod = ['cash', 'bank', 'mobile', 'other'].includes(method) ? method : 'cash';
  if ((payMethod === 'bank' || payMethod === 'mobile') && (!reference || !reference.trim())) {
    throw new AppError(400, 'BAD_INPUT', `Payment reference is required for ${payMethod} payments`);
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT * FROM expenses WHERE expense_id = $1 FOR UPDATE',
      [id]
    );
    if (rows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    }
    const exp = rows[0];
    if (exp.status === 'voided') {
      throw new AppError(422, 'BUSINESS_RULE', 'Cannot pay a voided expense');
    }

    const totalAmt = new Decimal(exp.amount);
    const alreadyPaid = new Decimal(exp.amount_paid || 0);
    const remaining = totalAmt.minus(alreadyPaid);
    if (remaining.lte(0)) {
      throw new AppError(422, 'ALREADY_PAID', 'Expense is already fully paid');
    }
    if (payDec.gt(remaining)) {
      throw new AppError(422, 'OVERPAYMENT', `Payment (${payDec.toFixed(2)}) exceeds remaining balance (${remaining.toFixed(2)})`);
    }

    const newPaid = alreadyPaid.plus(payDec);
    const newStatus = newPaid.gte(totalAmt) ? 'paid' : 'partial';

    await client.query(
      `INSERT INTO expense_payments (expense_id, amount, method, reference, recorded_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, payDec.toFixed(2), payMethod, reference ? reference.trim() : null, userId]
    );

    const { rows: [updated] } = await client.query(
      `UPDATE expenses
       SET amount_paid = $2,
           payment_status = $3,
           paid_at = CASE WHEN $3 = 'paid' THEN NOW() ELSE paid_at END
       WHERE expense_id = $1
       RETURNING *`,
      [id, newPaid.toFixed(2), newStatus]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PAY_EXPENSE', 'expenses', $2, $3)`,
      [
        userId,
        id,
        JSON.stringify({
          amount: payDec.toFixed(2),
          method: payMethod,
          reference: reference ? reference.trim() : null,
          new_amount_paid: newPaid.toFixed(2),
          new_payment_status: newStatus,
        }),
      ]
    );

    await client.query('COMMIT');
    return {
      ...updated,
      balance: totalAmt.minus(newPaid).toFixed(2),
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function voidExpense(id, { reason }, userId) {
  const voidReason = (reason || '').trim();
  if (!voidReason || voidReason.length < 3) {
    throw new AppError(400, 'BAD_INPUT', 'A void reason (at least 3 characters) is required');
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: existing } = await client.query(
      'SELECT * FROM expenses WHERE expense_id = $1 FOR UPDATE',
      [id]
    );
    if (existing.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Expense not found');
    }
    const exp = existing[0];
    if (exp.status === 'voided') {
      throw new AppError(422, 'BUSINESS_RULE', 'Expense is already voided');
    }

    const { rows: [updated] } = await client.query(
      `UPDATE expenses
       SET status = 'voided', voided_at = NOW(), voided_by = $2, void_reason = $3
       WHERE expense_id = $1
       RETURNING *`,
      [id, userId, voidReason]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'VOID_EXPENSE', 'expenses', $2, $3)`,
      [
        userId,
        id,
        JSON.stringify({
          void_reason: voidReason,
          voided_by: userId,
          original_amount: exp.amount,
          category: exp.category,
          description: exp.description,
        }),
      ]
    );

    await client.query('COMMIT');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { getExpenseSummary, listExpenses, createExpense, payExpense, voidExpense };
