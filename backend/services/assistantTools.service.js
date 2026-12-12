'use strict';

const { z } = require('zod');
const Decimal = require('decimal.js');
const AppError = require('../utils/AppError');
const reportService = require('./report.service');
const stockService = require('./stock.service');
const expenseService = require('./expense.service');
const withdrawalService = require('./withdrawal.service');
const forecastService = require('./assistantForecast.service');
const { readOnlyQuery } = forecastService;

const PERIOD_ENUM = z.enum(['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom']);
const DATE_STR = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const periodInputSchema = z.object({
  period: PERIOD_ENUM.default('this_month'),
  from: DATE_STR.optional(),
  to: DATE_STR.optional(),
}).strict();

const emptySchema = z.object({}).strict();

const limitSchema = z.object({
  limit: z.coerce.number().int().min(1).max(25).default(10),
}).strict();

const ROLE_TOOL_ALLOWLIST = {
  admin: new Set([
    'get_business_overview',
    'get_sales_summary',
    'compare_sales_periods',
    'get_monthly_profitability',
    'get_top_products',
    'get_slow_moving_products',
    'get_purchase_summary',
    'get_supplier_balances',
    'get_inventory_summary',
    'get_low_stock_products',
    'get_expiring_stock',
    'get_damage_summary',
    'get_retailer_debts',
    'get_expense_breakdown',
    'get_owner_withdrawals',
    'get_cash_flow',
    'get_online_order_summary',
    'get_payment_summary',
    'get_business_balance',
    'get_financial_forecast',
  ]),
  manager: new Set([
    'get_business_overview',
    'get_sales_summary',
    'compare_sales_periods',
    'get_monthly_profitability',
    'get_top_products',
    'get_slow_moving_products',
    'get_purchase_summary',
    'get_supplier_balances',
    'get_inventory_summary',
    'get_low_stock_products',
    'get_expiring_stock',
    'get_damage_summary',
    'get_retailer_debts',
    'get_expense_breakdown',
    'get_online_order_summary',
    'get_payment_summary',
    'get_financial_forecast',
  ]),
  staff: new Set([
    'get_inventory_summary',
    'get_low_stock_products',
    'get_expiring_stock',
    'get_damage_summary',
    'get_online_order_summary',
  ]),
};

function assertPeriodCustomBounds(params) {
  if (params.period === 'custom' && (!params.from || !params.to)) {
    throw new AppError(400, 'BAD_INPUT', 'Both from and to (YYYY-MM-DD) are required when period is custom');
  }
}

const TOOLS = {
  get_business_overview: {
    description: 'Get high-level KPIs for a period: gross sales, delivery fees, COGS, gross profit, expenses, damage loss, net profit, collections, and outstanding credit.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING', description: 'YYYY-MM-DD when period=custom' },
        to: { type: 'STRING', description: 'YYYY-MM-DD when period=custom' },
      },
    },
    async execute(params, userRole) {
      assertPeriodCustomBounds(params);
      return reportService.getOverviewAnalytics({
        ...params,
        includeOwnerCash: userRole === 'admin',
      });
    },
  },

  get_sales_summary: {
    description: 'Get detailed sales breakdown for a period: daily trend, sales by category, payment status/method split (cash/credit/mixed), and average sale value.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startIso, endIso, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const [analytics, { rows: paySplit }] = await Promise.all([
        reportService.getSalesAnalytics(params),
        readOnlyQuery(
          `SELECT
             COUNT(*)::int AS completed_orders,
             COUNT(*) FILTER (WHERE payment_status = 'paid')::int AS paid_count,
             COUNT(*) FILTER (WHERE payment_status = 'partial')::int AS partial_count,
             COUNT(*) FILTER (WHERE payment_status = 'unpaid')::int AS unpaid_credit_count,
             COALESCE(AVG(total), 0)::numeric(14,2) AS avg_sale_value,
             COALESCE(SUM(total), 0)::numeric(14,2) AS regular_sales_total
           FROM sales
           WHERE status = 'completed' AND created_at >= $1 AND created_at <= $2`,
          [startIso, endIso]
        ),
      ]);
      return {
        period: { label, start: startIso, end: endIso },
        order_payment_split: paySplit[0],
        daily_trend: analytics.daily_trend.slice(-14),
        by_category: analytics.by_category,
        top_retailers: analytics.top_retailers.slice(0, 10),
      };
    },
  },

  compare_sales_periods: {
    description: 'Compare two reporting periods (e.g. this_month vs last_month, or custom date ranges) for revenue, COGS, expenses, damage loss, net profit, and collections.',
    schema: z.object({
      current_period: PERIOD_ENUM.default('this_month'),
      current_from: DATE_STR.optional(),
      current_to: DATE_STR.optional(),
      previous_period: PERIOD_ENUM.default('last_month'),
      previous_from: DATE_STR.optional(),
      previous_to: DATE_STR.optional(),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        current_period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        current_from: { type: 'STRING' },
        current_to: { type: 'STRING' },
        previous_period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        previous_from: { type: 'STRING' },
        previous_to: { type: 'STRING' },
      },
    },
    async execute(params, userRole) {
      assertPeriodCustomBounds({
        period: params.current_period,
        from: params.current_from,
        to: params.current_to,
      });
      assertPeriodCustomBounds({
        period: params.previous_period,
        from: params.previous_from,
        to: params.previous_to,
      });
      const includeOwnerCash = userRole === 'admin';
      const [cur, prev] = await Promise.all([
        reportService.getOverviewAnalytics({
          period: params.current_period,
          from: params.current_from,
          to: params.current_to,
          includeOwnerCash,
        }),
        reportService.getOverviewAnalytics({
          period: params.previous_period,
          from: params.previous_from,
          to: params.previous_to,
          includeOwnerCash,
        }),
      ]);
      const diff = (a, b) => {
        const da = new Decimal(a || 0);
        const db = new Decimal(b || 0);
        const delta = da.minus(db).toDecimalPlaces(2);
        const pct = db.gt(0) ? delta.div(db).times(100).toDecimalPlaces(1).toNumber() : null;
        return { current: da.toNumber(), previous: db.toNumber(), change: delta.toNumber(), pct_change: pct };
      };
      const cogsDiff = diff(cur.kpis.cost_of_goods_sold, prev.kpis.cost_of_goods_sold);
      const collectedDiff = diff(cur.kpis.cash_collected, prev.kpis.cash_collected);
      return {
        current_period: cur.period,
        previous_period: prev.period,
        comparison: {
          gross_sales: diff(cur.kpis.gross_sales, prev.kpis.gross_sales),
          delivery_revenue: diff(cur.kpis.delivery_revenue, prev.kpis.delivery_revenue),
          cogs: cogsDiff,
          cost_of_goods_sold: cogsDiff,
          gross_profit: diff(cur.kpis.gross_profit, prev.kpis.gross_profit),
          operating_expenses: diff(cur.kpis.operating_expenses, prev.kpis.operating_expenses),
          damage_loss: diff(cur.kpis.damage_loss, prev.kpis.damage_loss),
          net_profit: diff(cur.kpis.net_profit, prev.kpis.net_profit),
          total_collected: collectedDiff,
          cash_collected: collectedDiff,
          outstanding_credit: diff(cur.kpis.outstanding_credit, prev.kpis.outstanding_credit),
        },
      };
    },
  },

  get_monthly_profitability: {
    description: 'Get canonical monthly P&L (revenue including delivery fees and quick_sales, COGS, gross profit, expenses, damage_value loss, net profit) and closed monthly snapshots.',
    schema: z.object({
      months: z.coerce.number().int().min(1).max(12).default(6),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        months: { type: 'INTEGER', description: 'Number of recent months (1-12)' },
      },
    },
    async execute(params, userRole) {
      const snapshotCols = userRole === 'admin'
        ? `month::text AS month, revenue, cost_of_goods, gross_profit, expenses, damage_loss, net_profit, cash_in, cash_out, cash_flow, created_at::text AS closed_at, created_at::text AS created_at`
        : `month::text AS month, revenue, cost_of_goods, gross_profit, expenses, damage_loss, net_profit, created_at::text AS closed_at, created_at::text AS created_at`;
      const [{ rows: pnl }, { rows: snapshots }] = await Promise.all([
        readOnlyQuery(
          `SELECT month::text AS month, revenue, cost_of_goods, gross_profit, expenses, damage_loss, net_profit
           FROM v_monthly_pnl ORDER BY month DESC LIMIT $1`,
          [params.months]
        ),
        readOnlyQuery(
          `SELECT ${snapshotCols}
           FROM monthly_snapshots ORDER BY month DESC LIMIT $1`,
          [params.months]
        ),
      ]);
      return { monthly_pnl: pnl, closed_snapshots: snapshots };
    },
  },

  get_top_products: {
    description: 'Get top-selling products by revenue and units sold in a period, respecting Crate and Dozen units.',
    schema: periodInputSchema.extend({
      limit: z.coerce.number().int().min(1).max(20).default(10),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
        limit: { type: 'INTEGER' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startIso, endIso, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const { rows } = await readOnlyQuery(
        `SELECT
           p.product_id,
           p.name AS product_name,
           p.size,
           c.name AS category_name,
           b.name AS brand_name,
           c.category_unit AS unit,
           SUM(si.quantity)::int AS units_sold,
           SUM(si.line_total)::numeric(14,2) AS revenue
         FROM sale_items si
         JOIN products p ON p.product_id = si.product_id
         JOIN categories c ON c.category_id = p.category_id
         LEFT JOIN brands b ON b.brand_id = p.brand_id
         JOIN sales s ON s.sale_id = si.sale_id
         WHERE s.status = 'completed' AND s.created_at >= $1 AND s.created_at <= $2
         GROUP BY p.product_id, p.name, p.size, c.name, b.name, c.category_unit
         ORDER BY revenue DESC, units_sold DESC
         LIMIT $3`,
        [startIso, endIso, params.limit]
      );
      return { period: { label, start: startIso, end: endIso }, products: rows };
    },
  },

  get_slow_moving_products: {
    description: 'Get active products with zero or lowest sales in the selected period alongside their current on-hand stock.',
    schema: periodInputSchema.extend({
      limit: z.coerce.number().int().min(1).max(20).default(10),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        limit: { type: 'INTEGER' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const data = await reportService.getSalesAnalytics(params);
      return { slow_products: data.slow_products.slice(0, params.limit) };
    },
  },

  get_purchase_summary: {
    description: 'Get purchase history summary, total purchase costs, paid vs unpaid balances, and recent purchase orders for a period.',
    schema: periodInputSchema.extend({
      limit: z.coerce.number().int().min(1).max(25).default(15),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
        limit: { type: 'INTEGER' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startIso, endIso, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const [{ rows: agg }, { rows: recent }] = await Promise.all([
        readOnlyQuery(
          `SELECT
             COUNT(*)::int AS purchase_count,
             COALESCE(SUM(total_cost), 0)::numeric(14,2) AS total_cost,
             COALESCE(SUM(amount_paid), 0)::numeric(14,2) AS total_paid,
             COALESCE(SUM(total_cost - amount_paid), 0)::numeric(14,2) AS outstanding_balance
           FROM purchases
           WHERE status <> 'voided' AND created_at >= $1 AND created_at <= $2`,
          [startIso, endIso]
        ),
        readOnlyQuery(
          `SELECT p.purchase_id, s.name AS supplier_name, p.total_cost, p.amount_paid,
                  (p.total_cost - p.amount_paid)::numeric(14,2) AS balance,
                  p.payment_status, p.created_at::text AS created_at
           FROM purchases p
           JOIN suppliers s ON s.supplier_id = p.supplier_id
           WHERE p.status <> 'voided' AND p.created_at >= $1 AND p.created_at <= $2
           ORDER BY p.created_at DESC
           LIMIT $3`,
          [startIso, endIso, params.limit]
        ),
      ]);
      return { period: { label, start: startIso, end: endIso }, summary: agg[0], recent_purchases: recent };
    },
  },

  get_supplier_balances: {
    description: 'Get supplier payables, total purchased, total paid, and outstanding supplier debts.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      return reportService.getSupplierAnalytics(params);
    },
  },

  get_inventory_summary: {
    description: 'Get inventory KPIs, active stock by category (Crate/Dozen), and current stock valuation.',
    schema: emptySchema,
    parameters: { type: 'OBJECT', properties: {} },
    async execute(_params, userRole) {
      const [kpis, stockAnalytics] = await Promise.all([
        stockService.getStockKpis(),
        reportService.getStockAnalytics(),
      ]);
      // Staff sees operational stock counts without valuation/cost totals
      if (userRole === 'staff') {
        return {
          total_units_on_hand: stockAnalytics.summary.total_units,
          active_products_count: stockAnalytics.summary.active_products,
          expired_batches_count: stockAnalytics.summary.expired_batches,
          near_expiry_batches_count: stockAnalytics.summary.near_expiry_batches,
          low_stock_count: kpis.low_stock_count,
          by_category: stockAnalytics.by_category.map((c) => ({
            category_name: c.category_name,
            quantity_on_hand: c.quantity_on_hand,
            unit: c.unit,
          })),
        };
      }
      return { kpis, ...stockAnalytics };
    },
  },

  get_low_stock_products: {
    description: 'Get active products whose non-expired available stock is below their reorder level.',
    schema: limitSchema,
    parameters: {
      type: 'OBJECT',
      properties: { limit: { type: 'INTEGER' } },
    },
    async execute(params) {
      const { rows } = await readOnlyQuery(
        `SELECT ls.product_id, ls.product_name, ls.size, c.category_unit AS unit,
                ls.reorder_level, ls.total_on_hand
         FROM v_low_stock ls
         JOIN products p ON p.product_id = ls.product_id
         JOIN categories c ON c.category_id = p.category_id
         ORDER BY (ls.reorder_level - ls.total_on_hand) DESC, ls.product_name ASC
         LIMIT $1`,
        [params.limit]
      );
      return { low_stock_count: rows.length, items: rows };
    },
  },

  get_expiring_stock: {
    description: 'Get stock batches expiring soon (default 30 days) and any already expired batches with remaining stock.',
    schema: z.object({
      days: z.coerce.number().int().min(1).max(365).default(30),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: { days: { type: 'INTEGER', description: 'Lookahead days (1-365)' } },
    },
    async execute(params, userRole) {
      const batches = await stockService.getExpiringBatches({ days: params.days });
      const trimmed = batches.slice(0, 25).map((b) => {
        if (userRole === 'staff') {
          const { unit_cost, batch_value, ...safe } = b;
          return safe;
        }
        return b;
      });
      return { lookahead_days: params.days, total_batches: batches.length, batches: trimmed };
    },
  },

  get_damage_summary: {
    description: 'Get damaged stock summary (pending/approved/rejected) and recent damage reports.',
    schema: limitSchema,
    parameters: {
      type: 'OBJECT',
      properties: { limit: { type: 'INTEGER' } },
    },
    async execute(params, userRole) {
      const [summary, reports] = await Promise.all([
        stockService.getDamageSummary(),
        stockService.listDamageReports({}),
      ]);
      const recent = reports.slice(0, params.limit).map((d) => {
        if (userRole === 'staff') {
          const { damage_value, unit_cost, ...safe } = d;
          return safe;
        }
        return d;
      });
      if (userRole === 'staff') {
        return {
          total_reports: summary.total_reports,
          pending_count: summary.pending_reports,
          approved_count: summary.approved_reports,
          rejected_count: summary.rejected_reports,
          total_loose_bottles: summary.total_loose_bottles,
          recent_reports: recent,
        };
      }
      return { summary, recent_reports: recent };
    },
  },

  get_retailer_debts: {
    description: 'Get retailers with outstanding debt balances, credit limits, and payment risk indicators.',
    schema: limitSchema,
    parameters: {
      type: 'OBJECT',
      properties: { limit: { type: 'INTEGER' } },
    },
    async execute(params) {
      return forecastService.analyzeRetailerPaymentRisk({ limit: params.limit });
    },
  },

  get_expense_breakdown: {
    description: 'Get active business expenses summary, payment method split, and breakdown by category.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startDateStr, endDateStr, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const [overall, { rows: byCat }] = await Promise.all([
        expenseService.getExpenseSummary(),
        readOnlyQuery(
          `SELECT category, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::numeric(14,2) AS total
           FROM expenses
           WHERE status = 'active' AND expense_date >= $1::date AND expense_date <= $2::date
           GROUP BY category
           ORDER BY total DESC`,
          [startDateStr, endDateStr]
        ),
      ]);
      const periodTotal = byCat.reduce((acc, r) => acc.plus(r.total || 0), new Decimal(0)).toFixed(2);
      return { period: { label, from: startDateStr, to: endDateStr }, period_total: periodTotal, period_by_category: byCat, overall_summary: overall };
    },
  },

  get_owner_withdrawals: {
    description: 'Get owner withdrawal history and total withdrawn in a period (Admin only).',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startDateStr, endDateStr, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const { rows } = await readOnlyQuery(
        `SELECT w.withdrawal_id, w.amount, w.reason, u.full_name AS withdrawn_by_name, w.withdrawal_date::text AS withdrawal_date
         FROM owner_withdrawals w
         JOIN users u ON u.user_id = w.withdrawn_by
         WHERE w.withdrawal_date >= $1::date AND w.withdrawal_date <= $2::date
         ORDER BY w.withdrawal_date DESC, w.withdrawal_id DESC
         LIMIT 25`,
        [startDateStr, endDateStr]
      );
      const total = rows.reduce((acc, r) => acc.plus(r.amount || 0), new Decimal(0)).toFixed(2);
      return { period: { label, from: startDateStr, to: endDateStr }, total_withdrawn: total, count: rows.length, withdrawals: rows };
    },
  },

  get_cash_flow: {
    description: 'Get canonical cash flow statement (cash inflows by payment channel, cash outflows for suppliers, expenses, owner withdrawals, and net cash flow) (Admin only).',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const [statement, { rows: monthly }] = await Promise.all([
        reportService.getFinancialStatement(params),
        readOnlyQuery(`SELECT month::text AS month, cash_in, cash_out_suppliers, cash_out_expenses, cash_out_withdrawals, cash_out, net_cash_flow FROM v_cash_flow ORDER BY month DESC LIMIT 6`),
      ]);
      return { period: statement.period, cash_flow_statement: statement.cash_flow_statement, monthly_cash_flow: monthly };
    },
  },

  get_online_order_summary: {
    description: 'Get online order counts by status, unique online ordering customers (distinguished from total orders and live active users which are not tracked), delivery vs own-transport pickup split, delivery fees, and verified Chapa payment counts.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params, userRole) {
      assertPeriodCustomBounds(params);
      const { startIso, endIso, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const [{ rows: orders }, { rows: deliv }, { rows: chapa }] = await Promise.all([
        readOnlyQuery(
          `SELECT
             COUNT(*)::int AS total_online_orders,
             COUNT(DISTINCT retailer_id)::int AS unique_customers,
             COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_orders,
             COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_orders,
             COUNT(DISTINCT retailer_id) FILTER (WHERE status = 'completed')::int AS completed_unique_customers,
             COUNT(*) FILTER (WHERE status = 'voided')::int AS cancelled_or_expired_orders,
             COUNT(*) FILTER (WHERE delivery_type = 'owner_delivery')::int AS owner_delivery_orders,
             COUNT(*) FILTER (WHERE delivery_type = 'pickup')::int AS pickup_orders,
             COUNT(*) FILTER (WHERE transport_option = 'own_transport' OR (transport_option IS NULL AND delivery_type = 'pickup'))::int AS own_transport_orders,
             COUNT(*) FILTER (WHERE transport_option = 'company_vehicle' OR (transport_option IS NULL AND delivery_type = 'owner_delivery'))::int AS company_vehicle_orders,
             COALESCE(SUM(delivery_fee) FILTER (WHERE status = 'completed'), 0)::numeric(14,2) AS completed_delivery_fees,
             COALESCE(SUM(total) FILTER (WHERE status = 'completed'), 0)::numeric(14,2) AS completed_online_revenue
           FROM sales
           WHERE is_online = true AND created_at >= $1 AND created_at <= $2`,
          [startIso, endIso]
        ),
        readOnlyQuery(
          `SELECT status, COUNT(*)::int AS count
           FROM deliveries
           WHERE created_at >= $1 AND created_at <= $2
           GROUP BY status`,
          [startIso, endIso]
        ),
        readOnlyQuery(
          `SELECT status, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::numeric(14,2) AS total_amount
           FROM chapa_transactions
           WHERE created_at >= $1 AND created_at <= $2
           GROUP BY status`,
          [startIso, endIso]
        ),
      ]);
      const orderStats = orders[0];
      const user_presence = {
        active_online_users_tracked: false,
        currently_active_online_users: null,
        unique_customers_who_ordered: orderStats.unique_customers,
        completed_unique_customers: orderStats.completed_unique_customers,
        note: 'Live active-user session presence is NOT tracked in the database. Never report total_online_orders as active online users; report unique_customers_who_ordered separately and explicitly state live presence tracking is unavailable.',
      };
      if (userRole === 'staff') {
        const { completed_delivery_fees, completed_online_revenue, ...safeOrders } = orderStats;
        return { period: { label, start: startIso, end: endIso }, orders: safeOrders, user_presence, deliveries_by_status: deliv };
      }
      return { period: { label, start: startIso, end: endIso }, orders: orderStats, user_presence, deliveries_by_status: deliv, chapa_transactions: chapa };
    },
  },

  get_payment_summary: {
    description: 'Get collections summary by payment method (cash, bank, mobile, verified chapa, and quick_sales) in a period.',
    schema: periodInputSchema,
    parameters: {
      type: 'OBJECT',
      properties: {
        period: { type: 'STRING', enum: ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'] },
        from: { type: 'STRING' },
        to: { type: 'STRING' },
      },
    },
    async execute(params) {
      assertPeriodCustomBounds(params);
      const { startIso, endIso, label } = reportService.resolvePeriodBounds(params.period, params.from, params.to);
      const [{ rows: reg }, { rows: qk }] = await Promise.all([
        readOnlyQuery(
          `SELECT
             COALESCE(SUM(p.amount), 0)::numeric(14,2) AS regular_collected,
             COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'cash'), 0)::numeric(14,2) AS cash,
             COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'bank'), 0)::numeric(14,2) AS bank,
             COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'mobile'), 0)::numeric(14,2) AS mobile,
             COALESCE(SUM(p.amount) FILTER (WHERE p.method = 'chapa'), 0)::numeric(14,2) AS chapa
           FROM payments p
           JOIN sales s ON s.sale_id = p.sale_id
           WHERE p.status = 'active' AND s.status <> 'voided'
             AND p.created_at >= $1 AND p.created_at <= $2`,
          [startIso, endIso]
        ),
        readOnlyQuery(
          `SELECT COALESCE(SUM(amount_paid), 0)::numeric(14,2) AS quick_sales_collected
           FROM quick_sales
           WHERE COALESCE(status, 'active') = 'active'
             AND created_at >= $1 AND created_at <= $2`,
          [startIso, endIso]
        ),
      ]);
      const total = new Decimal(reg[0].regular_collected || 0).plus(qk[0].quick_sales_collected || 0).toFixed(2);
      return {
        period: { label, start: startIso, end: endIso },
        total_collected_etb: total,
        ...reg[0],
        quick_sales_collected: qk[0].quick_sales_collected,
      };
    },
  },

  get_business_balance: {
    description: 'Get current balance snapshot: inventory value, total retailer receivable, total supplier payable, and net working position (Admin only).',
    schema: emptySchema,
    parameters: { type: 'OBJECT', properties: {} },
    async execute() {
      const { rows } = await readOnlyQuery('SELECT * FROM v_balance_snapshot');
      const snap = rows[0] || { inventory_value: 0, total_receivable: 0, total_payable: 0 };
      const netPosition = new Decimal(snap.inventory_value || 0)
        .plus(snap.total_receivable || 0)
        .minus(snap.total_payable || 0)
        .toFixed(2);
      return { ...snap, net_working_position_etb: netPosition };
    },
  },

  get_financial_forecast: {
    description: 'Generate statistical forecasts from historical data: demand/stockout forecast, expiry risk forecast, and (for Admin/Manager) profit & cash-flow projections.',
    schema: z.object({
      focus: z.enum(['all', 'demand', 'expiry', 'financial']).default('all'),
      lookback_days: z.coerce.number().int().min(7).max(90).default(30),
      horizon_days: z.coerce.number().int().min(7).max(60).default(14),
    }).strict(),
    parameters: {
      type: 'OBJECT',
      properties: {
        focus: { type: 'STRING', enum: ['all', 'demand', 'expiry', 'financial'] },
        lookback_days: { type: 'INTEGER' },
        horizon_days: { type: 'INTEGER' },
      },
    },
    async execute(params, userRole) {
      const out = {};
      if (params.focus === 'all' || params.focus === 'demand') {
        out.demand_forecast = await forecastService.forecastDemand({
          lookbackDays: params.lookback_days,
          horizonDays: params.horizon_days,
        });
      }
      if (params.focus === 'all' || params.focus === 'expiry') {
        out.expiry_risk_forecast = await forecastService.forecastExpiryRisk({
          lookbackDays: params.lookback_days,
        });
      }
      if (params.focus === 'all' || params.focus === 'financial') {
        out.financial_forecast = await forecastService.forecastFinancials({
          horizonMonths: 1,
          includeCashFlow: userRole === 'admin',
        });
      }
      return out;
    },
  },
};

function isToolAllowedForRole(toolName, role) {
  const allowed = ROLE_TOOL_ALLOWLIST[role];
  return Boolean(allowed && allowed.has(toolName) && TOOLS[toolName]);
}

function listToolsForRole(role) {
  const allowed = ROLE_TOOL_ALLOWLIST[role];
  if (!allowed) return [];
  return [...allowed].map((name) => ({
    name,
    description: TOOLS[name].description,
  }));
}

function getGeminiFunctionDeclarations(role) {
  const allowed = ROLE_TOOL_ALLOWLIST[role];
  if (!allowed) return [];
  return [...allowed].map((name) => ({
    name,
    description: TOOLS[name].description,
    parameters: TOOLS[name].parameters,
  }));
}

async function executeTool(toolName, rawArgs = {}, actorUser) {
  const role = actorUser?.role;
  const tool = TOOLS[toolName];
  if (!tool) {
    throw new AppError(400, 'UNKNOWN_TOOL', `Unknown assistant tool: ${toolName}`);
  }
  if (!isToolAllowedForRole(toolName, role)) {
    throw new AppError(403, 'FORBIDDEN', `Role "${role}" is not authorized to access tool "${toolName}"`);
  }
  const parsed = tool.schema.safeParse(rawArgs || {});
  if (!parsed.success) {
    throw new AppError(
      400,
      'INVALID_TOOL_ARGS',
      (parsed.error.issues || parsed.error.errors || []).map((e) => `${e.path.join('.') || 'input'}: ${e.message}`).join('; ')
    );
  }
  return tool.execute(parsed.data, role);
}

module.exports = {
  TOOLS,
  ROLE_TOOL_ALLOWLIST,
  isToolAllowedForRole,
  listToolsForRole,
  getGeminiFunctionDeclarations,
  executeTool,
};
