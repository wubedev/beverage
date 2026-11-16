'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/stock.controller');

const router = Router();

router.get('/by-product', authenticate, c.getStockByProduct);
router.get('/by-batch', authenticate, c.getStockByBatch);
router.get('/expiring', authenticate, c.getExpiringBatches);
router.get('/low', authenticate, c.getLowStock);
router.get('/consistency', authenticate, authorize('admin', 'manager'), c.getStockConsistency);
router.get('/movements', authenticate, c.getStockMovements);

// Damage reports
router.get('/damages', authenticate, c.listDamageReports);
router.post('/damages', authenticate, authorize('admin', 'manager', 'staff'), c.createDamageReport);
router.post('/damages/:id/approve', authenticate, authorize('admin', 'manager'), c.approveDamage);
router.post('/damages/:id/reject', authenticate, authorize('admin', 'manager'), c.rejectDamage);

// Alerts
router.get('/alerts', authenticate, c.listAlerts);
router.put('/alerts/:id/read', authenticate, c.markAlertRead);

module.exports = router;
