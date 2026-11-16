'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/sale.controller');

const router = Router();

router.get('/pos-catalog', authenticate, c.getPosCatalog);
router.get('/balance', authenticate, c.getSaleBalance);
router.get('/', authenticate, c.listSales);
router.get('/:id', authenticate, c.getSale);
router.post('/checkout', authenticate, authorize('admin', 'manager', 'staff'), c.checkout);
router.post('/:id/void', authenticate, authorize('admin', 'manager'), c.voidSale);

module.exports = router;
