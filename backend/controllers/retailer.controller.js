'use strict';

const { z } = require('zod');
const retailerService = require('../services/retailer.service');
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

const createSchema = z.object({
  business_name: z.string().min(1),
  phone: z.string().min(1),
  address: z.string().optional(),
  zone: z.string().optional(),
  user_id: z.number().int().positive().optional(),
}).strict();

const updateSchema = z.object({
  business_name: z.string().min(1).optional(),
  phone: z.string().min(1).optional(),
  address: z.string().optional(),
  zone: z.string().optional(),
  credit_limit: z.number().min(0).optional(),
}).strict();

const approveSchema = z.object({
  credit_limit: z.number().min(0).default(0),
}).strict();

async function listRetailers(req, res) {
  try {
    const filters = {};
    if (req.query.is_approved !== undefined) filters.is_approved = req.query.is_approved === 'true';
    const data = await retailerService.listRetailers(filters);
    res.json({ success: true, data });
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
    const data = await retailerService.updateRetailer(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'updateRetailer'); }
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

module.exports = { listRetailers, getRetailer, createRetailer, updateRetailer, approveRetailer, getRetailerDebt, getWalkIn };
