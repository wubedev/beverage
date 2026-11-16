'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/expense.controller');

const router = Router();

router.get('/', authenticate, authorize('admin', 'manager'), c.listExpenses);
router.post('/', authenticate, authorize('admin', 'manager'), c.createExpense);
router.delete('/:id', authenticate, authorize('admin'), c.deleteExpense);

module.exports = router;
