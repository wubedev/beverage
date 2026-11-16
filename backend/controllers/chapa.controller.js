'use strict';

const { z } = require('zod');
const chapaService = require('../services/chapa.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const initSchema = z.object({
  sale_id: z.number().int().positive(),
  amount: z.number().positive(),
  email: z.string().email().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
}).strict();

async function initialize(req, res) {
  try {
    const body = initSchema.parse(req.body);
    const data = await chapaService.initializePayment(
      body.sale_id, body.amount,
      body.email || req.user.email,
      body.first_name || req.user.full_name?.split(' ')[0] || '',
      body.last_name || req.user.full_name?.split(' ').slice(1).join(' ') || ''
    );
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'chapaInitialize'); }
}

async function verify(req, res) {
  try {
    const txRef = req.params.txRef;
    if (!txRef) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'tx_ref required' });
    const data = await chapaService.verifyPayment(txRef);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'chapaVerify'); }
}

async function callback(req, res) {
  try {
    const txRef = req.body.tx_ref || req.query.tx_ref;
    if (!txRef) return res.status(400).json({ success: false, message: 'tx_ref required' });
    await chapaService.handleCallback(txRef);
    res.json({ success: true });
  } catch (err) { sendError(res, err, 'chapaCallback'); }
}

module.exports = { initialize, verify, callback };
