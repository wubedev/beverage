'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/supplier.controller');

const router = Router();

router.get('/', authenticate, authorize('admin', 'manager', 'staff'), c.listSuppliers);
// specific named routes BEFORE /:id
router.get('/by-phone/:phone/analytics', authenticate, authorize('admin', 'manager'), c.getSupplierByPhoneAnalytics);
router.get('/:id/analytics', authenticate, authorize('admin', 'manager'), c.getSupplierAnalytics);
router.get('/:id', authenticate, authorize('admin', 'manager', 'staff'), c.getSupplier);
router.post('/', authenticate, authorize('admin', 'manager'), c.createSupplier);
router.put('/:id', authenticate, authorize('admin', 'manager'), c.updateSupplier);
router.delete('/:id', authenticate, authorize('admin', 'manager'), c.deleteSupplier);

module.exports = router;