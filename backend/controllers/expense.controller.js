'use strict';

const { z } = require('zod');
const expenseService = require('../services/expense.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const createSchema = z.object({
  description: z.string().min(1, 'Description is required'),
  amount: z.number().positive('Amount must be greater than 0'),
  category: z.string().min(1, 'Category is required'),
  payment_method: z.enum(['cash', 'bank', 'mobile', 'credit', 'other']).optional().default('cash'),
  reference: z.string().optional().nullable(),
  reason: z.string().optional().nullable(),
  expense_date: z.string().optional(),
}).strict();

const paySchema = z.object({
  amount: z.number().positive('Payment amount must be greater than 0'),
  method: z.enum(['cash', 'bank', 'mobile', 'other']).optional(),
  payment_method: z.enum(['cash', 'bank', 'mobile', 'other']).optional(),
  reference: z.string().optional().nullable(),
}).strict().transform((d) => ({
  amount: d.amount,
  method: d.payment_method || d.method || 'cash',
  reference: d.reference,
}));

const voidSchema = z.object({
  reason: z.string().min(3, 'Void reason must be at least 3 characters'),
}).strict();

async function getExpenseSummary(_req, res) {
  try {
    const data = await expenseService.getExpenseSummary();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getExpenseSummary'); }
}

async function listExpenses(req, res) {
  try {
    const filters = {};
    if (req.query.from) filters.from = req.query.from;
    if (req.query.to) filters.to = req.query.to;
    if (req.query.category) filters.category = req.query.category;
    if (req.query.payment_method) filters.payment_method = req.query.payment_method;
    if (req.query.status) filters.status = req.query.status;
    if (req.query.search) filters.search = req.query.search.trim();
    if (req.query.page !== undefined) {
      filters.page = parseInt(req.query.page, 10) || 1;
      if (req.query.page_size !== undefined) filters.page_size = parseInt(req.query.page_size, 10) || 20;
    }

    const result = await expenseService.listExpenses(filters);
    if (result && result.pagination) {
      return res.json({
        success: true,
        data: result.rows,
        filtered_active_total: result.filtered_active_total,
        pagination: result.pagination,
      });
    }
    res.json({ success: true, data: result });
  } catch (err) { sendError(res, err, 'listExpenses'); }
}

async function createExpense(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await expenseService.createExpense(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createExpense'); }
}

async function voidExpense(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    const body = voidSchema.parse(req.body);
    const data = await expenseService.voidExpense(id, body, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'voidExpense'); }
}

async function payExpense(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    const body = paySchema.parse(req.body);
    const data = await expenseService.payExpense(id, body, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'payExpense'); }
}

module.exports = { getExpenseSummary, listExpenses, createExpense, voidExpense, payExpense };
