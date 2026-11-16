'use strict';

const { z } = require('zod');
const supplierService = require('../services/supplier.service');
const { sendError } = require('../utils/errorResponse');

const createSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().optional(),
  category_ids: z.array(z.number().int().positive()).optional(),
}).strict();

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  address: z.string().optional(),
  is_active: z.boolean().optional(),
  category_ids: z.array(z.number().int().positive()).optional(),
}).strict();

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (isNaN(id)) return { error: 'Invalid supplier ID' };
  return { id };
}

function handleZodError(res, err, context) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: err.errors.map((e) => e.message).join('; '),
    });
  }
  sendError(res, err, context);
}

async function listSuppliers(req, res) {
  try {
    const filters = {};
    if (req.query.is_active !== undefined) filters.is_active = req.query.is_active === 'true';
    const data = await supplierService.listSuppliers(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listSuppliers'); }
}

async function getSupplier(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await supplierService.getSupplier(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getSupplier'); }
}

async function createSupplier(req, res) {
  try {
    const body = createSchema.parse(req.body);
    const data = await supplierService.createSupplier(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createSupplier'); }
}

async function updateSupplier(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = updateSchema.parse(req.body);
    const data = await supplierService.updateSupplier(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateSupplier'); }
}

async function deleteSupplier(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await supplierService.deleteSupplier(id);
    res.json({ success: true, data: { message: 'Supplier deleted' } });
  } catch (err) { sendError(res, err, 'deleteSupplier'); }
}

module.exports = { listSuppliers, getSupplier, createSupplier, updateSupplier, deleteSupplier };
