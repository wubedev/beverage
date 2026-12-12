'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/stock.controller');

const router = Router();

router.get('/kpis', authenticate, authorize('admin', 'manager', 'staff'), c.getStockKpis);
router.get('/by-product', authenticate, authorize('admin', 'manager', 'staff'), c.getStockByProduct);
router.get('/by-batch', authenticate, authorize('admin', 'manager', 'staff'), c.getStockByBatch);
router.get('/expiring', authenticate, authorize('admin', 'manager', 'staff'), c.getExpiringBatches);
router.get('/low', authenticate, authorize('admin', 'manager', 'staff'), c.getLowStock);
router.get('/consistency', authenticate, authorize('admin', 'manager'), c.getStockConsistency);
router.get('/movements', authenticate, authorize('admin', 'manager', 'staff'), c.getStockMovements);

// Damage reports & Packaging conversions
router.get('/damages/summary', authenticate, authorize('admin', 'manager', 'staff'), c.getDamageSummary);
router.get('/damages', authenticate, authorize('admin', 'manager', 'staff'), c.listDamageReports);
router.post('/damages', authenticate, authorize('admin', 'manager', 'staff'), c.createDamageReport);
router.post('/damages/:id/approve', authenticate, authorize('admin', 'manager'), c.approveDamage);
router.post('/damages/:id/reject', authenticate, authorize('admin', 'manager'), c.rejectDamage);
router.get('/packaging-conversions', authenticate, authorize('admin', 'manager', 'staff'), c.getPackagingConversions);
router.put('/packaging-conversions/:id', authenticate, authorize('admin', 'manager'), c.updatePackagingConversion);

// Alerts
router.get('/alerts', authenticate, authorize('admin', 'manager', 'staff'), c.listAlerts);
router.put('/alerts/:id/read', authenticate, authorize('admin', 'manager', 'staff'), c.markAlertRead);

// Expiry notifications tracking
router.get('/expiry-notifications', authenticate, authorize('admin', 'manager'), c.getExpiryNotificationsStatus);

module.exports = router;
