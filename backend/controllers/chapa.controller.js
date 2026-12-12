'use strict';

const { z } = require('zod');
const chapaService = require('../services/chapa.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
    });
  }
  return sendError(res, err, ctx);
}

const initSchema = z
  .object({
    sale_id: z.number().int().positive(),
    email: z.string().email().optional(),
    customer_name: z.string().trim().min(1).max(150).optional(),
    phone: z.string().trim().min(7).max(30).optional(),
  })
  .strict();

async function initialize(req, res) {
  try {
    const body = initSchema.parse(req.body);
    const data = await chapaService.initializePayment(body.sale_id, req.user, body);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'chapaInitialize');
  }
}

async function verify(req, res) {
  try {
    const ref = req.params.txRef;
    if (!ref) {
      return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Payment reference required' });
    }
    const data = await chapaService.verifyPayment(ref, req.user);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'chapaVerify');
  }
}

async function webhook(req, res) {
  try {
    const data = await chapaService.handleWebhook(req);
    res.json({ success: true, data: { status: data.status, fulfilled: !!data.fulfilled } });
  } catch (err) {
    sendError(res, err, 'chapaWebhook');
  }
}

/**
 * Chapa Hosted Checkout client-side JSONP callback (`GET /api/chapa/callback`).
 * NEVER trusts query `status`; strictly triggers server-side verifyPayment(ref).
 */
async function callbackGet(req, res) {
  const ref = String(req.query.trx_ref || req.query.tx_ref || req.query.merchant_reference || '').trim();
  let result = null;
  if (ref) {
    try {
      result = await chapaService.verifyPayment(ref, null);
    } catch (err) {
      console.warn('[chapaCallbackGet] verify check failed:', err.message);
    }
  }
  const payload = {
    success: true,
    data: result ? { status: result.status, fulfilled: !!result.fulfilled } : { status: 'received' },
  };
  if (req.query.callback) {
    return res.jsonp(payload);
  }
  return res.json(payload);
}

module.exports = { initialize, verify, webhook, callbackGet };
