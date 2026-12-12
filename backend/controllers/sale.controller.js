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
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const checkoutItemSchema = z.object({
  product_id: z.number().int().positive(),
  quantity: z.number().int().positive(),
});

const checkoutSchema = z.object({
  retailer_id: z.number().int().positive(),
  items: z.array(checkoutItemSchema).min(1, 'At least one item required').max(200, 'Too many items in one checkout'),
  delivery_type: z.enum(['pickup', 'owner_delivery']).default('pickup'),
  delivery_zone: z.string().max(100).optional().nullable(),
  payment_amount: z.number().min(0).optional().nullable(),
  payment_method: z.enum(['cash', 'bank', 'mobile', 'chapa']).default('cash'),
  payment_reference: z.string().max(120).optional().nullable(),
  shown_total: z.number().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  authorize_credit: z.boolean().optional().default(false),
  customer_name: z.string().max(150).optional().nullable(),
  customer_phone: z.string().max(40).optional().nullable(),
}).strict();

const voidSchema = z.object({
  reason: z.string().min(1, 'Reason is required'),
}).strict();

async function checkout(req, res) {
  try {
    const body = checkoutSchema.parse(req.body);
    const data = await saleService.checkout(body, req.user);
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

module.exports = { quickSale, listQuickSales, checkout, listSales, getSale, voidSale, getPosCatalog, getSaleBalance, recordSalePayment, recordQuickSalePayment };

async function listQuickSales(_req, res) {
  try {
    const data = await saleService.listQuickSales();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listQuickSales'); }
}

// ── Schemas and handler for quickSale ────────────────────────────────

const quickSaleSchema = z.object({
  category:           z.string().min(1, 'Category is required'),
  brand:              z.string().nullish(),
  product:            z.string().min(1, 'Product is required'),
  size:               z.string().nullish(),
  quantity_crate:     z.number().int().positive('Quantity must be positive'),
  price:              z.number().positive('Price must be positive').optional(),
  customer_name:      z.string().min(1, 'Customer name is required'),
  customer_phone:     z.string().min(1, 'Customer phone is required'),
  retailer_id:        z.number().int().positive().nullish(),
  delivery_cost:      z.number().min(0).default(0),
  shop_paid_delivery: z.boolean().default(false),
  amount_paid:        z.number().min(0).default(0),
  payment_method:     z.enum(['cash','bank','mobile','other']).default('cash'),
  payment_reference:  z.string().optional(),
  authorize_credit:   z.boolean().optional().default(false),
})
.refine(
  (d) => d.shop_paid_delivery === true || d.delivery_cost === 0,
  { message: 'delivery_cost must be 0 when shop_paid_delivery is false', path: ['delivery_cost'] }
)
.refine(
  (data) => {
    const needsSize = data.category === "Water" || data.category === "Juice";
    return needsSize ? !!data.size : !data.size;
  },
  { message: "Size is required for Water and Juice, and not allowed for Soft Drinks", path: ["size"] }
);

async function quickSale(req, res) {
  try {
    const body = quickSaleSchema.parse(req.body);
    const data = await saleService.quickSale(body, req.user);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'quickSale'); }
}

const salePaymentSchema = z.object({
  amount:         z.number().positive('Amount must be greater than 0'),
  method:         z.enum(['cash','bank','mobile','other']).optional(),
  payment_method: z.enum(['cash','bank','mobile','other']).optional(),
  reference:      z.string().max(120).optional().nullable(),
}).strict().transform((d) => ({
  amount: d.amount,
  method: d.payment_method || d.method || 'cash',
  reference: d.reference ?? undefined,
}));

async function recordSalePayment(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    const body = salePaymentSchema.parse(req.body);
    const data = await saleService.recordSalePayment(id, body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'recordSalePayment'); }
}

async function recordQuickSalePayment(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    const body = salePaymentSchema.parse(req.body);
    const data = await saleService.recordQuickSalePayment(id, body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'recordQuickSalePayment'); }
}
