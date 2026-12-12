'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/report.controller');

const router = Router();

// Period-aware Analytics & Unified Role-Scoped Dashboard
router.get('/dashboard-summary', authenticate, authorize('admin', 'manager', 'staff'), c.getDashboardSummary);
router.get('/overview', authenticate, authorize('admin', 'manager'), c.getOverviewAnalytics);
router.get('/sales-analytics', authenticate, authorize('admin', 'manager'), c.getSalesAnalytics);
router.get('/financial-statement', authenticate, authorize('admin', 'manager'), c.getFinancialStatement);
router.get('/stock-analytics', authenticate, authorize('admin', 'manager'), c.getStockAnalytics);
router.get('/supplier-analytics', authenticate, authorize('admin', 'manager'), c.getSupplierAnalytics);

// Legacy and Specific Reports
router.get('/dashboard', authenticate, authorize('admin', 'manager'), c.getDashboardKpis);
router.get('/monthly-pnl', authenticate, authorize('admin', 'manager'), c.getMonthlyPnl);
router.get('/cash-flow', authenticate, authorize('admin'), c.getCashFlow);
router.get('/balance', authenticate, authorize('admin'), c.getBalanceSnapshot);
router.get('/daily-sales', authenticate, authorize('admin', 'manager'), c.getDailySales);
router.get('/sales-by-category', authenticate, authorize('admin', 'manager'), c.getSalesByCategory);
router.get('/sales-heatmap', authenticate, authorize('admin', 'manager'), c.getSalesHeatmap);
router.get('/sale-profit', authenticate, authorize('admin', 'manager'), c.getSaleProfit);
router.get('/product-profit', authenticate, authorize('admin', 'manager'), c.getProductProfit);
router.get('/top-products', authenticate, authorize('admin', 'manager'), c.getTopProducts);
router.get('/debtors', authenticate, authorize('admin', 'manager'), c.getDebtors);
router.get('/snapshots', authenticate, authorize('admin', 'manager'), c.getMonthlySnapshots);
router.post('/close-month', authenticate, authorize('admin'), c.closeMonth);
router.get('/export/:report', authenticate, authorize('admin', 'manager'), c.exportCsv);

module.exports = router;
