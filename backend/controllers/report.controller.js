'use strict';

const { z } = require('zod');
const reportService = require('../services/report.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

async function getDashboardKpis(_req, res) {
  try {
    const data = await reportService.getDashboardKpis();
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

async function getMonthlySnapshots(_req, res) {
  try {
    const data = await reportService.getMonthlySnapshots();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getMonthlySnapshots'); }
}

async function exportCsv(req, res) {
  try {
    const report = req.params.report;
    let data;
    switch (report) {
      case 'monthly-pnl': data = await reportService.getMonthlyPnl(); break;
      case 'cash-flow': data = await reportService.getCashFlow(); break;
      case 'product-profit': data = await reportService.getProductProfit(); break;
      case 'daily-sales': data = await reportService.getDailySales(); break;
      case 'debtors': data = await reportService.getDebtors(); break;
      default: return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Unknown report' });
    }

    const rows = Array.isArray(data) ? data : [data];
    if (rows.length === 0) return res.status(200).send('');

    const headers = Object.keys(rows[0]);
    const csvLines = [headers.join(',')];
    for (const row of rows) {
      csvLines.push(headers.map(h => {
        const v = row[h];
        if (v === null || v === undefined) return '';
        const s = String(v);
        return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
      }).join(','));
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=${report}.csv`);
    res.send(csvLines.join('\n'));
  } catch (err) { sendError(res, err, 'exportCsv'); }
}

module.exports = {
  getDashboardKpis, getMonthlyPnl, getCashFlow, getBalanceSnapshot,
  getDailySales, getSalesByCategory, getSalesHeatmap,
  getSaleProfit, getProductProfit, getTopProducts, getDebtors,
  closeMonth, getMonthlySnapshots, exportCsv,
};
