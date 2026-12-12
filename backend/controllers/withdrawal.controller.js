'use strict';

const { z } = require('zod');
const withdrawalService = require('../services/withdrawal.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const createSchema = z.object({
  amount: z.number().positive(),
  reason: z.string().optional(),
  withdrawal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'withdrawal_date must be YYYY-MM-DD').optional(),
}).strict();

async function listWithdrawals(req, res) {
  try {
    const filters = {};
    if (req.query.from) filters.from = req.query.from;
    if (req.query.to) filters.to = req.query.to;
    const data = await withdrawalService.listWithdrawals(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listWithdrawals'); }
}

async function createWithdrawal(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await withdrawalService.createWithdrawal(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createWithdrawal'); }
}

module.exports = { listWithdrawals, createWithdrawal };
