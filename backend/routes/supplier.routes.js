'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/supplier.controller');

const router = Router();

router.get('/', authenticate, c.listSuppliers);
router.get('/:id', authenticate, c.getSupplier);
router.post('/', authenticate, authorize('admin', 'manager'), c.createSupplier);
router.put('/:id', authenticate, authorize('admin', 'manager'), c.updateSupplier);
router.delete('/:id', authenticate, authorize('admin', 'manager'), c.deleteSupplier);

module.exports = router;
