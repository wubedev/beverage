const { z } = require('zod');
const purchaseService = require('../services/purchase.service');
const { sendError } = require('../utils/errorResponse');

// ── Schemas ───────────────────────────────────────────────────────────

const purchaseItemSchema = z.object({
  product_id: z.number().int().positive().optional().nullable(),
  category: z.string().trim().min(1).optional(),
  brand: z.string().trim().min(1).optional(),
  size: z.string().trim().min(1).nullable().optional(),
  product_name: z.string().trim().min(1).optional(),
  quantity: z.number().int().positive(),
  unit_cost: z.number().positive(),
  expiry_date: z.string().min(1, 'Expiry date is required'),
  purchase_unit: z.string().trim().min(1).default('Crate'),
}).strict().refine(
  (d) => Boolean(d.product_id) || (Boolean(d.category) && Boolean(d.brand)),
  { message: 'Either product_id or category + brand is required' }
);

const createSchema = z.object({
  supplier_id: z.number().int().positive(),
  items: z.array(purchaseItemSchema).min(1, 'At least one item required').max(200, 'Too many items in one purchase'),
  notes: z.string().max(1000).optional(),
  amount_paid: z.number().min(0).optional(),
  payment_method: z.enum(['cash', 'bank', 'mobile']).optional(),
  payment_reference: z.string().max(120).optional(),
}).strict();

const voidSchema = z.object({
  reason: z.string().min(1, 'Reason is required').max(500),
}).strict();

const supplierPaymentSchema = z.object({
  supplier_id: z.number().int().positive(),
  purchase_id: z.number().int().positive().optional(),
  amount: z.number().positive(),
  method: z.enum(['cash', 'bank', 'mobile']),
  reference: z.string().max(120).optional(),
}).strict();

const purchasePaymentSchema = z.object({
  amount:         z.number().positive('Amount must be greater than 0'),
  method:         z.enum(['cash','bank','mobile','other']).optional(),
  payment_method: z.enum(['cash','bank','mobile','other']).optional(),
  reference:      z.string().max(120).optional().nullable(),
}).strict().transform((d) => ({
  amount: d.amount,
  method: d.payment_method || d.method || 'cash',
  reference: d.reference ?? undefined,
}));

function parseId(raw, label = 'ID') {
  const id = parseInt(raw, 10);
  if (isNaN(id)) return { error: `Invalid ${label}` };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

function redactPurchaseForStaff(purchase) {
  if (!purchase || typeof purchase !== 'object') return purchase;
  const { total_cost, amount_paid, balance, payment_status, payments, items, ...safe } = purchase;
  return {
    ...safe,
    items: Array.isArray(items)
      ? items.map(({ unit_cost, total, line_total, ...safeItem }) => safeItem)
      : items,
  };
}

async function createPurchase(req, res) {
  try {
    const body = createSchema.parse(req.body);
    if (req.user?.role === 'staff' && Number(body.amount_paid || 0) > 0) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Staff users cannot record or make supplier payments',
      });
    }
    const data = await purchaseService.createPurchase(body, req.user.user_id);
    const out = req.user?.role === 'staff' ? redactPurchaseForStaff(data) : data;
    res.status(201).json({ success: true, data: out });
  } catch (err) { handleZod(res, err, 'createPurchase'); }
}

async function listPurchases(req, res) {
  try {
    const filters = {};
    if (req.query.supplier_id) filters.supplier_id = parseInt(req.query.supplier_id, 10);
    if (req.query.status) filters.status = req.query.status;
    const data = await purchaseService.listPurchases(filters);
    const out = req.user?.role === 'staff' && Array.isArray(data)
      ? data.map(redactPurchaseForStaff)
      : data;
    res.json({ success: true, data: out });
  } catch (err) { sendError(res, err, 'listPurchases'); }
}

async function getPurchase(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'purchase ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await purchaseService.getPurchase(id);
    const out = req.user?.role === 'staff' ? redactPurchaseForStaff(data) : data;
    res.json({ success: true, data: out });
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
    // Add deprecation warning
    res.set('X-Deprecated', 'true');
    res.set('X-Deprecation-Message', 'Use POST /api/purchases/:id/payments instead');
    res.set('X-Deprecation-Date', '2024-12-31');
    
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

async function recordPurchasePayment(req, res) {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Invalid ID' });
    const body = purchasePaymentSchema.parse(req.body);
    const data = await purchaseService.recordPurchasePayment(id, body, req.user.user_id);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'recordPurchasePayment'); }
}

module.exports = {
  createPurchase, listPurchases, getPurchase, voidPurchase,
  listSupplierPayments, createSupplierPayment, getSupplierDebt, getPurchaseBalance,
  recordPurchasePayment,
};
