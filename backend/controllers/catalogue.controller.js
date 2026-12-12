'use strict';

const { z } = require('zod');
const catalogueService = require('../services/catalogue.service');
const { sendError } = require('../utils/errorResponse');

// ── Schemas ──────────────────────────────────────────────────────────

const categoryCreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  description: z.string().trim().nullable().optional(),
  category_unit: z.enum(['Crate', 'Dozen']).default('Crate'),
  requires_size: z.boolean().default(false),
  allowed_sizes: z.array(z.string().trim().min(1)).default([]),
  default_container: z.enum(['pet', 'glass']).default('pet'),
  is_active: z.boolean().default(true),
}).strict();

const categoryUpdateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  description: z.string().trim().nullable().optional(),
  category_unit: z.enum(['Crate', 'Dozen']).optional(),
  requires_size: z.boolean().optional(),
  allowed_sizes: z.array(z.string().trim().min(1)).optional(),
  default_container: z.enum(['pet', 'glass']).optional(),
  is_active: z.boolean().optional(),
}).strict();

const brandCreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  category_id: z.coerce.number().int().positive('category_id is required'),
  is_active: z.boolean().default(true),
}).strict();

const brandUpdateSchema = z.object({
  name: z.string().trim().min(1).optional(),
  category_id: z.coerce.number().int().positive().optional(),
  is_active: z.boolean().optional(),
}).strict();

const productCreateSchema = z.object({
  category_id: z.number().int().positive('Valid category_id is required'),
  brand_id: z.number().int().positive('Valid brand_id is required'),
  name: z.string().min(1, 'Name is required'),
  size: z.string().nullable().optional(),
  container: z.enum(['glass', 'pet'], { message: "Container must be 'glass' or 'pet'" }).default('pet'),
  unit_price: z.number().positive('Price must be positive').nullable().optional(),
  reorder_level: z.number().int().min(0).optional(),
}).strict();

const productUpdateSchema = z.object({
  category_id: z.number().int().positive().optional(),
  brand_id: z.number().int().positive().nullable().optional(),
  name: z.string().min(1).optional(),
  size: z.string().optional(),
  container: z.string().optional(),
  unit_price: z.number().positive().optional(),
  reorder_level: z.number().int().min(0).optional(),
  is_active: z.boolean().optional(),
}).strict();

const deliveryRateCreateSchema = z.object({
  category_id: z.number().int().positive('Valid category_id is required'),
  zone: z.string().trim().min(1, 'Zone is required'),
  fee_per_order: z.number().min(0).optional(),
  fee_per_crate: z.number().min(0).optional(),
  fee_per_unit: z.number().min(0).optional(),
  is_active: z.boolean().optional(),
}).strict();

const deliveryRateUpdateSchema = z.object({
  zone: z.string().trim().min(1).optional(),
  fee_per_order: z.number().min(0).optional(),
  fee_per_crate: z.number().min(0).optional(),
  fee_per_unit: z.number().min(0).optional(),
  is_active: z.boolean().optional(),
}).strict();

const zoneRateCreateSchema = z.object({
  zone: z.string().trim().min(1, 'Destination Qebele is required'),
  fee_per_unit: z.coerce.number().min(0, 'Rate must be >= 0'),
  is_active: z.boolean().optional().default(true),
}).strict();

const zoneRateUpdateSchema = z.object({
  new_zone: z.string().trim().min(1).optional(),
  fee_per_unit: z.coerce.number().min(0).optional(),
  is_active: z.boolean().optional(),
}).strict();

// ── Helpers ──────────────────────────────────────────────────────────

function parseId(raw, label = 'ID') {
  const id = parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) return { error: `Invalid ${label}` };
  return { id };
}

function handleZodError(res, err, context) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
    });
  }
  sendError(res, err, context);
}

// ── Categories ───────────────────────────────────────────────────────

async function listCategories(req, res) {
  try {
    const activeOnly = req.query.activeOnly === 'true' || req.query.active_only === 'true';
    const data = await catalogueService.listCategories({ activeOnly });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listCategories'); }
}

async function getCategory(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'category ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await catalogueService.getCategory(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getCategory'); }
}

async function createCategory(req, res) {
  try {
    const body = categoryCreateSchema.parse(req.body);
    const data = await catalogueService.createCategory(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createCategory'); }
}

async function updateCategory(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'category ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = categoryUpdateSchema.parse(req.body);
    const data = await catalogueService.updateCategory(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateCategory'); }
}

async function deleteCategory(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'category ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await catalogueService.deleteCategory(id);
    res.json({ success: true, data: { message: 'Category deleted' } });
  } catch (err) { sendError(res, err, 'deleteCategory'); }
}

// ── Brands ───────────────────────────────────────────────────────────

async function listBrands(req, res) {
  try {
    const { category_id, activeOnly, active_only } = req.query;
    const data = await catalogueService.listBrands({
      category_id: category_id ? parseInt(category_id, 10) : undefined,
      activeOnly: activeOnly === 'true' || active_only === 'true',
    });
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listBrands'); }
}

async function getBrand(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'brand ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await catalogueService.getBrand(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getBrand'); }
}

async function createBrand(req, res) {
  try {
    const body = brandCreateSchema.parse(req.body);
    const data = await catalogueService.createBrand(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createBrand'); }
}

async function updateBrand(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'brand ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = brandUpdateSchema.parse(req.body);
    const data = await catalogueService.updateBrand(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateBrand'); }
}

async function deleteBrand(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'brand ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await catalogueService.deleteBrand(id);
    res.json({ success: true, data: { message: 'Brand deleted' } });
  } catch (err) { sendError(res, err, 'deleteBrand'); }
}

// ── Products ─────────────────────────────────────────────────────────

async function listProducts(req, res) {
  try {
    const filters = {};
    if (req.query.category_id) filters.category_id = parseInt(req.query.category_id, 10);
    if (req.query.brand_id) filters.brand_id = parseInt(req.query.brand_id, 10);
    if (req.query.is_active !== undefined) filters.is_active = req.query.is_active === 'true';
    const data = await catalogueService.listProducts(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listProducts'); }
}

async function getProduct(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'product ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await catalogueService.getProduct(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getProduct'); }
}

async function createProduct(req, res) {
  try {
    const body = productCreateSchema.parse(req.body);
    if (body.unit_price !== undefined && body.unit_price !== null && req.user?.role !== 'admin') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only admin users can set product selling prices',
      });
    }
    const data = await catalogueService.createProduct(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createProduct'); }
}

async function updateProduct(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'product ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = productUpdateSchema.parse(req.body);
    const data = await catalogueService.updateProduct(id, body, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateProduct'); }
}

async function getProductPriceHistory(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'product ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await catalogueService.getProductPriceHistory(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getProductPriceHistory'); }
}

// ── Delivery Rates ───────────────────────────────────────────────────

async function listDeliveryRates(req, res) {
  try {
    const filters = {};
    if (req.query.category_id) filters.category_id = parseInt(req.query.category_id, 10);
    if (req.query.zone) filters.zone = req.query.zone;
    if (req.query.activeOnly === 'true') filters.activeOnly = true;
    const data = await catalogueService.listDeliveryRates(filters);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listDeliveryRates'); }
}

async function createZoneDeliveryRate(req, res) {
  try {
    const body = zoneRateCreateSchema.parse(req.body);
    const data = await catalogueService.createZoneDeliveryRate(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createZoneDeliveryRate'); }
}

async function updateZoneDeliveryRate(req, res) {
  try {
    const zone = decodeURIComponent(req.params.zone || '').trim();
    if (!zone) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: 'Zone is required' });
    const body = zoneRateUpdateSchema.parse(req.body);
    const data = await catalogueService.updateZoneDeliveryRate(zone, body);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateZoneDeliveryRate'); }
}

async function createDeliveryRate(req, res) {
  try {
    const body = deliveryRateCreateSchema.parse(req.body);
    const data = await catalogueService.createDeliveryRate(body);
    res.status(201).json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'createDeliveryRate'); }
}

async function updateDeliveryRate(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'rate ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const body = deliveryRateUpdateSchema.parse(req.body);
    const data = await catalogueService.updateDeliveryRate(id, body);
    res.json({ success: true, data });
  } catch (err) { handleZodError(res, err, 'updateDeliveryRate'); }
}

async function deleteDeliveryRate(req, res) {
  try {
    const { id, error } = parseId(req.params.id, 'rate ID');
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    await catalogueService.deleteDeliveryRate(id);
    res.json({ success: true, data: { message: 'Delivery rate deleted' } });
  } catch (err) { sendError(res, err, 'deleteDeliveryRate'); }
}

module.exports = {
  listCategories, getCategory, createCategory, updateCategory, deleteCategory,
  listBrands, getBrand, createBrand, updateBrand, deleteBrand,
  listProducts, getProduct, createProduct, updateProduct, getProductPriceHistory,
  listDeliveryRates, createDeliveryRate, updateDeliveryRate, createZoneDeliveryRate, updateZoneDeliveryRate, deleteDeliveryRate,
};
