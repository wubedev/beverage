'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/expense.controller');

const router = Router();

router.get('/summary', authenticate, authorize('admin', 'manager'), c.getExpenseSummary);
router.get('/', authenticate, authorize('admin', 'manager'), c.listExpenses);
router.post('/', authenticate, authorize('admin', 'manager'), c.createExpense);
router.post('/:id/pay', authenticate, authorize('admin', 'manager'), c.payExpense);
router.post('/:id/void', authenticate, authorize('admin'), c.voidExpense);

module.exports = router;
