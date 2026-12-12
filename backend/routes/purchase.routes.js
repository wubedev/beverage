'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/purchase.controller');

const router = Router();

router.get('/', authenticate, authorize('admin', 'manager', 'staff'), c.listPurchases);
router.get('/supplier-debt', authenticate, authorize('admin', 'manager'), c.getSupplierDebt);
router.get('/balance', authenticate, authorize('admin', 'manager'), c.getPurchaseBalance);
router.get('/:id', authenticate, authorize('admin', 'manager', 'staff'), c.getPurchase);
router.post('/', authenticate, authorize('admin', 'manager', 'staff'), c.createPurchase);
router.post('/:id/void', authenticate, authorize('admin', 'manager'), c.voidPurchase);
router.post('/:id/payments', authenticate, authorize('admin', 'manager'), c.recordPurchasePayment);

// Supplier payments (legacy — supplier-level, not purchase-level)
router.get('/supplier-payments/list', authenticate, authorize('admin', 'manager'), c.listSupplierPayments);
router.post('/supplier-payments', authenticate, authorize('admin', 'manager'), c.createSupplierPayment);

module.exports = router;
