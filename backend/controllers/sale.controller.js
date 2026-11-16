'use strict';

const { z } = require('zod');
const saleService = require('../services/sale.service');
const { sendError } = require('../utils/errorResponse');

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (isNaN(id)) return { error: 'Invalid ID' };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const checkoutItemSchema = z.object({
  product_id: z.number().int().positive(),
  quantity: z.number().int().positive(),
});

const checkoutSchema = z.object({
  retailer_id: z.number().int().positive(),
  items: z.array(checkoutItemSchema).min(1, 'At least one item required'),
  delivery_type: z.enum(['pickup', 'owner_delivery']).default('pickup'),
  delivery_zone: z.string().optional(),
  payment_amount: z.number().min(0).optional(),
  payment_method: z.enum(['cash', 'bank', 'mobile', 'chapa']).default('cash'),
  payment_reference: z.string().optional(),
  shown_total: z.number().optional(),
}).strict();

const voidSchema = z.object({
  reason: z.string().min(1, 'Reason is required'),
}).strict();

async function checkout(req, res) {
  try {
    const body = checkoutSchema.parse(req.body);
    const data = await saleService.checkout(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'checkout'); }
}

async function listSales(req, res) {
  try {
    const filters = {};
    if (req.query.retailer_id) filters.retailer_id = parseInt(req.query.retailer_id, 10);
    if (req.query.status) filters.status = req.query.status;
    if (req.query.from) filters.from = req.query.from;
    if (req.query.to) filters.to = req.query.to;
    const data = await saleService.listSales(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listSales'); }
}

async function getSale(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await saleService.getSale(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSale'); }
}

async function voidSale(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = voidSchema.parse(req.body);
    await saleService.voidSale(id, body.reason, req.user.user_id);
    res.json({ success: true, data: { message: 'Sale voided' } });
  } catch (err) { handleZod(res, err, 'voidSale'); }
}

async function getPosCatalog(_req, res) {
  try {
    const data = await saleService.getPosCatalog();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getPosCatalog'); }
}

async function getSaleBalance(req, res) {
  try {
    const filters = {};
    if (req.query.retailer_id) filters.retailer_id = parseInt(req.query.retailer_id, 10);
    const data = await saleService.getSaleBalance(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSaleBalance'); }
}

module.exports = { checkout, listSales, getSale, voidSale, getPosCatalog, getSaleBalance };
