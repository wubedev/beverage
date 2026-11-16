'use strict';

const { query, getClient } = require('../conf/db.config');
const AppError = require('../utils/AppError');

async function getDashboardKpis() {
  const { rows } = await query('SELECT * FROM v_dashboard_kpis');
  return rows[0];
}

async function getMonthlyPnl({ month } = {}) {
  if (month) {
    // Single month from snapshot or live view
    const { rows: snapshot } = await query(
      'SELECT * FROM monthly_snapshots WHERE month = $1',
      [month]
    );
    if (snapshot.length > 0) return snapshot[0];

    const { rows: live } = await query(
      'SELECT * FROM v_monthly_pnl WHERE month = $1',
      [month]
    );
    return live[0] || null;
  }
  const { rows } = await query('SELECT * FROM v_monthly_pnl ORDER BY month DESC');
  return rows;
}

async function getCashFlow({ month } = {}) {
  if (month) {
    const { rows } = await query('SELECT * FROM v_cash_flow WHERE month = $1', [month]);
    return rows[0] || null;
  }
  const { rows } = await query('SELECT * FROM v_cash_flow ORDER BY month DESC');
  return rows;
}

async function getBalanceSnapshot() {
  const { rows } = await query('SELECT * FROM v_balance_snapshot');
  return rows[0];
}

async function getDailySales({ limit: lim } = {}) {
  let sql = 'SELECT * FROM v_daily_sales';
  const params = [];
  if (lim) { sql += ' LIMIT $1'; params.push(lim); }
  const { rows } = await query(sql, params);
  return rows;
}

async function getSalesByCategory() {
  const { rows } = await query('SELECT * FROM v_sales_by_category ORDER BY total_revenue DESC');
  return rows;
}

async function getSalesHeatmap() {
  const { rows } = await query('SELECT * FROM v_sales_heatmap ORDER BY day_of_week, hour_of_day');
  return rows;
}

async function getSaleProfit() {
  const { rows } = await query('SELECT * FROM v_sale_profit ORDER BY created_at DESC LIMIT 100');
  return rows;
}

async function getProductProfit() {
  const { rows } = await query('SELECT * FROM v_product_profit ORDER BY profit DESC');
  return rows;
}

async function getTopProducts(n = 10) {
  const { rows } = await query(
    'SELECT * FROM v_product_profit ORDER BY total_revenue DESC LIMIT $1',
    [n]
  );
  return rows;
}

async function getDebtors() {
  const { rows } = await query('SELECT * FROM v_retailer_debt WHERE total_debt > 0 ORDER BY total_debt DESC');
  return rows;
}

async function closeMonth(month, userId) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query('SELECT close_month($1, $2)', [month, userId]);
    const { rows } = await client.query(
      "SELECT * FROM monthly_snapshots WHERE month = DATE_TRUNC('month', $1::date)::date", [month]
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

async function getMonthlySnapshots() {
  const { rows } = await query('SELECT * FROM monthly_snapshots ORDER BY month DESC');
  return rows;
}

module.exports = {
  getDashboardKpis, getMonthlyPnl, getCashFlow, getBalanceSnapshot,
  getDailySales, getSalesByCategory, getSalesHeatmap,
  getSaleProfit, getProductProfit, getTopProducts, getDebtors,
  closeMonth, getMonthlySnapshots,
};
