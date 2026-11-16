'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/purchase.controller');

const router = Router();

router.get('/', authenticate, c.listPurchases);
router.get('/supplier-debt', authenticate, c.getSupplierDebt);
router.get('/balance', authenticate, c.getPurchaseBalance);
router.get('/:id', authenticate, c.getPurchase);
router.post('/', authenticate, authorize('admin', 'manager', 'staff'), c.createPurchase);
router.post('/:id/void', authenticate, authorize('admin', 'manager'), c.voidPurchase);

// Supplier payments
router.get('/supplier-payments/list', authenticate, c.listSupplierPayments);
router.post('/supplier-payments', authenticate, authorize('admin', 'manager', 'staff'), c.createSupplierPayment);

module.exports = router;
