'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/payment.controller');

const router = Router();

router.get('/', authenticate, authorize('admin', 'manager', 'staff'), c.listPayments);
router.post('/', authenticate, authorize('admin', 'manager', 'staff'), c.createPayment);

module.exports = router;
