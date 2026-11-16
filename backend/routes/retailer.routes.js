'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/retailer.controller');

const router = Router();

router.get('/', authenticate, c.listRetailers);
router.get('/debt', authenticate, c.getRetailerDebt);
router.get('/walk-in', authenticate, c.getWalkIn);
router.get('/:id', authenticate, c.getRetailer);
router.post('/', authenticate, authorize('admin', 'manager', 'staff'), c.createRetailer);
router.put('/:id', authenticate, authorize('admin'), c.updateRetailer);
router.post('/:id/approve', authenticate, authorize('admin'), c.approveRetailer);

module.exports = router;
