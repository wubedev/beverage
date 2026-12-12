'use strict';

/**
 * Report Service — Financial Analytics & Business Intelligence
 * Wube Beverage ERP
 *
 * Implements period-filtered analytics respecting Africa/Addis_Ababa timezone.
 * Handles dual ledgers (sales + quick_sales) without double-counting.
 * Canonical inventory FEFO cost allocation for accurate COGS and margins.
 */

const { query, getClient } = require('../conf/db.config');
const Decimal = require('decimal.js');
const AppError = require('../utils/AppError');
const { getOrderSchemaFlags } = require('../utils/deliverySchema');

/**
 * Resolves period bounds in UTC based on 'Africa/Addis_Ababa' local time.
 * Returns { startIso, endIso, prevStartIso, prevEndIso, label }
 */
function resolvePeriodBounds(period = 'this_month', customFrom = null, customTo = null) {
  // If custom date range is provided
  if (period === 'custom' && customFrom && customTo) {
    const startIso = `${customFrom}T00:00:00+03:00`;
    const endIso = `${customTo}T23:59:59.999+03:00`;
    return {
      startIso,
      endIso,
      startDateStr: customFrom,
      endDateStr: customTo,
      prevStartIso: null,
      prevEndIso: null,
      prevStartDateStr: null,
      prevEndDateStr: null,
      label: 'Custom Range',
    };
  }

  // Get current date components in Addis Ababa (UTC+3)
  const now = new Date();
  const eatOffsetMs = 3 * 60 * 60 * 1000;
  const eatNow = new Date(now.getTime() + eatOffsetMs);

  const year = eatNow.getUTCFullYear();
  const month = eatNow.getUTCMonth(); // 0-11
  const date = eatNow.getUTCDate();
  const dayOfWeek = (eatNow.getUTCDay() + 6) % 7; // 0=Mon, 6=Sun

  function fmtYMD(y, m, d) {
    const mm = String(m + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  }

  let startDateStr = '';
  let endDateStr = '';
  let prevStartDateStr = '';
  let prevEndDateStr = '';
  let label = '';

  switch (period) {
    case 'today': {
      startDateStr = fmtYMD(year, month, date);
      endDateStr = startDateStr;
      const prevDate = new Date(eatNow.getTime() - 24 * 60 * 60 * 1000);
      prevStartDateStr = fmtYMD(prevDate.getUTCFullYear(), prevDate.getUTCMonth(), prevDate.getUTCDate());
      prevEndDateStr = prevStartDateStr;
      label = 'Today';
      break;
    }
    case 'yesterday': {
      const yestDate = new Date(eatNow.getTime() - 24 * 60 * 60 * 1000);
      startDateStr = fmtYMD(yestDate.getUTCFullYear(), yestDate.getUTCMonth(), yestDate.getUTCDate());
      endDateStr = startDateStr;
      const dayBefore = new Date(eatNow.getTime() - 2 * 24 * 60 * 60 * 1000);
      prevStartDateStr = fmtYMD(dayBefore.getUTCFullYear(), dayBefore.getUTCMonth(), dayBefore.getUTCDate());
      prevEndDateStr = prevStartDateStr;
      label = 'Yesterday';
      break;
    }
    case 'this_week': {
      const monday = new Date(eatNow.getTime() - dayOfWeek * 24 * 60 * 60 * 1000);
      const sunday = new Date(monday.getTime() + 6 * 24 * 60 * 60 * 1000);
      startDateStr = fmtYMD(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
      endDateStr = fmtYMD(sunday.getUTCFullYear(), sunday.getUTCMonth(), sunday.getUTCDate());

      const prevMon = new Date(monday.getTime() - 7 * 24 * 60 * 60 * 1000);
      const prevSun = new Date(monday.getTime() - 1 * 24 * 60 * 60 * 1000);
      prevStartDateStr = fmtYMD(prevMon.getUTCFullYear(), prevMon.getUTCMonth(), prevMon.getUTCDate());
      prevEndDateStr = fmtYMD(prevSun.getUTCFullYear(), prevSun.getUTCMonth(), prevSun.getUTCDate());
      label = 'This Week';
      break;
    }
    case 'last_month': {
      const prevMonth = month === 0 ? 11 : month - 1;
      const prevMonthYear = month === 0 ? year - 1 : year;
      const lastDayPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth + 1, 0)).getUTCDate();
      startDateStr = fmtYMD(prevMonthYear, prevMonth, 1);
      endDateStr = fmtYMD(prevMonthYear, prevMonth, lastDayPrevMonth);

      const monthBefore = prevMonth === 0 ? 11 : prevMonth - 1;
      const yearBefore = prevMonth === 0 ? prevMonthYear - 1 : prevMonthYear;
      const lastDayBefore = new Date(Date.UTC(yearBefore, monthBefore + 1, 0)).getUTCDate();
      prevStartDateStr = fmtYMD(yearBefore, monthBefore, 1);
      prevEndDateStr = fmtYMD(yearBefore, monthBefore, lastDayBefore);
      label = 'Last Month';
      break;
    }
    case 'this_year': {
      startDateStr = fmtYMD(year, 0, 1);
      endDateStr = fmtYMD(year, 11, 31);
      prevStartDateStr = fmtYMD(year - 1, 0, 1);
      prevEndDateStr = fmtYMD(year - 1, 11, 31);
      label = 'This Year';
      break;
    }
    case 'this_month':
    default: {
      const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      startDateStr = fmtYMD(year, month, 1);
      endDateStr = fmtYMD(year, month, lastDay);

      const prevMonth = month === 0 ? 11 : month - 1;
      const prevMonthYear = month === 0 ? year - 1 : year;
      const lastDayPrev = new Date(Date.UTC(prevMonthYear, prevMonth + 1, 0)).getUTCDate();
      prevStartDateStr = fmtYMD(prevMonthYear, prevMonth, 1);
      prevEndDateStr = fmtYMD(prevMonthYear, prevMonth, lastDayPrev);
      label = 'This Month';
      break;
    }
  }

  const startIso = `${startDateStr}T00:00:00+03:00`;
  const endIso = `${endDateStr}T23:59:59.999+03:00`;
  const prevStartIso = prevStartDateStr ? `${prevStartDateStr}T00:00:00+03:00` : null;
  const prevEndIso = prevEndDateStr ? `${prevEndDateStr}T23:59:59.999+03:00` : null;

  return { startIso, endIso, prevStartIso, prevEndIso, label, startDateStr, endDateStr };
}

/**
 * 1. OVERVIEW & KPI DASHBOARD
 */
async function getOverviewAnalytics({ period = 'this_month', from = null, to = null, includeOwnerCash = true } = {}) {
  const { startIso, endIso, prevStartIso, prevEndIso, label, startDateStr, endDateStr } = resolvePeriodBounds(period, from, to);

  // Current period aggregates
  // Regular sales completed in period
  const regSalesQ = await query(`
    SELECT
      COUNT(DISTINCT s.sale_id)::int AS sales_count,
      COALESCE(SUM(s.subtotal), 0)::numeric(14,2) AS subtotal,
      COALESCE(SUM(s.delivery_fee), 0)::numeric(14,2) AS delivery_fee,
      COALESCE(SUM(s.total), 0)::numeric(14,2) AS total_sales,
      COALESCE(SUM(alloc.cogs), 0)::numeric(14,2) AS cogs
    FROM sales s
    LEFT JOIN (
      SELECT si.sale_id, SUM(sa.quantity * sa.unit_cost) AS cogs
      FROM sale_items si
      JOIN sale_allocations sa ON sa.sale_item_id = si.item_id
      GROUP BY si.sale_id
    ) alloc ON alloc.sale_id = s.sale_id
    WHERE s.status = 'completed'
      AND s.created_at >= $1 AND s.created_at <= $2
  `, [startIso, endIso]);

  // Quick sales in period (active only)
  const quickSalesQ = await query(`
    SELECT
      COUNT(*)::int AS quick_count,
      COALESCE(SUM(quantity_crate * price), 0)::numeric(14,2) AS subtotal,
      COALESCE(SUM(delivery_cost), 0)::numeric(14,2) AS delivery_fee,
      COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0)::numeric(14,2) AS total_sales,
      COALESCE(SUM(quantity_crate * COALESCE(unit_cost, 0)), 0)::numeric(14,2) AS cogs
    FROM quick_sales
    WHERE COALESCE(status, 'active') = 'active'
      AND created_at >= $1 AND created_at <= $2
  `, [startIso, endIso]);

  // Payments collected in period (active payments on non-voided regular sales + active quick_sales by method)
  const payRegQ = await query(`
    SELECT
      COALESCE(SUM(p.amount), 0)::numeric(14,2) AS total_collected,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'cash'), 0)::numeric(14,2) AS cash_collected,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'bank'), 0)::numeric(14,2) AS bank_collected,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'mobile'), 0)::numeric(14,2) AS mobile_collected,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'chapa'), 0)::numeric(14,2) AS chapa_collected
    FROM payments p
    JOIN sales s ON s.sale_id = p.sale_id
    WHERE p.status = 'active'
      AND s.status <> 'voided'
      AND p.created_at >= $1 AND p.created_at <= $2
  `, [startIso, endIso]);

  const payQuickQ = await query(`
    SELECT
      COALESCE(SUM(amount_paid), 0)::numeric(14,2) AS quick_collected,
      COALESCE(SUM(amount_paid) FILTER (WHERE COALESCE(payment_method, 'cash') IN ('cash', 'other')), 0)::numeric(14,2) AS cash_collected,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'bank'), 0)::numeric(14,2) AS bank_collected,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'mobile'), 0)::numeric(14,2) AS mobile_collected,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'chapa'), 0)::numeric(14,2) AS chapa_collected
    FROM quick_sales
    WHERE COALESCE(status, 'active') = 'active'
      AND created_at >= $1 AND created_at <= $2
  `, [startIso, endIso]);

  // Active Expenses in period (P&L includes all active expenses; cash outflows exclude unpaid credit)
  const expQ = await query(`
    SELECT
      COALESCE(SUM(amount), 0)::numeric(14,2) AS total_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method <> 'credit'), 0)::numeric(14,2) AS immediate_cash_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'cash'), 0)::numeric(14,2) AS cash_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method IN ('bank', 'mobile')), 0)::numeric(14,2) AS digital_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'credit'), 0)::numeric(14,2) AS credit_expenses
    FROM expenses
    WHERE status = 'active'
      AND expense_date >= $1::date AND expense_date <= $2::date
  `, [startDateStr, endDateStr]);

  const expPayQ = await query(`
    SELECT COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS credit_expense_payments
    FROM expense_payments ep
    JOIN expenses e ON e.expense_id = ep.expense_id
    WHERE e.status = 'active'
      AND ep.created_at >= $1 AND ep.created_at <= $2
  `, [startIso, endIso]);

  const withQ = await query(`
    SELECT COALESCE(SUM(amount), 0)::numeric(14,2) AS owner_withdrawals
    FROM owner_withdrawals
    WHERE withdrawal_date >= $1::date AND withdrawal_date <= $2::date
  `, [startDateStr, endDateStr]);

  const balQ = await query(`SELECT * FROM v_balance_snapshot`);

  // Approved damage loss in period
  const dmgQ = await query(`
    SELECT
      COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity)), 0)::numeric(14,2) AS damage_loss
    FROM damage_reports d
    JOIN stock_batches sb ON sb.batch_id = d.batch_id
    WHERE d.status = 'approved'
      AND d.approved_at >= $1 AND d.approved_at <= $2
  `, [startIso, endIso]);

  // Total Outstanding Customer Credit in DB (Overall Standing)
  const debtQ = await query(`
    SELECT
      COALESCE(SUM(d.total_debt), 0) + COALESCE(SUM(qd.quick_debt), 0) AS total_outstanding_credit,
      COUNT(*) FILTER (WHERE (COALESCE(d.total_debt, 0) + COALESCE(qd.quick_debt, 0)) > 0)::int AS debtors_count
    FROM retailers r
    LEFT JOIN v_retailer_debt d ON d.retailer_id = r.retailer_id
    LEFT JOIN (
      SELECT retailer_id,
             SUM(GREATEST((quantity_crate * price + COALESCE(delivery_cost, 0)) - amount_paid, 0)) AS quick_debt
      FROM quick_sales
      WHERE retailer_id IS NOT NULL AND COALESCE(status, 'active') = 'active'
      GROUP BY retailer_id
    ) qd ON qd.retailer_id = r.retailer_id
    WHERE r.phone != 'WALK-IN'
  `);

  // Previous period comparison (if available)
  let prevGrossSales = 0;
  let prevNetProfit = 0;
  if (prevStartIso && prevEndIso) {
    const pReg = await query(`
      SELECT COALESCE(SUM(total), 0) AS total, COALESCE(SUM(alloc.cogs), 0) AS cogs
      FROM sales s
      LEFT JOIN (
        SELECT si.sale_id, SUM(sa.quantity * sa.unit_cost) AS cogs
        FROM sale_items si JOIN sale_allocations sa ON sa.sale_item_id = si.item_id GROUP BY si.sale_id
      ) alloc ON alloc.sale_id = s.sale_id
      WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
    `, [prevStartIso, prevEndIso]);

    const pQuick = await query(`
      SELECT COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0) AS total
      FROM quick_sales WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
    `, [prevStartIso, prevEndIso]);

    prevGrossSales = new Decimal(pReg.rows[0].total || 0)
      .plus(new Decimal(pQuick.rows[0].total || 0))
      .toDecimalPlaces(2)
      .toNumber();
  }

  const reg = regSalesQ.rows[0];
  const qk = quickSalesQ.rows[0];
  const pr = payRegQ.rows[0];
  const pq = payQuickQ.rows[0];
  const ex = expQ.rows[0];
  const ep = expPayQ.rows[0];
  const ow = withQ.rows[0];
  const bal = balQ.rows[0] || {};
  const dm = dmgQ.rows[0];
  const dt = debtQ.rows[0];

  const dec = (v) => new Decimal(v || 0);
  const grossSalesD = dec(reg.total_sales).plus(dec(qk.total_sales));
  const deliveryRevenueD = dec(reg.delivery_fee).plus(dec(qk.delivery_fee));
  const salesCount = Number(reg.sales_count) + Number(qk.quick_count);
  const cogsD = dec(reg.cogs).plus(dec(qk.cogs));
  const grossProfitD = grossSalesD.minus(cogsD);
  const operatingExpensesD = dec(ex.total_expenses);
  const damageLossD = dec(dm.damage_loss);
  const netProfitD = grossProfitD.minus(operatingExpensesD).minus(damageLossD);
  const cashCollectedD = dec(pr.total_collected).plus(dec(pq.quick_collected));

  const grossSales = grossSalesD.toDecimalPlaces(2).toNumber();
  const deliveryRevenue = deliveryRevenueD.toDecimalPlaces(2).toNumber();
  const cogs = cogsD.toDecimalPlaces(2).toNumber();
  const grossProfit = grossProfitD.toDecimalPlaces(2).toNumber();
  const operatingExpenses = operatingExpensesD.toDecimalPlaces(2).toNumber();
  const damageLoss = damageLossD.toDecimalPlaces(2).toNumber();
  const netProfit = netProfitD.toDecimalPlaces(2).toNumber();
  const profitMargin = grossSalesD.gt(0)
    ? netProfitD.div(grossSalesD).times(100).toDecimalPlaces(2).toNumber()
    : 0;
  const cashCollected = cashCollectedD.toDecimalPlaces(2).toNumber();

  return {
    period: {
      key: period,
      label,
      start: startIso,
      end: endIso,
    },
    kpis: {
      gross_sales: grossSales,
      cash_collected: cashCollected,
      outstanding_credit: dec(dt.total_outstanding_credit).toDecimalPlaces(2).toNumber(),
      debtors_count: Number(dt.debtors_count || 0),
      cost_of_goods_sold: cogs,
      operating_expenses: operatingExpenses,
      damage_loss: damageLoss,
      gross_profit: grossProfit,
      net_profit: netProfit,
      profit_margin: profitMargin,
      sales_count: salesCount,
      delivery_revenue: deliveryRevenue,
      ...(includeOwnerCash ? {
        owner_withdrawals: dec(ow.owner_withdrawals).toDecimalPlaces(2).toNumber(),
        available_cash: dec(bal.available_cash).toDecimalPlaces(2).toNumber(),
      } : {}),
      cash_expenses_paid: dec(ex.immediate_cash_expenses).plus(dec(ep.credit_expense_payments)).toDecimalPlaces(2).toNumber(),
      total_payable: dec(bal.total_payable).toDecimalPlaces(2).toNumber(),
      supplier_payable: dec(bal.supplier_payable).toDecimalPlaces(2).toNumber(),
      expense_payable: dec(bal.expense_payable).toDecimalPlaces(2).toNumber(),
      inventory_value: dec(bal.inventory_value).toDecimalPlaces(2).toNumber(),
      prev_gross_sales: prevGrossSales,
      prev_sales_diff: prevGrossSales > 0
        ? grossSalesD.minus(prevGrossSales).div(prevGrossSales).times(100).toDecimalPlaces(2).toNumber()
        : null,
    },
    collection_split: {
      cash: dec(pr.cash_collected).plus(dec(pq.cash_collected)).toDecimalPlaces(2).toNumber(),
      bank: dec(pr.bank_collected).plus(dec(pq.bank_collected)).toDecimalPlaces(2).toNumber(),
      mobile: dec(pr.mobile_collected).plus(dec(pq.mobile_collected)).toDecimalPlaces(2).toNumber(),
      chapa: dec(pr.chapa_collected).plus(dec(pq.chapa_collected)).toDecimalPlaces(2).toNumber(),
    },
  };
}

/**
 * 2. SALES TRENDS & ANALYTICS
 */
async function getSalesAnalytics({ period = 'this_month', from = null, to = null } = {}) {
  const { startIso, endIso } = resolvePeriodBounds(period, from, to);

  // Daily trend in period (using Africa/Addis_Ababa local dates)
  const { rows: dailyTrend } = await query(`
    WITH reg_daily AS (
      SELECT
        DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa') AS day,
        COUNT(*)::int AS count,
        SUM(total)::numeric(14,2) AS total,
        SUM(subtotal)::numeric(14,2) AS subtotal,
        SUM(delivery_fee)::numeric(14,2) AS delivery
      FROM sales
      WHERE status = 'completed' AND created_at >= $1 AND created_at <= $2
      GROUP BY DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa')
    ),
    quick_daily AS (
      SELECT
        DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa') AS day,
        COUNT(*)::int AS count,
        SUM(quantity_crate * price + COALESCE(delivery_cost, 0))::numeric(14,2) AS total,
        SUM(quantity_crate * price)::numeric(14,2) AS subtotal,
        SUM(COALESCE(delivery_cost, 0))::numeric(14,2) AS delivery
      FROM quick_sales
      WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
      GROUP BY DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa')
    )
    SELECT
      COALESCE(r.day, q.day) AS sale_date,
      (COALESCE(r.count, 0) + COALESCE(q.count, 0))::int AS num_sales,
      (COALESCE(r.total, 0) + COALESCE(q.total, 0))::numeric(14,2) AS total_revenue,
      (COALESCE(r.subtotal, 0) + COALESCE(q.subtotal, 0))::numeric(14,2) AS product_revenue,
      (COALESCE(r.delivery, 0) + COALESCE(q.delivery, 0))::numeric(14,2) AS delivery_revenue
    FROM reg_daily r
    FULL OUTER JOIN quick_daily q ON q.day = r.day
    ORDER BY sale_date ASC
  `, [startIso, endIso]);

  // Sales by Category with explicit units: Soft Drinks (Crates), Water (Dozens), Juice (Dozens)
  const { rows: byCategory } = await query(`
    WITH reg_cat AS (
      SELECT
        c.name AS category_name,
        COUNT(DISTINCT s.sale_id)::int AS count,
        SUM(si.quantity)::numeric(14,2) AS quantity,
        SUM(si.line_total)::numeric(14,2) AS revenue
      FROM sale_items si
      JOIN products p ON p.product_id = si.product_id
      JOIN categories c ON c.category_id = p.category_id
      JOIN sales s ON s.sale_id = si.sale_id
      WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
      GROUP BY c.name
    ),
    quick_cat AS (
      SELECT
        category AS category_name,
        COUNT(*)::int AS count,
        SUM(quantity_crate)::numeric(14,2) AS quantity,
        SUM(quantity_crate * price)::numeric(14,2) AS revenue
      FROM quick_sales
      WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
      GROUP BY category
    )
    SELECT
      COALESCE(r.category_name, q.category_name) AS category_name,
      (COALESCE(r.count, 0) + COALESCE(q.count, 0))::int AS sales_count,
      (COALESCE(r.quantity, 0) + COALESCE(q.quantity, 0))::numeric(14,2) AS total_quantity,
      (COALESCE(r.revenue, 0) + COALESCE(q.revenue, 0))::numeric(14,2) AS total_revenue,
      CASE
        WHEN COALESCE(r.category_name, q.category_name) = 'Soft Drinks' THEN 'Crates'
        WHEN COALESCE(r.category_name, q.category_name) = 'Water' THEN 'Dozens'
        WHEN COALESCE(r.category_name, q.category_name) = 'Juice' THEN 'Dozens'
        ELSE 'Units'
      END AS unit
    FROM reg_cat r
    FULL OUTER JOIN quick_cat q ON q.category_name = r.category_name
    ORDER BY total_revenue DESC
  `, [startIso, endIso]);

  // Top Selling Products in period
  const { rows: topProducts } = await query(`
    SELECT
      p.product_id,
      p.name AS product_name,
      p.size,
      c.name AS category_name,
      b.name AS brand_name,
      SUM(si.quantity)::int AS units_sold,
      SUM(si.line_total)::numeric(14,2) AS revenue,
      CASE
        WHEN c.name = 'Soft Drinks' THEN 'Crates'
        WHEN c.name = 'Water' THEN 'Dozens'
        WHEN c.name = 'Juice' THEN 'Dozens'
        ELSE 'Units'
      END AS unit
    FROM sale_items si
    JOIN products p ON p.product_id = si.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    JOIN sales s ON s.sale_id = si.sale_id
    WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
    GROUP BY p.product_id, p.name, p.size, c.name, b.name
    ORDER BY revenue DESC
    LIMIT 10
  `, [startIso, endIso]);

  // Slow Moving / Zero Sales active products
  const { rows: slowProducts } = await query(`
    SELECT
      p.product_id,
      p.name AS product_name,
      c.name AS category_name,
      b.name AS brand_name,
      COALESCE(SUM(sb.quantity_on_hand), 0)::int AS current_stock,
      COALESCE(sold.qty, 0)::int AS period_sold
    FROM products p
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
    LEFT JOIN (
      SELECT si.product_id, SUM(si.quantity) AS qty
      FROM sale_items si
      JOIN sales s ON s.sale_id = si.sale_id
      WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
      GROUP BY si.product_id
    ) sold ON sold.product_id = p.product_id
    WHERE p.is_active = true
    GROUP BY p.product_id, p.name, c.name, b.name, sold.qty
    ORDER BY period_sold ASC, current_stock DESC
    LIMIT 10
  `, [startIso, endIso]);

  // Top Customers / Retailers by period sales
  const { rows: topRetailers } = await query(`
    WITH reg_ret AS (
      SELECT s.retailer_id, COUNT(*)::int AS count, SUM(s.total)::numeric(14,2) AS total
      FROM sales s
      WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
      GROUP BY s.retailer_id
    ),
    quick_ret AS (
      SELECT retailer_id, COUNT(*)::int AS count, SUM(quantity_crate * price + COALESCE(delivery_cost, 0))::numeric(14,2) AS total
      FROM quick_sales
      WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2 AND retailer_id IS NOT NULL
      GROUP BY retailer_id
    )
    SELECT
      r.retailer_id,
      r.business_name,
      r.phone,
      r.is_approved,
      (COALESCE(reg.count, 0) + COALESCE(qk.count, 0))::int AS sales_count,
      (COALESCE(reg.total, 0) + COALESCE(qk.total, 0))::numeric(14,2) AS period_spend
    FROM retailers r
    LEFT JOIN reg_ret reg ON reg.retailer_id = r.retailer_id
    LEFT JOIN quick_ret qk ON qk.retailer_id = r.retailer_id
    WHERE (COALESCE(reg.total, 0) + COALESCE(qk.total, 0)) > 0
    ORDER BY period_spend DESC
    LIMIT 10
  `, [startIso, endIso]);

  return {
    daily_trend: dailyTrend.map(d => ({
      ...d,
      num_sales: Number(d.num_sales),
      total_revenue: Number(d.total_revenue),
      product_revenue: Number(d.product_revenue),
      delivery_revenue: Number(d.delivery_revenue),
    })),
    by_category: byCategory.map(c => ({
      ...c,
      sales_count: Number(c.sales_count),
      total_quantity: Number(c.total_quantity),
      total_revenue: Number(c.total_revenue),
    })),
    top_products: topProducts.map(p => ({
      ...p,
      units_sold: Number(p.units_sold),
      revenue: Number(p.revenue),
    })),
    slow_products: slowProducts.map(p => ({
      ...p,
      current_stock: Number(p.current_stock),
      period_sold: Number(p.period_sold),
    })),
    top_retailers: topRetailers.map(r => ({
      ...r,
      sales_count: Number(r.sales_count),
      period_spend: Number(r.period_spend),
    })),
  };
}

/**
 * 3. FINANCIAL PROFITABILITY & CASH FLOW STATEMENT
 */
async function getFinancialStatement({ period = 'this_month', from = null, to = null, includeOwnerCash = true } = {}) {
  const { startIso, endIso, startDateStr, endDateStr, label } = resolvePeriodBounds(period, from, to);

  // P&L Metrics
  const regQ = await query(`
    SELECT
      COALESCE(SUM(s.subtotal), 0)::numeric(14,2) AS net_product_sales,
      COALESCE(SUM(s.delivery_fee), 0)::numeric(14,2) AS delivery_revenue,
      COALESCE(SUM(s.total), 0)::numeric(14,2) AS total_revenue,
      COALESCE(SUM(alloc.cogs), 0)::numeric(14,2) AS cogs
    FROM sales s
    LEFT JOIN (
      SELECT si.sale_id, SUM(sa.quantity * sa.unit_cost) AS cogs
      FROM sale_items si JOIN sale_allocations sa ON sa.sale_item_id = si.item_id GROUP BY si.sale_id
    ) alloc ON alloc.sale_id = s.sale_id
    WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
  `, [startIso, endIso]);

  const qkQ = await query(`
    SELECT
      COALESCE(SUM(quantity_crate * price), 0)::numeric(14,2) AS net_product_sales,
      COALESCE(SUM(delivery_cost), 0)::numeric(14,2) AS delivery_revenue,
      COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0)::numeric(14,2) AS total_revenue,
      COALESCE(SUM(quantity_crate * COALESCE(unit_cost, 0)), 0)::numeric(14,2) AS cogs
    FROM quick_sales
    WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
  `, [startIso, endIso]);

  const expQ = await query(`
    SELECT
      COALESCE(SUM(amount), 0)::numeric(14,2) AS total_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method <> 'credit'), 0)::numeric(14,2) AS immediate_cash_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'cash'), 0)::numeric(14,2) AS cash_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'bank'), 0)::numeric(14,2) AS bank_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'mobile'), 0)::numeric(14,2) AS mobile_expenses,
      COALESCE(SUM(amount) FILTER (WHERE payment_method = 'credit'), 0)::numeric(14,2) AS credit_expenses
    FROM expenses
    WHERE status = 'active' AND expense_date >= $1::date AND expense_date <= $2::date
  `, [startDateStr, endDateStr]);

  const expPayQ = await query(`
    SELECT COALESCE(SUM(ep.amount), 0)::numeric(14,2) AS credit_expense_payments
    FROM expense_payments ep
    JOIN expenses e ON e.expense_id = ep.expense_id
    WHERE e.status = 'active' AND ep.created_at >= $1 AND ep.created_at <= $2
  `, [startIso, endIso]);

  const balQ = await query(`SELECT * FROM v_balance_snapshot`);

  const dmgQ = await query(`
    SELECT COALESCE(SUM(COALESCE(d.damage_value, sb.unit_cost * d.quantity)), 0)::numeric(14,2) AS damage_loss
    FROM damage_reports d
    JOIN stock_batches sb ON sb.batch_id = d.batch_id
    WHERE d.status = 'approved' AND d.approved_at >= $1 AND d.approved_at <= $2
  `, [startIso, endIso]);

  // Cash Inflows: Active customer payments (from non-voided regular sales) + active quick sales by method
  const payInQ = await query(`
    SELECT
      COALESCE(SUM(p.amount), 0)::numeric(14,2) AS regular_payments,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'cash'), 0)::numeric(14,2) AS cash_in,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'bank'), 0)::numeric(14,2) AS bank_in,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'mobile'), 0)::numeric(14,2) AS mobile_in,
      COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'chapa'), 0)::numeric(14,2) AS chapa_in
    FROM payments p
    JOIN sales s ON s.sale_id = p.sale_id
    WHERE p.status = 'active' AND s.status <> 'voided'
      AND p.created_at >= $1 AND p.created_at <= $2
  `, [startIso, endIso]);

  const quickPayQ = await query(`
    SELECT
      COALESCE(SUM(amount_paid), 0)::numeric(14,2) AS quick_cash_in,
      COALESCE(SUM(amount_paid) FILTER (WHERE COALESCE(payment_method, 'cash') IN ('cash', 'other')), 0)::numeric(14,2) AS cash_in,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'bank'), 0)::numeric(14,2) AS bank_in,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'mobile'), 0)::numeric(14,2) AS mobile_in,
      COALESCE(SUM(amount_paid) FILTER (WHERE payment_method = 'chapa'), 0)::numeric(14,2) AS chapa_in
    FROM quick_sales
    WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
  `, [startIso, endIso]);

  // Cash Outflows: Supplier payments + Expenses + Owner Withdrawals
  const supPayQ = await query(`
    SELECT COALESCE(SUM(amount), 0)::numeric(14,2) AS supplier_payments
    FROM supplier_payments
    WHERE created_at >= $1 AND created_at <= $2
  `, [startIso, endIso]);

  const withQ = await query(`
    SELECT COALESCE(SUM(amount), 0)::numeric(14,2) AS owner_withdrawals
    FROM owner_withdrawals
    WHERE withdrawal_date >= $1::date AND withdrawal_date <= $2::date
  `, [startDateStr, endDateStr]);

  const r = regQ.rows[0];
  const q = qkQ.rows[0];
  const e = expQ.rows[0];
  const ep = expPayQ.rows[0];
  const bal = balQ.rows[0] || {};
  const d = dmgQ.rows[0];
  const pi = payInQ.rows[0];
  const pq = quickPayQ.rows[0];
  const sp = supPayQ.rows[0];
  const ow = withQ.rows[0];

  const dec = (v) => new Decimal(v || 0);
  const netProductSalesD = dec(r.net_product_sales).plus(dec(q.net_product_sales));
  const deliveryRevenueD = dec(r.delivery_revenue).plus(dec(q.delivery_revenue));
  const grossSalesRevenueD = dec(r.total_revenue).plus(dec(q.total_revenue));
  const cogsD = dec(r.cogs).plus(dec(q.cogs));
  const grossProfitD = grossSalesRevenueD.minus(cogsD);
  const operatingExpensesD = dec(e.total_expenses);
  const damageLossD = dec(d.damage_loss);
  const netProfitD = grossProfitD.minus(operatingExpensesD).minus(damageLossD);

  const netProductSales = netProductSalesD.toDecimalPlaces(2).toNumber();
  const deliveryRevenue = deliveryRevenueD.toDecimalPlaces(2).toNumber();
  const grossSalesRevenue = grossSalesRevenueD.toDecimalPlaces(2).toNumber();
  const cogs = cogsD.toDecimalPlaces(2).toNumber();
  const grossProfit = grossProfitD.toDecimalPlaces(2).toNumber();
  const operatingExpenses = operatingExpensesD.toDecimalPlaces(2).toNumber();
  const damageLoss = damageLossD.toDecimalPlaces(2).toNumber();
  const netProfit = netProfitD.toDecimalPlaces(2).toNumber();
  const profitMargin = grossSalesRevenueD.gt(0)
    ? netProfitD.div(grossSalesRevenueD).times(100).toDecimalPlaces(2).toNumber()
    : 0;

  const cashExpensesPaidD = dec(e.immediate_cash_expenses).plus(dec(ep.credit_expense_payments));
  const cashExpensesPaid = cashExpensesPaidD.toDecimalPlaces(2).toNumber();
  const totalCashInD = dec(pi.regular_payments).plus(dec(pq.quick_cash_in));
  const totalCashOutD = dec(sp.supplier_payments).plus(cashExpensesPaidD).plus(dec(ow.owner_withdrawals));
  const totalCashIn = totalCashInD.toDecimalPlaces(2).toNumber();
  const totalCashOut = totalCashOutD.toDecimalPlaces(2).toNumber();
  const netCashFlow = totalCashInD.minus(totalCashOutD).toDecimalPlaces(2).toNumber();

  return {
    period: { label, start: startIso, end: endIso },
    income_statement: {
      net_product_sales: netProductSales,
      delivery_revenue: deliveryRevenue,
      gross_sales_revenue: grossSalesRevenue,
      cost_of_goods_sold: cogs,
      gross_profit: grossProfit,
      operating_expenses: operatingExpenses,
      damage_loss: damageLoss,
      net_profit: netProfit,
      profit_margin: profitMargin,
    },
    ...(includeOwnerCash ? {
      cash_flow_statement: {
        cash_inflows: {
          total: totalCashIn,
          cash_received: dec(pi.cash_in).plus(dec(pq.cash_in)).toDecimalPlaces(2).toNumber(),
          bank_transfers: dec(pi.bank_in).plus(dec(pq.bank_in)).toDecimalPlaces(2).toNumber(),
          mobile_money: dec(pi.mobile_in).plus(dec(pq.mobile_in)).toDecimalPlaces(2).toNumber(),
          chapa_online: dec(pi.chapa_in).plus(dec(pq.chapa_in)).toDecimalPlaces(2).toNumber(),
        },
        cash_outflows: {
          total: totalCashOut,
          supplier_payments: dec(sp.supplier_payments).toDecimalPlaces(2).toNumber(),
          operating_expenses: cashExpensesPaid,
          owner_withdrawals: dec(ow.owner_withdrawals).toDecimalPlaces(2).toNumber(),
        },
        net_cash_flow: netCashFlow,
        available_cash: dec(bal.available_cash).toDecimalPlaces(2).toNumber(),
      },
    } : {}),
    balance_sheet: {
      ...(includeOwnerCash ? {
        available_cash: dec(bal.available_cash).toDecimalPlaces(2).toNumber(),
      } : {}),
      inventory_value: dec(bal.inventory_value).toDecimalPlaces(2).toNumber(),
      total_receivable: dec(bal.total_receivable).toDecimalPlaces(2).toNumber(),
      supplier_payable: dec(bal.supplier_payable).toDecimalPlaces(2).toNumber(),
      expense_payable: dec(bal.expense_payable).toDecimalPlaces(2).toNumber(),
      total_payable: dec(bal.total_payable).toDecimalPlaces(2).toNumber(),
    },
  };
}

/**
 * 4. INVENTORY & STOCK VALUATION
 */
async function getStockAnalytics() {
  const { rows: summary } = await query(`
    SELECT
      COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost) FILTER (WHERE p.is_active = true), 0)::numeric(14,2) AS active_inventory_value,
      COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost) FILTER (WHERE p.is_active = false), 0)::numeric(14,2) AS inactive_inventory_value,
      COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost), 0)::numeric(14,2) AS total_inventory_value_including_inactive,
      COALESCE(SUM(sb.quantity_on_hand) FILTER (WHERE p.is_active = true), 0)::int AS active_units_on_hand,
      COALESCE(SUM(sb.quantity_on_hand) FILTER (WHERE p.is_active = false), 0)::int AS inactive_units_on_hand,
      COUNT(DISTINCT sb.product_id) FILTER (WHERE p.is_active = true)::int AS active_products_count,
      COUNT(sb.batch_id) FILTER (WHERE p.is_active = true AND sb.quantity_on_hand > 0 AND sb.expiry_date <= CURRENT_DATE)::int AS expired_batches_count,
      COUNT(sb.batch_id) FILTER (WHERE p.is_active = true AND sb.quantity_on_hand > 0 AND sb.expiry_date > CURRENT_DATE AND sb.expiry_date <= CURRENT_DATE + INTERVAL '30 days')::int AS near_expiry_batches_count
    FROM stock_batches sb
    JOIN products p ON p.product_id = sb.product_id
  `);

  // Stock by active category (using configured category_unit rather than hardcoded names)
  const { rows: byCategory } = await query(`
    SELECT
      c.name AS category_name,
      COALESCE(SUM(sb.quantity_on_hand), 0)::int AS quantity_on_hand,
      COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost), 0)::numeric(14,2) AS valuation,
      CASE
        WHEN c.category_unit = 'Crate' THEN 'Crates'
        WHEN c.category_unit = 'Dozen' THEN 'Dozens'
        ELSE COALESCE(c.category_unit::text, 'Units')
      END AS unit
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.category_id AND p.is_active = true
    LEFT JOIN stock_batches sb ON sb.product_id = p.product_id AND sb.quantity_on_hand > 0
    WHERE COALESCE(c.is_active, true) = true
    GROUP BY c.category_id, c.name, c.category_unit
    ORDER BY valuation DESC, c.name ASC
  `);

  // Expiring and critical batches
  const { rows: expiringBatches } = await query(`
    SELECT
      sb.batch_id,
      p.name AS product_name,
      b.name AS brand_name,
      c.name AS category_name,
      sb.quantity_on_hand,
      sb.unit_cost,
      (sb.quantity_on_hand * sb.unit_cost)::numeric(14,2) AS batch_value,
      sb.expiry_date,
      (sb.expiry_date - CURRENT_DATE) AS days_until_expiry,
      CASE
        WHEN sb.expiry_date <= CURRENT_DATE THEN 'Expired'
        WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '7 days' THEN 'Critical'
        WHEN sb.expiry_date <= CURRENT_DATE + INTERVAL '30 days' THEN 'Warning'
        ELSE 'Notice'
      END AS risk_tier
    FROM stock_batches sb
    JOIN products p ON p.product_id = sb.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b ON b.brand_id = p.brand_id
    WHERE sb.quantity_on_hand > 0 AND sb.expiry_date <= CURRENT_DATE + INTERVAL '60 days'
    ORDER BY sb.expiry_date ASC
    LIMIT 20
  `);

  return {
    summary: {
      inventory_value: Number(summary[0].active_inventory_value || 0),
      active_inventory_value: Number(summary[0].active_inventory_value || 0),
      inactive_inventory_value: Number(summary[0].inactive_inventory_value || 0),
      total_inventory_value_including_inactive: Number(summary[0].total_inventory_value_including_inactive || 0),
      total_units: Number(summary[0].active_units_on_hand || 0),
      inactive_units: Number(summary[0].inactive_units_on_hand || 0),
      active_products: Number(summary[0].active_products_count || 0),
      expired_batches: Number(summary[0].expired_batches_count || 0),
      near_expiry_batches: Number(summary[0].near_expiry_batches_count || 0),
    },
    by_category: byCategory.map(c => ({
      category_name: c.category_name,
      quantity_on_hand: Number(c.quantity_on_hand || 0),
      valuation: Number(c.valuation || 0),
      unit: c.unit,
    })),
    expiring_batches: expiringBatches.map(b => ({
      ...b,
      quantity_on_hand: Number(b.quantity_on_hand),
      unit_cost: Number(b.unit_cost),
      batch_value: Number(b.batch_value),
      days_until_expiry: Number(b.days_until_expiry),
    })),
  };
}

/**
 * 5. SUPPLIER & PROCUREMENT ANALYTICS
 */
async function getSupplierAnalytics({ period = 'this_month', from = null, to = null } = {}) {
  const { startIso, endIso } = resolvePeriodBounds(period, from, to);

  const { rows: suppliers } = await query(`
    SELECT
      s.supplier_id,
      s.name AS supplier_name,
      s.phone,
      COALESCE(vd.total_debt, 0)::numeric(14,2) AS outstanding_balance,
      COALESCE(p_curr.count, 0)::int AS period_purchase_count,
      COALESCE(p_curr.total, 0)::numeric(14,2) AS period_purchase_amount,
      COALESCE(p_all.total, 0)::numeric(14,2) AS lifetime_purchase_amount
    FROM suppliers s
    LEFT JOIN v_supplier_debt vd ON vd.supplier_id = s.supplier_id
    LEFT JOIN (
      SELECT supplier_id, COUNT(*)::int AS count, SUM(total_cost)::numeric(14,2) AS total
      FROM purchases
      WHERE status != 'voided' AND created_at >= $1 AND created_at <= $2
      GROUP BY supplier_id
    ) p_curr ON p_curr.supplier_id = s.supplier_id
    LEFT JOIN (
      SELECT supplier_id, SUM(total_cost)::numeric(14,2) AS total
      FROM purchases
      WHERE status != 'voided'
      GROUP BY supplier_id
    ) p_all ON p_all.supplier_id = s.supplier_id
    ORDER BY period_purchase_amount DESC, outstanding_balance DESC
  `, [startIso, endIso]);

  const totalPeriodPurchases = suppliers.reduce((sum, s) => sum + Number(s.period_purchase_amount || 0), 0);
  const totalOutstandingSupplierDebt = suppliers.reduce((sum, s) => sum + Number(s.outstanding_balance || 0), 0);

  return {
    total_period_purchases: totalPeriodPurchases,
    total_outstanding_supplier_debt: totalOutstandingSupplierDebt,
    suppliers: suppliers.map(s => ({
      ...s,
      outstanding_balance: Number(s.outstanding_balance),
      period_purchase_count: Number(s.period_purchase_count),
      period_purchase_amount: Number(s.period_purchase_amount),
      lifetime_purchase_amount: Number(s.lifetime_purchase_amount),
    })),
  };
}

// ── Legacy Compatibility Functions ───────────────────────────────────────────

async function getDashboardKpis({ includeOwnerCash = true } = {}) {
  const { rows } = await query('SELECT * FROM v_dashboard_kpis');
  const row = rows[0] || {};
  if (!includeOwnerCash) {
    const { available_cash, ...safeRow } = row;
    return safeRow;
  }
  return row;
}

async function getMonthlyPnl({ month } = {}) {
  if (month) {
    const { rows: snapshot } = await query('SELECT * FROM monthly_snapshots WHERE month = $1', [month]);
    if (snapshot.length > 0) return snapshot[0];
    const { rows: live } = await query('SELECT * FROM v_monthly_pnl WHERE month = $1', [month]);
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
  const { rows } = await query('SELECT * FROM v_product_profit ORDER BY total_revenue DESC LIMIT $1', [n]);
  return rows;
}

async function getDebtors() {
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
    WHERE (COALESCE(d.total_debt, 0) + COALESCE(qd.quick_debt, 0)) > 0
    ORDER BY total_debt DESC
  `);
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

async function getMonthlySnapshots({ includeCashFlow = true } = {}) {
  const { rows } = await query('SELECT * FROM monthly_snapshots ORDER BY month DESC');
  if (!includeCashFlow) {
    return rows.map(({ cash_in, cash_out, cash_flow, ...safe }) => safe);
  }
  return rows;
}

/**
 * 6. UNIFIED ROLE-SCOPED ADMIN / MANAGER / STAFF DASHBOARD SUMMARY
 * Strictly omits restricted financial metrics on the backend by role:
 *  - admin: full business, P&L, cash flow, available cash, inventory & operations
 *  - manager: business, P&L, debt, inventory & operations (NO available_cash, withdrawals, cash_flow)
 *  - staff: operational metrics ONLY (NO revenue, COGS, profit, expenses, debt, purchase cost, inventory valuation, or cash)
 */
async function getDashboardSummary({ role, period = 'this_month', from = null, to = null } = {}) {
  if (!['admin', 'manager', 'staff'].includes(role)) {
    throw new AppError(403, 'FORBIDDEN', 'Unauthorized role for business dashboard');
  }
  const canViewFinancials = role === 'admin' || role === 'manager';
  const isOwner = role === 'admin';

  const todayBounds = resolvePeriodBounds('today');
  const periodBounds = resolvePeriodBounds(period, from, to);

  // Today's sales & purchases (counts & units for all; monetary totals only for admin/manager)
  const [todayRegSalesQ, todayQuickSalesQ, todayPurchasesQ] = await Promise.all([
    query(
      `SELECT
         COUNT(DISTINCT s.sale_id)::int AS count,
         COALESCE(SUM(si.quantity), 0)::int AS units_sold,
         COALESCE(SUM(s.total), 0)::numeric(14,2) AS total_amount
       FROM sales s
       LEFT JOIN (
         SELECT sale_id, SUM(quantity)::int AS quantity FROM sale_items GROUP BY sale_id
       ) si ON si.sale_id = s.sale_id
       WHERE s.status = 'completed'
         AND s.created_at >= $1 AND s.created_at <= $2`,
      [todayBounds.startIso, todayBounds.endIso]
    ),
    query(
      `SELECT
         COUNT(*)::int AS count,
         COALESCE(SUM(quantity_crate), 0)::int AS units_sold,
         COALESCE(SUM(quantity_crate * price + COALESCE(delivery_cost, 0)), 0)::numeric(14,2) AS total_amount
       FROM quick_sales
       WHERE COALESCE(status, 'active') = 'active'
         AND created_at >= $1 AND created_at <= $2`,
      [todayBounds.startIso, todayBounds.endIso]
    ),
    query(
      `SELECT
         COUNT(DISTINCT pu.purchase_id)::int AS count,
         COALESCE(SUM(pi.quantity), 0)::int AS units_received,
         COALESCE(SUM(pu.total_cost), 0)::numeric(14,2) AS total_cost
       FROM purchases pu
       LEFT JOIN (
         SELECT purchase_id, SUM(quantity)::int AS quantity FROM purchase_items GROUP BY purchase_id
       ) pi ON pi.purchase_id = pu.purchase_id
       WHERE pu.status != 'voided'
         AND pu.created_at >= $1 AND pu.created_at <= $2`,
      [todayBounds.startIso, todayBounds.endIso]
    ),
  ]);

  // Adjust regular sales total query accurately (JOIN above would multiply s.total if ungrouped; already grouped in si subquery!)
  const trs = todayRegSalesQ.rows[0];
  const tqs = todayQuickSalesQ.rows[0];
  const tp = todayPurchasesQ.rows[0];

  const todaySummary = {
    date: todayBounds.startDateStr,
    sales_count: Number(trs.count || 0) + Number(tqs.count || 0),
    units_sold: Number(trs.units_sold || 0) + Number(tqs.units_sold || 0),
    purchases_count: Number(tp.count || 0),
    units_received: Number(tp.units_received || 0),
    ...(canViewFinancials ? {
      sales_amount: new Decimal(trs.total_amount || 0).plus(new Decimal(tqs.total_amount || 0)).toDecimalPlaces(2).toNumber(),
      purchases_amount: new Decimal(tp.total_cost || 0).toDecimalPlaces(2).toNumber(),
    } : {}),
  };

  // Inventory overview (counts + top low stock + expiring batches + recent damages)
  const [invStatsQ, lowStockQ, expiringQ, dmgSummaryQ, recentDmgQ] = await Promise.all([
    query(`
      SELECT
        COALESCE(SUM(sb.quantity_on_hand) FILTER (WHERE p.is_active = true AND sb.expiry_date >= CURRENT_DATE), 0)::int AS total_units_on_hand,
        COUNT(DISTINCT p.product_id) FILTER (WHERE p.is_active = true)::int AS active_skus,
        COUNT(sb.batch_id) FILTER (WHERE p.is_active = true AND sb.quantity_on_hand > 0 AND sb.expiry_date <= CURRENT_DATE)::int AS expired_batches_count,
        COUNT(sb.batch_id) FILTER (WHERE p.is_active = true AND sb.quantity_on_hand > 0 AND sb.expiry_date > CURRENT_DATE AND sb.expiry_date <= CURRENT_DATE + INTERVAL '30 days')::int AS expiring_soon_count,
        COALESCE(SUM(sb.quantity_on_hand * sb.unit_cost) FILTER (WHERE p.is_active = true AND sb.quantity_on_hand > 0), 0)::numeric(14,2) AS inventory_value
      FROM products p
      LEFT JOIN stock_batches sb ON sb.product_id = p.product_id
    `),
    query(`
      SELECT
        vl.product_id,
        vl.product_name,
        c.name AS category_name,
        b.name AS brand_name,
        c.category_unit AS unit,
        vl.total_on_hand,
        vl.reorder_level
      FROM v_low_stock vl
      JOIN products p ON p.product_id = vl.product_id
      JOIN categories c ON c.category_id = p.category_id
      LEFT JOIN brands b ON b.brand_id = p.brand_id
      ORDER BY (vl.reorder_level - vl.total_on_hand) DESC, vl.product_name ASC
      LIMIT 6
    `),
    query(`
      SELECT
        sb.batch_id,
        sb.product_id,
        p.name AS product_name,
        p.size,
        c.name AS category_name,
        c.category_unit AS unit,
        sb.quantity_on_hand,
        sb.expiry_date,
        (sb.expiry_date - CURRENT_DATE)::int AS days_until_expiry
      FROM stock_batches sb
      JOIN products p ON p.product_id = sb.product_id
      JOIN categories c ON c.category_id = p.category_id
      WHERE p.is_active = true
        AND sb.quantity_on_hand > 0
        AND sb.expiry_date <= CURRENT_DATE + INTERVAL '30 days'
      ORDER BY sb.expiry_date ASC, sb.batch_id ASC
      LIMIT 6
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
        COUNT(*) FILTER (WHERE status = 'approved' AND created_at >= NOW() - INTERVAL '30 days')::int AS approved_30d_count
      FROM damage_reports
    `),
    query(`
      SELECT
        d.damage_id,
        p.name AS product_name,
        p.size,
        d.quantity,
        COALESCE(d.damage_unit, c.category_unit, 'Unit') AS damage_unit,
        d.reason,
        d.status,
        d.created_at,
        COALESCE(d.damage_value, sb.unit_cost * d.quantity)::numeric(12,2) AS damage_value
      FROM damage_reports d
      JOIN products p ON p.product_id = d.product_id
      JOIN categories c ON c.category_id = p.category_id
      JOIN stock_batches sb ON sb.batch_id = d.batch_id
      ORDER BY d.created_at DESC
      LIMIT 5
    `),
  ]);

  const inv = invStatsQ.rows[0] || {};
  const dmgSum = dmgSummaryQ.rows[0] || {};

  const flags = await getOrderSchemaFlags(query);
  const salesCustomerExpr = flags.hasSalesCustomerUserId
    ? 'COALESCE(s.customer_user_id, s.sold_by)'
    : 's.sold_by';

  // Operations feed: recent sales, recent purchases, online/delivery status, recent audit activity
  const [recentSalesQ, recentPurchasesQ, deliveryStatusQ, pendingOnlineQ, pendingRequestsQ, recentActivityQ] = await Promise.all([
    query(`
      SELECT
        s.sale_id,
        COALESCE(r.business_name, s.customer_name, cu.full_name, 'Online Customer') AS customer_name,
        s.delivery_type,
        s.is_online,
        s.status,
        s.created_at,
        COALESCE(si.items_count, 0)::int AS items_count,
        COALESCE(si.total_units, 0)::int AS total_units,
        s.total,
        s.payment_status
      FROM sales s
      LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
      LEFT JOIN users cu ON cu.user_id = ${salesCustomerExpr}
      LEFT JOIN (
        SELECT sale_id, COUNT(*)::int AS items_count, SUM(quantity)::int AS total_units
        FROM sale_items GROUP BY sale_id
      ) si ON si.sale_id = s.sale_id
      WHERE s.status <> 'voided'
      ORDER BY s.created_at DESC
      LIMIT 5
    `),
    query(`
      SELECT
        pu.purchase_id,
        sup.name AS supplier_name,
        pu.status,
        pu.created_at,
        COALESCE(pi.items_count, 0)::int AS items_count,
        COALESCE(pi.total_units, 0)::int AS total_units,
        pu.total_cost,
        pu.payment_status
      FROM purchases pu
      JOIN suppliers sup ON sup.supplier_id = pu.supplier_id
      LEFT JOIN (
        SELECT purchase_id, COUNT(*)::int AS items_count, SUM(quantity)::int AS total_units
        FROM purchase_items GROUP BY purchase_id
      ) pi ON pi.purchase_id = pu.purchase_id
      WHERE pu.status <> 'voided'
      ORDER BY pu.created_at DESC
      LIMIT 5
    `),
    query(`
      SELECT
        COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'processing', 'ready_for_dispatch', 'assigned'))::int AS awaiting_dispatch,
        COUNT(*) FILTER (WHERE status IN ('out_for_delivery', 'in_transit'))::int AS out_for_delivery,
        COUNT(*) FILTER (WHERE status = 'delivered')::int AS delivered_count,
        COUNT(*) FILTER (WHERE status = 'failed_delivery')::int AS failed_count
      FROM deliveries
    `),
    query(`
      SELECT COUNT(*)::int AS pending_online_orders
      FROM sales
      WHERE is_online = true AND status = 'pending'
    `),
    query(`
      SELECT COUNT(*)::int AS pending_requests
      FROM order_requests
      WHERE status = 'pending'
    `),
    query(`
      SELECT
        al.id,
        al.action,
        al.entity,
        al.entity_id,
        COALESCE(u.full_name, 'System') AS actor_name,
        al.created_at
      FROM audit_log al
      LEFT JOIN users u ON u.user_id = al.user_id
      ORDER BY al.created_at DESC
      LIMIT 8
    `),
  ]);

  const inventoryOverview = {
    total_units_on_hand: Number(inv.total_units_on_hand || 0),
    active_skus: Number(inv.active_skus || 0),
    low_stock_count: lowStockQ.rows.length,
    expiring_soon_count: Number(inv.expiring_soon_count || 0),
    expired_batches_count: Number(inv.expired_batches_count || 0),
    pending_damage_reports: Number(dmgSum.pending_count || 0),
    approved_damages_30d: Number(dmgSum.approved_30d_count || 0),
    ...(canViewFinancials ? { inventory_value: new Decimal(inv.inventory_value || 0).toDecimalPlaces(2).toNumber() } : {}),
    low_stock_items: lowStockQ.rows.map((r) => ({
      product_id: r.product_id,
      product_name: r.product_name,
      category_name: r.category_name,
      brand_name: r.brand_name,
      unit: r.unit,
      total_on_hand: Number(r.total_on_hand || 0),
      reorder_level: Number(r.reorder_level || 0),
    })),
    expiring_batches: expiringQ.rows.map((b) => ({
      batch_id: b.batch_id,
      product_id: b.product_id,
      product_name: b.product_name,
      size: b.size,
      category_name: b.category_name,
      unit: b.unit,
      quantity_on_hand: Number(b.quantity_on_hand || 0),
      expiry_date: b.expiry_date,
      days_until_expiry: Number(b.days_until_expiry || 0),
    })),
    recent_damages: recentDmgQ.rows.map((d) => ({
      damage_id: d.damage_id,
      product_name: d.product_name,
      size: d.size,
      quantity: Number(d.quantity || 0),
      damage_unit: d.damage_unit,
      reason: d.reason,
      status: d.status,
      created_at: d.created_at,
      ...(canViewFinancials ? { damage_value: Number(d.damage_value || 0) } : {}),
    })),
  };

  const deliv = deliveryStatusQ.rows[0] || {};
  const operations = {
    recent_sales: recentSalesQ.rows.map((s) => ({
      sale_id: s.sale_id,
      customer_name: s.customer_name,
      delivery_type: s.delivery_type,
      is_online: Boolean(s.is_online),
      status: s.status,
      items_count: Number(s.items_count || 0),
      total_units: Number(s.total_units || 0),
      created_at: s.created_at,
      ...(canViewFinancials ? { total: Number(s.total || 0), payment_status: s.payment_status } : {}),
    })),
    recent_purchases: recentPurchasesQ.rows.map((p) => ({
      purchase_id: p.purchase_id,
      supplier_name: p.supplier_name,
      status: p.status,
      items_count: Number(p.items_count || 0),
      total_units: Number(p.total_units || 0),
      created_at: p.created_at,
      ...(canViewFinancials ? { total_cost: Number(p.total_cost || 0), payment_status: p.payment_status } : {}),
    })),
    online_and_deliveries: {
      pending_online_orders: Number(pendingOnlineQ.rows[0]?.pending_online_orders || 0),
      awaiting_dispatch: Number(deliv.awaiting_dispatch || 0),
      out_for_delivery: Number(deliv.out_for_delivery || 0),
      delivered_count: Number(deliv.delivered_count || 0),
      failed_count: Number(deliv.failed_count || 0),
      pending_order_requests: Number(pendingRequestsQ.rows[0]?.pending_requests || 0),
    },
    recent_activity: recentActivityQ.rows,
  };

  // Staff ends here with strictly non-financial operational analytics
  if (!canViewFinancials) {
    const [dailyVolQ, catVolQ] = await Promise.all([
      query(
        `WITH reg_d AS (
           SELECT DATE(s.created_at AT TIME ZONE 'Africa/Addis_Ababa') AS day,
                  COUNT(DISTINCT s.sale_id)::int AS count,
                  COALESCE(SUM(si.quantity), 0)::int AS units
           FROM sales s
           LEFT JOIN sale_items si ON si.sale_id = s.sale_id
           WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
           GROUP BY DATE(s.created_at AT TIME ZONE 'Africa/Addis_Ababa')
         ),
         qk_d AS (
           SELECT DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa') AS day,
                  COUNT(*)::int AS count,
                  COALESCE(SUM(quantity_crate), 0)::int AS units
           FROM quick_sales
           WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
           GROUP BY DATE(created_at AT TIME ZONE 'Africa/Addis_Ababa')
         )
         SELECT COALESCE(r.day, q.day) AS sale_date,
                (COALESCE(r.count, 0) + COALESCE(q.count, 0))::int AS num_sales,
                (COALESCE(r.units, 0) + COALESCE(q.units, 0))::int AS units_sold
         FROM reg_d r FULL OUTER JOIN qk_d q ON q.day = r.day
         ORDER BY sale_date ASC`,
        [periodBounds.startIso, periodBounds.endIso]
      ),
      query(
        `WITH reg_c AS (
           SELECT c.name AS category_name,
                  COUNT(DISTINCT s.sale_id)::int AS sales_count,
                  COALESCE(SUM(si.quantity), 0)::int AS total_quantity,
                  c.category_unit AS unit
           FROM sale_items si
           JOIN products p ON p.product_id = si.product_id
           JOIN categories c ON c.category_id = p.category_id
           JOIN sales s ON s.sale_id = si.sale_id
           WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
           GROUP BY c.name, c.category_unit
         ),
         qk_c AS (
           SELECT category AS category_name,
                  COUNT(*)::int AS sales_count,
                  COALESCE(SUM(quantity_crate), 0)::int AS total_quantity
           FROM quick_sales
           WHERE COALESCE(status, 'active') = 'active' AND created_at >= $1 AND created_at <= $2
           GROUP BY category
         )
         SELECT COALESCE(r.category_name, q.category_name) AS category_name,
                (COALESCE(r.sales_count, 0) + COALESCE(q.sales_count, 0))::int AS sales_count,
                (COALESCE(r.total_quantity, 0) + COALESCE(q.total_quantity, 0))::int AS total_quantity,
                COALESCE(r.unit, 'Units') AS unit
         FROM reg_c r FULL OUTER JOIN qk_c q ON q.category_name = r.category_name
         ORDER BY total_quantity DESC`,
        [periodBounds.startIso, periodBounds.endIso]
      ),
    ]);

    return {
      role,
      period: { key: period, label: periodBounds.label, start: periodBounds.startIso, end: periodBounds.endIso },
      today: todaySummary,
      sales_analytics: {
        daily_trend: dailyVolQ.rows,
        by_category: catVolQ.rows,
      },
      inventory_overview: inventoryOverview,
      operations,
    };
  }

  // Admin & Manager reuse canonical financial & sales analytics
  const [overview, salesAnalytics, financialStmt] = await Promise.all([
    getOverviewAnalytics({ period, from, to, includeOwnerCash: isOwner }),
    getSalesAnalytics({ period, from, to }),
    getFinancialStatement({ period, from, to, includeOwnerCash: isOwner }),
  ]);

  return {
    role,
    period: overview.period,
    today: todaySummary,
    business_overview: {
      gross_sales: overview.kpis.gross_sales,
      gross_profit: overview.kpis.gross_profit,
      net_profit: overview.kpis.net_profit,
      profit_margin: overview.kpis.profit_margin,
      outstanding_debt: overview.kpis.outstanding_credit,
      debtors_count: overview.kpis.debtors_count,
      inventory_value: overview.kpis.inventory_value,
      sales_count: overview.kpis.sales_count,
      prev_gross_sales: overview.kpis.prev_gross_sales,
      sales_growth_pct: overview.kpis.prev_sales_diff,
    },
    financial_overview: {
      gross_sales_revenue: financialStmt.income_statement.gross_sales_revenue,
      cost_of_goods_sold: financialStmt.income_statement.cost_of_goods_sold,
      gross_profit: financialStmt.income_statement.gross_profit,
      operating_expenses: financialStmt.income_statement.operating_expenses,
      damage_loss: financialStmt.income_statement.damage_loss,
      net_profit: financialStmt.income_statement.net_profit,
      profit_margin: financialStmt.income_statement.profit_margin,
      cash_collected: overview.kpis.cash_collected,
      collection_split: overview.collection_split,
      ...(isOwner && financialStmt.cash_flow_statement ? {
        owner_cash: {
          available_cash: financialStmt.cash_flow_statement.available_cash,
          cash_in: financialStmt.cash_flow_statement.cash_inflows.total,
          cash_out: financialStmt.cash_flow_statement.cash_outflows.total,
          net_cash_flow: financialStmt.cash_flow_statement.net_cash_flow,
          owner_withdrawals: financialStmt.cash_flow_statement.cash_outflows.owner_withdrawals,
        },
      } : {}),
    },
    sales_analytics: {
      daily_trend: salesAnalytics.daily_trend,
      by_category: salesAnalytics.by_category,
      top_products: salesAnalytics.top_products.slice(0, 5),
    },
    inventory_overview: inventoryOverview,
    operations,
  };
}

module.exports = {
  resolvePeriodBounds,
  getDashboardSummary,
  getOverviewAnalytics,
  getSalesAnalytics,
  getFinancialStatement,
  getStockAnalytics,
  getSupplierAnalytics,
  getDashboardKpis,
  getMonthlyPnl,
  getCashFlow,
  getBalanceSnapshot,
  getDailySales,
  getSalesByCategory,
  getSalesHeatmap,
  getSaleProfit,
  getProductProfit,
  getTopProducts,
  getDebtors,
  closeMonth,
  getMonthlySnapshots,
};
