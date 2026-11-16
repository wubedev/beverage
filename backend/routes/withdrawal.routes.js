'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/withdrawal.controller');

const router = Router();

router.get('/', authenticate, authorize('admin'), c.listWithdrawals);
router.post('/', authenticate, authorize('admin'), c.createWithdrawal);

module.exports = router;
