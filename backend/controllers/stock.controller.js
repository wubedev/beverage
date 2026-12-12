'use strict';

const { z } = require('zod');
const stockService = require('../services/stock.service');
const { sendError } = require('../utils/errorResponse');
const { validateSafeExternalUrl } = require('../utils/uploadSecurity');

function parseId(raw, label = 'ID') {
  const id = parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) return { error: `Invalid ${label}` };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

async function getStockByProduct(_req, res) {
  try {
    const data = await stockService.getStockByProduct();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockByProduct'); }
}

async function getStockByBatch(req, res) {
  try {
    const filters = {};
    if (req.query.product_id && req.query.product_id !== 'undefined' && req.query.product_id !== 'null') {
      const pid = parseInt(req.query.product_id, 10);
      if (!isNaN(pid)) filters.product_id = pid;
    }
    const data = await stockService.getStockByBatch(filters);
    const out = req.user?.role === 'staff' && Array.isArray(data)
      ? data.map(({ unit_cost, batch_value, ...safe }) => safe)
      : data;
    res.json({ success: true, data: out });
  } catch (err) { sendError(res, err, 'getStockByBatch'); }
}

async function getExpiringBatches(req, res) {
  try {
    const days = req.query.days ? parseInt(req.query.days, 10) : 60;
    const data = await stockService.getExpiringBatches({ days });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getExpiringBatches'); }
}

async function getLowStock(_req, res) {
  try {
    const data = await stockService.getLowStock();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getLowStock'); }
}

async function getStockConsistency(_req, res) {
  try {
    const data = await stockService.getStockConsistency();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockConsistency'); }
}

async function getStockMovements(req, res) {
  try {
    const filters = {};
    if (req.query.product_id) filters.product_id = parseInt(req.query.product_id, 10);
    if (req.query.batch_id) filters.batch_id = parseInt(req.query.batch_id, 10);
    if (req.query.movement_type) filters.movement_type = req.query.movement_type;
    if (req.query.from_date) filters.from_date = req.query.from_date;
    if (req.query.to_date) filters.to_date = req.query.to_date;
    if (req.query.user_id) filters.user_id = parseInt(req.query.user_id, 10);
    if (req.query.limit) {
      const lim = parseInt(req.query.limit, 10);
      if (!Number.isNaN(lim) && lim > 0) filters.limit = Math.min(lim, 200);
    }
    const data = await stockService.getStockMovements(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockMovements'); }
}

async function getStockKpis(req, res) {
  try {
    const data = await stockService.getStockKpis();
    if (req.user?.role === 'staff' && data && typeof data === 'object') {
      const { sellable_inventory_value, total_inventory_value, ...safe } = data;
      return res.json({ success: true, data: safe });
    }
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockKpis'); }
}

async function getDamageSummary(req, res) {
  try {
    const data = await stockService.getDamageSummary();
    if (req.user?.role === 'staff' && data && typeof data === 'object') {
      const { total_approved_loss, pending_estimated_loss, ...safe } = data;
      return res.json({ success: true, data: safe });
    }
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getDamageSummary'); }
}

async function listDamageReports(req, res) {
  try {
    const cleanStr = (val) => (val && val !== 'undefined' && val !== 'null' ? String(val).trim() : undefined);
    const cleanInt = (val) => {
      if (!val || val === 'undefined' || val === 'null') return undefined;
      const parsed = parseInt(val, 10);
      return isNaN(parsed) ? undefined : parsed;
    };

    const filters = {
      status: cleanStr(req.query.status) || 'all',
      category_id: cleanInt(req.query.category_id),
      product_id: cleanInt(req.query.product_id),
      from: cleanStr(req.query.from),
      to: cleanStr(req.query.to),
      search: cleanStr(req.query.search),
      limit: Math.min(Math.max(cleanInt(req.query.limit) || 50, 1), 200),
      offset: Math.max(cleanInt(req.query.offset) || 0, 0),
    };
    const data = await stockService.listDamageReports(filters);
    const out = req.user?.role === 'staff' && Array.isArray(data)
      ? data.map(({ unit_cost, damage_value, ...safe }) => safe)
      : data;
    res.json({ success: true, data: out });
  } catch (err) { sendError(res, err, 'listDamageReports'); }
}

const safeEvidenceUrlSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
  z.string()
    .trim()
    .max(1000, 'Evidence URL must be 1000 characters or fewer')
    .refine(
      (u) => validateSafeExternalUrl(u, { allowRelativeAssets: false }).valid,
      'Evidence URL must be a valid external http:// or https:// URL'
    )
    .optional()
    .nullable()
);

const damageSchema = z.object({
  batch_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  damage_unit: z.enum(['Bottle', 'Crate', 'Dozen', 'package']).optional().default('package'),
  quantity: z.number().int().positive(),
  reason: z.enum(['Broken', 'Leaking', 'Expired', 'Spoiled', 'Contaminated', 'Handling damage', 'Other']).optional().nullable(),
  description: z.string().optional().nullable(),
  evidence_url: safeEvidenceUrlSchema,
}).strict();

async function createDamageReport(req, res) {
  try {
    const body = damageSchema.parse(req.body);
    const data = await stockService.createDamageReport(body, req.user.user_id);
    const out = req.user?.role === 'staff'
      ? (({ unit_cost, damage_value, ...safe }) => safe)(data)
      : data;
    res.status(201).json({ success: true, data: out });
  } catch (err) { handleZod(res, err, 'createDamageReport'); }
}

async function approveDamage(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'damage ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await stockService.approveDamage(id, req.user.user_id);
    res.json({ success: true, data: { message: 'Damage approved, stock deducted' } });
  } catch (err) { sendError(res, err, 'approveDamage'); }
}

const rejectDamageSchema = z.object({
  rejection_reason: z.string().min(2, 'Rejection reason is required (minimum 2 characters)'),
}).strict();

async function rejectDamage(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'damage ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = rejectDamageSchema.parse(req.body);
    await stockService.rejectDamage(id, body.rejection_reason, req.user.user_id);
    res.json({ success: true, data: { message: 'Damage report rejected' } });
  } catch (err) { 
    if (err instanceof z.ZodError) return handleZod(res, err, 'rejectDamage');
    sendError(res, err, 'rejectDamage'); 
  }
}

async function getPackagingConversions(_req, res) {
  try {
    const data = await stockService.getPackagingConversions();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getPackagingConversions'); }
}

const conversionSchema = z.object({
  pieces_per_unit: z.number().int().min(1).max(100),
}).strict();

async function updatePackagingConversion(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'product ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = conversionSchema.parse(req.body);
    const data = await stockService.updatePackagingConversion(id, body.pieces_per_unit, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) {
    if (err instanceof z.ZodError) return handleZod(res, err, 'updatePackagingConversion');
    sendError(res, err, 'updatePackagingConversion');
  }
}

async function listAlerts(req, res) {
  try {
    const filters = {};
    if (req.query.is_read !== undefined) filters.is_read = req.query.is_read === 'true';
    const data = await stockService.listAlerts(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listAlerts'); }
}

async function markAlertRead(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'alert ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await stockService.markAlertRead(id);
    res.json({ success: true, data: { message: 'Alert marked as read' } });
  } catch (err) { sendError(res, err, 'markAlertRead'); }
}

async function getExpiryNotificationsStatus(_req, res) {
  try {
    const data = await stockService.getExpiryNotificationsStatus();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getExpiryNotificationsStatus'); }
}

module.exports = {
  getStockByProduct, getStockByBatch, getExpiringBatches, getLowStock,
  getStockConsistency, getStockMovements, getStockKpis,
  getDamageSummary,
  listDamageReports, createDamageReport, approveDamage, rejectDamage,
  getPackagingConversions, updatePackagingConversion,
  listAlerts, markAlertRead,
  getExpiryNotificationsStatus,
};
