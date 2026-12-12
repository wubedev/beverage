'use strict';

const { z } = require('zod');
const retailerService = require('../services/retailer.service');
const { sendError } = require('../utils/errorResponse');

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) return { error: 'Invalid ID' };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: (err.issues || err.errors || []).map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

const createSchema = z.object({
  business_name: z.string().min(1, 'Business name is required'),
  phone: z.string().min(1, 'Phone is required'),
  address: z.string().optional().nullable(),
  zone: z.string().optional().nullable(),
  user_id: z.number().int().positive().optional().nullable(),
}).strict();

const updateSchema = z.object({
  business_name: z.string().min(1).optional(),
  phone: z.string().min(1).optional(),
  address: z.string().optional().nullable(),
  zone: z.string().optional().nullable(),
  credit_limit: z.number().min(0).optional(),
  is_active: z.boolean().optional(),
}).strict();

const approveSchema = z.object({
  credit_limit: z.number().min(0).default(0),
}).strict();

async function listRetailers(req, res) {
  try {
    const filters = {};
    if (req.query.is_approved !== undefined) filters.is_approved = req.query.is_approved === 'true';
    if (req.query.is_active !== undefined) filters.is_active = req.query.is_active === 'true';
    if (req.query.search) filters.search = req.query.search.trim();
    if (req.query.standing) filters.standing = req.query.standing.trim();
    if (req.query.from_date) filters.from_date = req.query.from_date.trim();
    if (req.query.to_date) filters.to_date = req.query.to_date.trim();
    if (req.query.sort_by) filters.sort_by = req.query.sort_by.trim();
    if (req.query.sort_dir) filters.sort_dir = req.query.sort_dir.trim();
    if (req.query.exclude_walkin === 'true') filters.exclude_walkin = true;
    if (req.query.page !== undefined) {
      filters.page = parseInt(req.query.page, 10) || 1;
      if (req.query.page_size !== undefined) filters.page_size = parseInt(req.query.page_size, 10) || 20;
    }

    const result = await retailerService.listRetailers(filters);
    if (result && result.pagination) {
      return res.json({ success: true, data: result.rows, pagination: result.pagination });
    }
    res.json({ success: true, data: result });
  } catch (err) { sendError(res, err, 'listRetailers'); }
}

async function getRetailer(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await retailerService.getRetailer(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getRetailer'); }
}

async function createRetailer(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await retailerService.createRetailer(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createRetailer'); }
}

async function updateRetailer(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = updateSchema.parse(req.body);
    if (req.user?.role !== 'admin' && (body.credit_limit !== undefined || body.is_active !== undefined)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only admin users can modify retailer credit limits or account status',
      });
    }
    const data = await retailerService.updateRetailer(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'updateRetailer'); }
}

async function toggleRetailerStatus(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const retailer = await retailerService.getRetailer(id);
    const updated = await retailerService.updateRetailer(id, { is_active: !retailer.is_active });
    res.json({ success: true, data: updated });
  } catch (err) { sendError(res, err, 'toggleRetailerStatus'); }
}

async function approveRetailer(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = approveSchema.parse(req.body);
    const data = await retailerService.approveRetailer(id, body.credit_limit, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'approveRetailer'); }
}

async function getRetailerDebt(_req, res) {
  try {
    const data = await retailerService.getRetailerDebt();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getRetailerDebt'); }
}

async function getWalkIn(_req, res) {
  try {
    const data = await retailerService.getOrCreateWalkIn();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getWalkIn'); }
}

async function getRetailerAnalytics(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await retailerService.getRetailerAnalytics(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getRetailerAnalytics'); }
}

async function getPaymentOverview(_req, res) {
  try {
    const data = await retailerService.getRetailerPaymentOverview();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getPaymentOverview'); }
}

module.exports = {
  listRetailers, getRetailer, createRetailer, updateRetailer,
  toggleRetailerStatus, approveRetailer, getRetailerDebt, getWalkIn,
  getRetailerAnalytics, getPaymentOverview
};
