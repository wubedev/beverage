'use strict';

const { z } = require('zod');
const paymentService = require('../services/payment.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const paymentSchema = z.object({
  sale_id: z.number().int().positive(),
  amount: z.number().positive(),
  method: z.enum(['cash', 'bank', 'mobile', 'chapa']),
  reference: z.string().optional(),
}).strict();

async function listPayments(req, res) {
  try {
    const filters = {};
    if (req.query.sale_id) filters.sale_id = parseInt(req.query.sale_id, 10);
    if (req.query.retailer_id) filters.retailer_id = parseInt(req.query.retailer_id, 10);
    const data = await paymentService.listPayments(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listPayments'); }
}

async function createPayment(req, res) {
  try {
    // Add deprecation warning
    res.set('X-Deprecated', 'true');
    res.set('X-Deprecation-Message', 'Use POST /api/sales/:id/payments instead');
    res.set('X-Deprecation-Date', '2024-12-31');
    
    const body = paymentSchema.parse(req.body);
    const data = await paymentService.createPayment(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createPayment'); }
}

module.exports = { listPayments, createPayment };
