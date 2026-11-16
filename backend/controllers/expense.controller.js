'use strict';

const { z } = require('zod');
const expenseService = require('../services/expense.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const createSchema = z.object({
  description: z.string().min(1),
  amount: z.number().positive(),
  category: z.string().min(1),
  expense_date: z.string().optional(),
}).strict();

async function listExpenses(req, res) {
  try {
    const filters = {};
    if (req.query.from) filters.from = req.query.from;
    if (req.query.to) filters.to = req.query.to;
    if (req.query.category) filters.category = req.query.category;
    const data = await expenseService.listExpenses(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listExpenses'); }
}

async function createExpense(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await expenseService.createExpense(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createExpense'); }
}

async function deleteExpense(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    await expenseService.deleteExpense(id, req.user.user_id);
    res.json({ success: true, data: { message: 'Expense deleted' } });
  } catch (err) { sendError(res, err, 'deleteExpense'); }
}

module.exports = { listExpenses, createExpense, deleteExpense };
