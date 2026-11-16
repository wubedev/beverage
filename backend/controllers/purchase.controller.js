'use strict';

const { z } = require('zod');
const purchaseService = require('../services/purchase.service');
const { sendError } = require('../utils/errorResponse');

const purchaseItemSchema = z.object({
  product_id: z.number().int().positive(),
  quantity: z.number().int().positive(),
  unit_cost: z.number().positive(),
  expiry_date: z.string().min(1, 'Expiry date is required'),
});

const createSchema = z.object({
  supplier_id: z.number().int().positive(),
  items: z.array(purchaseItemSchema).min(1, 'At least one item required'),
  notes: z.string().optional(),
}).strict();

const voidSchema = z.object({
  reason: z.string().min(1, 'Reason is required'),
}).strict();

const supplierPaymentSchema = z.object({
  supplier_id: z.number().int().positive(),
  purchase_id: z.number().int().positive().optional(),
  amount: z.number().positive(),
  method: z.enum(['cash', 'bank', 'mobile']),
  reference: z.string().optional(),
}).strict();

function parseId(raw, label = 'ID') {
  const id = parseInt(raw, 10);
  if (isNaN(id)) return { error: `Invalid ${label}` };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

async function createPurchase(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await purchaseService.createPurchase(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createPurchase'); }
}

async function listPurchases(req, res) {
  try {
    const filters = {};
    if (req.query.supplier_id) filters.supplier_id = parseInt(req.query.supplier_id, 10);
    if (req.query.status) filters.status = req.query.status;
    const data = await purchaseService.listPurchases(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listPurchases'); }
}

async function getPurchase(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'purchase ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await purchaseService.getPurchase(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getPurchase'); }
}

async function voidPurchase(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'purchase ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = voidSchema.parse(req.body);
    await purchaseService.voidPurchase(id, body.reason, req.user.user_id);
    res.json({ success: true, data: { message: 'Purchase voided' } });
  } catch (err) { handleZod(res, err, 'voidPurchase'); }
}

async function listSupplierPayments(req, res) {
  try {
    const filters = {};
    if (req.query.supplier_id) filters.supplier_id = parseInt(req.query.supplier_id, 10);
    const data = await purchaseService.listSupplierPayments(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listSupplierPayments'); }
}

async function createSupplierPayment(req, res) {
  try {
    const body = supplierPaymentSchema.parse(req.body);
    const data = await purchaseService.createSupplierPayment(body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createSupplierPayment'); }
}

async function getSupplierDebt(_req, res) {
  try {
    const data = await purchaseService.getSupplierDebt();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSupplierDebt'); }
}

async function getPurchaseBalance(req, res) {
  try {
    const filters = {};
    if (req.query.supplier_id) filters.supplier_id = parseInt(req.query.supplier_id, 10);
    const data = await purchaseService.getPurchaseBalance(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getPurchaseBalance'); }
}

module.exports = {
  createPurchase, listPurchases, getPurchase, voidPurchase,
  listSupplierPayments, createSupplierPayment, getSupplierDebt, getPurchaseBalance,
};
