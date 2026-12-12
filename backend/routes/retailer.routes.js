'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/retailer.controller');

const router = Router();

router.get('/', authenticate, authorize('admin', 'manager', 'staff'), c.listRetailers);
router.get('/summary', authenticate, authorize('admin', 'manager'), c.getPaymentOverview);
router.get('/debt', authenticate, authorize('admin', 'manager'), c.getRetailerDebt);
router.get('/payment-overview', authenticate, authorize('admin', 'manager'), c.getPaymentOverview);
router.get('/walk-in', authenticate, authorize('admin', 'manager', 'staff'), c.getWalkIn);
router.get('/:id/analytics', authenticate, authorize('admin', 'manager'), c.getRetailerAnalytics);
router.get('/:id', authenticate, authorize('admin', 'manager', 'staff'), c.getRetailer);
router.post('/', authenticate, authorize('admin', 'manager', 'staff'), c.createRetailer);
router.put('/:id', authenticate, authorize('admin', 'manager'), c.updateRetailer);
router.patch('/:id/toggle-status', authenticate, authorize('admin'), c.toggleRetailerStatus);
router.post('/:id/approve', authenticate, authorize('admin'), c.approveRetailer);

module.exports = router;
