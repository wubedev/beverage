'use strict';

const { z } = require('zod');
const stockService = require('../services/stock.service');
const { sendError } = require('../utils/errorResponse');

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

async function getStockByProduct(_req, res) {
  try {
    const data = await stockService.getStockByProduct();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockByProduct'); }
}

async function getStockByBatch(req, res) {
  try {
    const filters = {};
    if (req.query.product_id) filters.product_id = parseInt(req.query.product_id, 10);
    const data = await stockService.getStockByBatch(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockByBatch'); }
}

async function getExpiringBatches(_req, res) {
  try {
    const data = await stockService.getExpiringBatches();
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
    if (req.query.limit) filters.limit = parseInt(req.query.limit, 10);
    const data = await stockService.getStockMovements(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getStockMovements'); }
}

async function listDamageReports(req, res) {
  try {
    const filters = {};
    if (req.query.status) filters.status = req.query.status;
    const data = await stockService.listDamageReports(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listDamageReports'); }
}

const damageSchema = z.object({
  batch_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  quantity: z.number().int().positive(),
  reason: z.string().min(1, 'Reason is required'),
}).strict();

async function createDamageReport(req, res) {
  try {
    const body = damageSchema.parse(req.body);
    const data = await stockService.createDamageReport(body, req.user.user_id);
    res.status(201).json({ success: true, data });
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

async function rejectDamage(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'damage ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await stockService.rejectDamage(id, req.user.user_id);
    res.json({ success: true, data: { message: 'Damage rejected' } });
  } catch (err) { sendError(res, err, 'rejectDamage'); }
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

module.exports = {
  getStockByProduct, getStockByBatch, getExpiringBatches, getLowStock,
  getStockConsistency, getStockMovements,
  listDamageReports, createDamageReport, approveDamage, rejectDamage,
  listAlerts, markAlertRead,
};
