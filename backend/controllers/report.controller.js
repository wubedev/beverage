'use strict';

const { z } = require('zod');
const reportService = require('../services/report.service');
const { sendError } = require('../utils/errorResponse');

const VALID_PERIODS = ['today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_year', 'custom'];
const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const analyticsQuerySchema = z.object({
  period: z.enum(VALID_PERIODS).optional().default('this_month'),
  from: dateStrSchema.optional(),
  to: dateStrSchema.optional(),
}).refine(
  (q) => q.period !== 'custom' || (Boolean(q.from) && Boolean(q.to) && q.from <= q.to),
  { message: 'Custom period requires valid from and to dates with from <= to' }
);

function parseAnalyticsQuery(queryObj) {
  return analyticsQuerySchema.parse({
    period: queryObj?.period || undefined,
    from: queryObj?.from || undefined,
    to: queryObj?.to || undefined,
  });
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

// ── Unified Role-Scoped Business Dashboard ───────────────────────────────────

async function getDashboardSummary(req, res) {
  try {
    const { period, from, to } = parseAnalyticsQuery(req.query);
    const data = await reportService.getDashboardSummary({
      role: req.user?.role,
      period,
      from,
      to,
    });
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'getDashboardSummary'); }
}

// ── New Period-Aware Analytics Endpoints ─────────────────────────────────────

async function getOverviewAnalytics(req, res) {
  try {
    const { period, from, to } = parseAnalyticsQuery(req.query);
    const data = await reportService.getOverviewAnalytics({
      period,
      from,
      to,
      includeOwnerCash: req.user?.role === 'admin',
    });
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'getOverviewAnalytics'); }
}

async function getSalesAnalytics(req, res) {
  try {
    const { period, from, to } = parseAnalyticsQuery(req.query);
    const data = await reportService.getSalesAnalytics({ period, from, to });
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'getSalesAnalytics'); }
}

async function getFinancialStatement(req, res) {
  try {
    const { period, from, to } = parseAnalyticsQuery(req.query);
    const data = await reportService.getFinancialStatement({
      period,
      from,
      to,
      includeOwnerCash: req.user?.role === 'admin',
    });
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'getFinancialStatement'); }
}

async function getStockAnalytics(_req, res) {
  try {
    const data = await reportService.getStockAnalytics();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockAnalytics'); }
}

async function getSupplierAnalytics(req, res) {
  try {
    const { period, from, to } = parseAnalyticsQuery(req.query);
    const data = await reportService.getSupplierAnalytics({ period, from, to });
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'getSupplierAnalytics'); }
}

// ── Legacy Compatibility Endpoints ───────────────────────────────────────────

async function getDashboardKpis(req, res) {
  try {
    const data = await reportService.getDashboardKpis({ includeOwnerCash: req.user?.role === 'admin' });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getDashboardKpis'); }
}

async function getMonthlyPnl(req, res) {
  try {
    const data = await reportService.getMonthlyPnl({ month: req.query.month });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getMonthlyPnl'); }
}

async function getCashFlow(req, res) {
  try {
    const data = await reportService.getCashFlow({ month: req.query.month });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getCashFlow'); }
}

async function getBalanceSnapshot(_req, res) {
  try {
    const data = await reportService.getBalanceSnapshot();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getBalanceSnapshot'); }
}

async function getDailySales(req, res) {
  try {
    const data = await reportService.getDailySales({ limit: req.query.limit ? parseInt(req.query.limit, 10) : undefined });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getDailySales'); }
}

async function getSalesByCategory(_req, res) {
  try {
    const data = await reportService.getSalesByCategory();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSalesByCategory'); }
}

async function getSalesHeatmap(_req, res) {
  try {
    const data = await reportService.getSalesHeatmap();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSalesHeatmap'); }
}

async function getSaleProfit(_req, res) {
  try {
    const data = await reportService.getSaleProfit();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSaleProfit'); }
}

async function getProductProfit(_req, res) {
  try {
    const data = await reportService.getProductProfit();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getProductProfit'); }
}

async function getTopProducts(req, res) {
  try {
    const n = req.query.n ? parseInt(req.query.n, 10) : 10;
    const data = await reportService.getTopProducts(n);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getTopProducts'); }
}

async function getDebtors(_req, res) {
  try {
    const data = await reportService.getDebtors();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getDebtors'); }
}

async function closeMonth(req, res) {
  try {
    const schema = z.object({ month: z.string().min(1, 'Month is required (YYYY-MM-DD)') }).strict();
    const body = schema.parse(req.body);
    const data = await reportService.closeMonth(body.month, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'closeMonth'); }
}

async function getMonthlySnapshots(req, res) {
  try {
    const data = await reportService.getMonthlySnapshots({ includeCashFlow: req.user?.role === 'admin' });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getMonthlySnapshots'); }
}

async function exportCsv(req, res) {
  try {
    const report = req.params.report;
    const { period, from, to } = parseAnalyticsQuery(req.query);
    let data;

    switch (report) {
      case 'monthly-pnl': data = await reportService.getMonthlyPnl(); break;
      case 'cash-flow':
        if (req.user?.role !== 'admin') {
          return res.status(403).json({
            success: false,
            code: 'FORBIDDEN',
            message: 'Only admin users can export owner cash flow statements',
          });
        }
        data = await reportService.getCashFlow();
        break;
      case 'product-profit': data = await reportService.getProductProfit(); break;
      case 'daily-sales': {
        const s = await reportService.getSalesAnalytics({ period, from, to });
        data = s.daily_trend;
        break;
      }
      case 'sales-by-category': {
        const s = await reportService.getSalesAnalytics({ period, from, to });
        data = s.by_category;
        break;
      }
      case 'top-products': {
        const s = await reportService.getSalesAnalytics({ period, from, to });
        data = s.top_products;
        break;
      }
      case 'stock-valuation': {
        const st = await reportService.getStockAnalytics();
        data = st.by_category;
        break;
      }
      case 'debtors': data = await reportService.getDebtors(); break;
      default: return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Unknown report' });
    }

    const rows = Array.isArray(data) ? data : [data];
    if (rows.length === 0) return res.status(200).send('');

    const headers = Object.keys(rows[0]);
    const csvLines = [headers.map(escapeCsvCell).join(',')];
    for (const row of rows) {
      csvLines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${report}.csv"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(csvLines.join('\n'));
  } catch (err) { handleZod(res, err, 'exportCsv'); }
}

function escapeCsvCell(v) {
  if (v === null || v === undefined) return '';
  let s = String(v);
  const trimmedStart = s.replace(/^[ \t\r\n]+/, '');
  const isPureSignedNumber = typeof v === 'number' || /^-\d+(\.\d+)?$/.test(s.trim());
  if (
    /^[=+\t\r@]/.test(s) ||
    /^[=+@]/.test(trimmedStart) ||
    ((/^-/.test(s) || /^-/.test(trimmedStart)) && !isPureSignedNumber)
  ) {
    s = `'${s}`;
  }
  return s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')
    ? `"${s.replace(/"/g, '""')}"`
    : s;
}

module.exports = {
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
  exportCsv,
  escapeCsvCell,
};
