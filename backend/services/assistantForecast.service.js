'use strict';

const Decimal = require('decimal.js');
const { getClient } = require('../conf/db.config');

/**
 * Executes a parameterized SQL query inside a strict PostgreSQL READ ONLY transaction.
 * Any write attempt (INSERT/UPDATE/DELETE/DDL) is rejected by PostgreSQL (25006).
 */
async function readOnlyQuery(sql, params = []) {
  const client = await getClient();
  try {
    await client.query('BEGIN READ ONLY');
    const res = await client.query(sql, params);
    await client.query('COMMIT');
    return res;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function addisTodayStr() {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

/**
 * Demand & Stockout Forecast using trailing completed sales velocity + unreserved non-expired stock.
 */
async function forecastDemand({ lookbackDays = 30, horizonDays = 14, limit = 12 } = {}) {
  const { rows: histStats } = await readOnlyQuery(
    `SELECT
       COUNT(DISTINCT s.sale_id)::int AS completed_sales_count,
       COUNT(DISTINCT (s.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date)::int AS active_days
     FROM sales s
     WHERE s.status = 'completed'
       AND s.created_at >= NOW() - ($1 || ' days')::interval`,
    [lookbackDays]
  );

  const stats = histStats[0] || { completed_sales_count: 0, active_days: 0 };
  if (stats.completed_sales_count < 2 || stats.active_days < 2) {
    return {
      is_estimate: true,
      status: 'insufficient_data',
      historical_period_days: lookbackDays,
      forecast_horizon_days: horizonDays,
      records_used: stats.completed_sales_count,
      active_selling_days: stats.active_days,
      message: `Insufficient historical sales data (${stats.completed_sales_count} completed sales across ${stats.active_days} days in last ${lookbackDays} days) to compute reliable demand velocity.`,
      items: [],
    };
  }

  const { rows } = await readOnlyQuery(
    `SELECT
       vc.product_id,
       vc.product_name,
       vc.category_name,
       vc.brand_name,
       vc.size,
       vc.unit,
       vc.available::int AS available_stock,
       p.reorder_level,
       COALESCE(SUM(si.quantity), 0)::int AS units_sold_lookback
     FROM v_pos_catalog vc
     JOIN products p ON p.product_id = vc.product_id
     LEFT JOIN sale_items si ON si.product_id = vc.product_id
     LEFT JOIN sales s ON s.sale_id = si.sale_id
       AND s.status = 'completed'
       AND s.created_at >= NOW() - ($1 || ' days')::interval
     GROUP BY vc.product_id, vc.product_name, vc.category_name, vc.brand_name,
              vc.size, vc.unit, vc.available, p.reorder_level
     ORDER BY units_sold_lookback DESC, vc.available ASC
     LIMIT $2`,
    [lookbackDays, limit]
  );

  const items = rows.map((r) => {
    const sold = new Decimal(r.units_sold_lookback || 0);
    const velocity = sold.div(lookbackDays);
    const projectedDemand = velocity.times(horizonDays).toDecimalPlaces(1);
    const avail = new Decimal(r.available_stock || 0);
    const daysUntilStockout = velocity.gt(0)
      ? avail.div(velocity).toDecimalPlaces(1).toNumber()
      : null;
    const shortfall = Decimal.max(projectedDemand.minus(avail), 0).ceil().toNumber();

    return {
      product_id: r.product_id,
      product_name: r.product_name,
      category: r.category_name,
      brand: r.brand_name,
      size: r.size,
      unit: r.unit,
      available_stock: r.available_stock,
      units_sold_lookback: r.units_sold_lookback,
      daily_velocity: velocity.toDecimalPlaces(2).toNumber(),
      projected_demand: projectedDemand.toNumber(),
      days_until_stockout: daysUntilStockout,
      recommended_reorder_qty: shortfall,
      stockout_risk:
        daysUntilStockout !== null && daysUntilStockout <= 7
          ? 'high'
          : daysUntilStockout !== null && daysUntilStockout <= horizonDays
          ? 'medium'
          : 'low',
    };
  });

  return {
    is_estimate: true,
    status: 'ok',
    as_of_date: addisTodayStr(),
    historical_period_days: lookbackDays,
    forecast_horizon_days: horizonDays,
    records_used: stats.completed_sales_count,
    active_selling_days: stats.active_days,
    confidence: stats.active_days >= 14 ? 'medium' : 'low',
    assumptions: [
      `Linear daily sales velocity calculated over the trailing ${lookbackDays} days.`,
      'Uses current non-expired, unreserved stock from v_pos_catalog.',
    ],
    limitations: [
      'Does not account for upcoming holidays, sudden bulk orders, or supplier lead times.',
      'Predictions are statistical estimates, not guaranteed future sales.',
    ],
    items,
  };
}

/**
 * Expiry Risk Forecast: compares batch remaining shelf life against historical daily sales velocity.
 */
async function forecastExpiryRisk({ lookbackDays = 30, limit = 15 } = {}) {
  const { rows } = await readOnlyQuery(
    `SELECT
       sb.batch_id,
       sb.product_id,
       p.name AS product_name,
       c.name AS category_name,
       b.name AS brand_name,
       p.size,
       sb.stock_unit AS unit,
       sb.quantity_on_hand,
       sb.unit_cost,
       sb.expiry_date::text AS expiry_date,
       (sb.expiry_date - CURRENT_DATE)::int AS days_to_expiry,
       COALESCE(vel.units_sold, 0)::int AS units_sold_lookback
     FROM stock_batches sb
     JOIN products p ON p.product_id = sb.product_id
     JOIN categories c ON c.category_id = p.category_id
     LEFT JOIN brands b ON b.brand_id = p.brand_id
     LEFT JOIN (
       SELECT si.product_id, SUM(si.quantity)::int AS units_sold
       FROM sale_items si
       JOIN sales s ON s.sale_id = si.sale_id
       WHERE s.status = 'completed'
         AND s.created_at >= NOW() - ($1 || ' days')::interval
       GROUP BY si.product_id
     ) vel ON vel.product_id = sb.product_id
     WHERE p.is_active = true
       AND sb.quantity_on_hand > 0
       AND sb.expiry_date >= CURRENT_DATE
       AND sb.stock_unit::text = c.category_unit::text
     ORDER BY sb.expiry_date ASC, sb.quantity_on_hand DESC
     LIMIT $2`,
    [lookbackDays, limit]
  );

  const batches = rows.map((r) => {
    const qty = new Decimal(r.quantity_on_hand || 0);
    const cost = new Decimal(r.unit_cost || 0);
    const daysLeft = Math.max(0, Number(r.days_to_expiry || 0));
    const velocity = new Decimal(r.units_sold_lookback || 0).div(lookbackDays);
    const projectedSales = velocity.times(daysLeft).toDecimalPlaces(1);
    const atRiskQty = Decimal.max(qty.minus(projectedSales), 0).toDecimalPlaces(1);
    const atRiskValue = atRiskQty.times(cost).toDecimalPlaces(2);

    return {
      batch_id: r.batch_id,
      product_id: r.product_id,
      product_name: r.product_name,
      category: r.category_name,
      brand: r.brand_name,
      size: r.size,
      unit: r.unit,
      quantity_on_hand: r.quantity_on_hand,
      expiry_date: r.expiry_date,
      days_to_expiry: daysLeft,
      daily_velocity: velocity.toDecimalPlaces(2).toNumber(),
      projected_sales_before_expiry: projectedSales.toNumber(),
      at_risk_quantity: atRiskQty.toNumber(),
      at_risk_value_etb: atRiskValue.toFixed(2),
      risk_level:
        daysLeft <= 14 && atRiskQty.gt(0)
          ? 'high'
          : daysLeft <= 45 && atRiskQty.gt(0)
          ? 'medium'
          : 'low',
    };
  });

  const totalAtRiskValue = batches
    .reduce((acc, b) => acc.plus(b.at_risk_value_etb), new Decimal(0))
    .toDecimalPlaces(2)
    .toFixed(2);

  return {
    is_estimate: true,
    status: batches.length > 0 ? 'ok' : 'no_active_batches',
    as_of_date: addisTodayStr(),
    historical_period_days: lookbackDays,
    batches_evaluated: batches.length,
    total_at_risk_value_etb: totalAtRiskValue,
    assumptions: [
      `Assumes trailing ${lookbackDays}-day product sales velocity continues until expiry date.`,
      'Excludes already expired batches.',
    ],
    batches,
  };
}

/**
 * Cash-Flow & Profit Forecast based on canonical v_monthly_pnl & v_cash_flow views.
 */
async function forecastFinancials({ horizonMonths = 1, includeCashFlow = true } = {}) {
  const { rows: pnlRows } = await readOnlyQuery(
    `SELECT month::text AS month, revenue, cost_of_goods, gross_profit, expenses, damage_loss, net_profit
     FROM v_monthly_pnl
     ORDER BY month DESC
     LIMIT 6`
  );

  const { rows: cfRows } = includeCashFlow
    ? await readOnlyQuery(
        `SELECT month::text AS month, cash_in, cash_out_suppliers, cash_out_expenses, cash_out_withdrawals, cash_out, net_cash_flow
         FROM v_cash_flow
         ORDER BY month DESC
         LIMIT 6`
      )
    : { rows: [] };

  if (pnlRows.length === 0) {
    return {
      is_estimate: true,
      status: 'insufficient_data',
      message: 'No completed monthly P&L records exist yet to generate a financial forecast.',
    };
  }

  const count = new Decimal(pnlRows.length);
  const sumField = (rows, key) =>
    rows.reduce((acc, r) => acc.plus(r[key] || 0), new Decimal(0));

  const avgRevenue = sumField(pnlRows, 'revenue').div(count).toDecimalPlaces(2);
  const avgCogs = sumField(pnlRows, 'cost_of_goods').div(count).toDecimalPlaces(2);
  const avgExpenses = sumField(pnlRows, 'expenses').div(count).toDecimalPlaces(2);
  const avgDamage = sumField(pnlRows, 'damage_loss').div(count).toDecimalPlaces(2);
  const avgNetProfit = avgRevenue.minus(avgCogs).minus(avgExpenses).minus(avgDamage).toDecimalPlaces(2);

  const forecast = {
    is_estimate: true,
    status: 'ok',
    as_of_date: addisTodayStr(),
    historical_months_used: pnlRows.map((r) => r.month),
    forecast_horizon_months: horizonMonths,
    confidence: pnlRows.length >= 3 ? 'medium' : 'low',
    projected_monthly: {
      revenue_etb: avgRevenue.toFixed(2),
      cost_of_goods_etb: avgCogs.toFixed(2),
      operating_expenses_etb: avgExpenses.toFixed(2),
      damage_loss_etb: avgDamage.toFixed(2),
      net_profit_etb: avgNetProfit.toFixed(2),
    },
    projected_horizon_total: {
      revenue_etb: avgRevenue.times(horizonMonths).toFixed(2),
      net_profit_etb: avgNetProfit.times(horizonMonths).toFixed(2),
    },
    assumptions: [
      `Simple historical monthly average across ${pnlRows.length} month(s) from canonical v_monthly_pnl.`,
      'Includes delivery fees and quick_sales per migration 033.',
    ],
    limitations: [
      pnlRows.length < 3
        ? 'Low confidence: fewer than 3 historical months available, and partial current-month data may skew averages.'
        : 'Does not model seasonality or planned price/supplier cost changes.',
      'Estimates only — not guaranteed financial results.',
    ],
  };

  if (includeCashFlow && cfRows.length > 0) {
    const cfCount = new Decimal(cfRows.length);
    const avgCashIn = sumField(cfRows, 'cash_in').div(cfCount).toDecimalPlaces(2);
    const avgCashOut = sumField(cfRows, 'cash_out').div(cfCount).toDecimalPlaces(2);
    forecast.projected_monthly_cash_flow = {
      cash_in_etb: avgCashIn.toFixed(2),
      cash_out_etb: avgCashOut.toFixed(2),
      net_cash_flow_etb: avgCashIn.minus(avgCashOut).toFixed(2),
    };
  }

  return forecast;
}

/**
 * Read-only Retailer Payment & Overdue Risk Analysis (never modifies credit status).
 */
async function analyzeRetailerPaymentRisk({ limit = 15 } = {}) {
  const { rows } = await readOnlyQuery(
    `WITH quick_debt AS (
       SELECT retailer_id,
              SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0)) AS q_debt
       FROM quick_sales
       WHERE retailer_id IS NOT NULL AND COALESCE(status, 'active') = 'active'
       GROUP BY retailer_id
     ),
     last_pay AS (
       SELECT p.retailer_id, MAX(p.created_at) AS last_paid_at
       FROM payments p
       JOIN sales s ON s.sale_id = p.sale_id
       WHERE p.status = 'active' AND s.status <> 'voided'
       GROUP BY p.retailer_id
     )
     SELECT
       r.retailer_id,
       r.business_name,
       r.credit_limit,
       r.is_approved,
       (COALESCE(d.total_debt, 0) + COALESCE(qd.q_debt, 0))::numeric(14,2) AS total_debt,
       lp.last_paid_at::text AS last_paid_at,
       CASE WHEN lp.last_paid_at IS NOT NULL
            THEN EXTRACT(DAY FROM (NOW() - lp.last_paid_at))::int
            ELSE NULL END AS days_since_last_payment
     FROM retailers r
     LEFT JOIN v_retailer_debt d ON d.retailer_id = r.retailer_id
     LEFT JOIN quick_debt qd ON qd.retailer_id = r.retailer_id
     LEFT JOIN last_pay lp ON lp.retailer_id = r.retailer_id
     WHERE r.phone <> 'WALK-IN'
       AND (COALESCE(d.total_debt, 0) + COALESCE(qd.q_debt, 0)) > 0
     ORDER BY total_debt DESC
     LIMIT $1`,
    [limit]
  );

  const accounts = rows.map((r) => {
    const debt = new Decimal(r.total_debt || 0);
    const lim = new Decimal(r.credit_limit || 0);
    const utilizationPct = lim.gt(0) ? debt.div(lim).times(100).toDecimalPlaces(1).toNumber() : null;
    const daysSince = r.days_since_last_payment;

    let risk = 'low';
    if ((utilizationPct !== null && utilizationPct >= 90) || (daysSince !== null && daysSince >= 30)) {
      risk = 'high';
    } else if ((utilizationPct !== null && utilizationPct >= 70) || (daysSince !== null && daysSince >= 14)) {
      risk = 'medium';
    }

    return {
      retailer_id: r.retailer_id,
      business_name: r.business_name,
      total_debt_etb: debt.toFixed(2),
      credit_limit_etb: lim.toFixed(2),
      credit_utilization_pct: utilizationPct,
      days_since_last_payment: daysSince,
      risk_level: risk,
    };
  });

  return {
    is_estimate: false,
    as_of_date: addisTodayStr(),
    accounts_with_debt: accounts.length,
    accounts,
  };
}

module.exports = {
  readOnlyQuery,
  forecastDemand,
  forecastExpiryRisk,
  forecastFinancials,
  analyzeRetailerPaymentRisk,
};
