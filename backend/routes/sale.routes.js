'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/sale.controller');

const router = Router();

router.post('/quick', authenticate, authorize('admin', 'manager', 'staff'), c.quickSale);
router.post('/quick/:id/payments', authenticate, authorize('admin', 'manager', 'staff'), c.recordQuickSalePayment);
router.get('/quick-list', authenticate, authorize('admin', 'manager', 'staff'), c.listQuickSales);
router.get('/pos-catalog', authenticate, authorize('admin', 'manager', 'staff'), c.getPosCatalog);
router.get('/balance', authenticate, authorize('admin', 'manager'), c.getSaleBalance);
router.get('/', authenticate, authorize('admin', 'manager', 'staff'), c.listSales);
router.get('/:id', authenticate, authorize('admin', 'manager', 'staff'), c.getSale);
router.post('/checkout', authenticate, authorize('admin', 'manager', 'staff'), c.checkout);
router.post('/:id/void', authenticate, authorize('admin', 'manager'), c.voidSale);
router.post('/:id/payments', authenticate, authorize('admin', 'manager', 'staff'), c.recordSalePayment);

module.exports = router;
