'use strict';

const { z } = require('zod');
const productService = require('../services/product.service');
const { sendError } = require('../utils/errorResponse');
const { validateSafeExternalUrl } = require('../utils/uploadSecurity');

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) return { error: 'Invalid ID' };
  return { id };
}

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: (err.issues || err.errors || []).map(e => `${e.path.join('.')}: ${e.message}`).join('; ')
    });
  }
  sendError(res, err, ctx);
}

const safeImageUrlSchema = z.preprocess(
  (val) => (typeof val === 'string' && val.trim() === '' ? null : val),
  z.string()
    .trim()
    .max(1000, 'Image URL must be 1000 characters or fewer')
    .refine(
      (u) => validateSafeExternalUrl(u, { allowRelativeAssets: true }).valid,
      'Image URL must use https://, http://, or safe /assets/ path'
    )
    .nullable()
    .optional()
);

const productSchema = z.object({
  category_id: z.coerce.number().int().positive('Category is required'),
  brand_id: z.coerce.number().int().positive('Brand is required'),
  name: z.string().trim().min(1, 'Product name is required').max(200),
  size: z.string().trim().max(60).nullable().optional(),
  container: z.string().trim().max(40).nullable().optional(),
  price: z.coerce.number().min(0, 'Price must be non-negative').default(0),
  image_url: safeImageUrlSchema,
  description: z.string().trim().max(500, 'Description must be under 500 characters').nullable().optional(),
  active: z.boolean().default(true),
}).strict();

const updateProductSchema = z.object({
  category_id: z.coerce.number().int().positive().optional(),
  brand_id: z.coerce.number().int().positive().optional(),
  name: z.string().trim().min(1, 'Product name cannot be empty').max(200).optional(),
  size: z.string().trim().max(60).nullable().optional(),
  container: z.string().trim().max(40).nullable().optional(),
  price: z.coerce.number().min(0, 'Price must be non-negative').optional(),
  image_url: safeImageUrlSchema,
  description: z.string().trim().max(500, 'Description must be under 500 characters').nullable().optional(),
  active: z.boolean().optional(),
  is_active: z.boolean().optional(),
}).strict();

async function listProducts(req, res) {
  try {
    const { category_id, category, search, activeOnly } = req.query;
    const products = await productService.getAllProducts({
      category_id: category_id ? parseInt(category_id, 10) : undefined,
      category: category && category !== 'All' ? String(category).trim() : undefined,
      search,
      activeOnly: activeOnly === 'true' || activeOnly === true,
    });
    res.json({ success: true, data: products });
  } catch (err) {
    sendError(res, err, 'listProducts');
  }
}

async function getProduct(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });

    const product = await productService.getProductById(id);
    res.json({ success: true, data: product });
  } catch (err) {
    sendError(res, err, 'getProduct');
  }
}

async function addProduct(req, res) {
  try {
    const body = productSchema.parse(req.body);
    const hasExplicitPrice = Boolean(
      req.body &&
      Object.prototype.hasOwnProperty.call(req.body, 'price') &&
      req.body.price !== undefined &&
      req.body.price !== null &&
      req.body.price !== ''
    );
    if (hasExplicitPrice && req.user?.role !== 'admin') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only admin users can set product selling prices',
      });
    }
    const userId = req.user ? req.user.user_id : null;
    const product = await productService.createProduct(body, userId);
    res.status(201).json({ success: true, data: product });
  } catch (err) {
    handleZod(res, err, 'addProduct');
  }
}

async function updateProduct(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });

    const body = updateProductSchema.parse(req.body);
    if (body.price !== undefined && req.user?.role !== 'admin') {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only admin users can edit product selling prices',
      });
    }
    const product = await productService.updateProduct(id, body, req.user?.user_id);
    res.json({ success: true, data: product });
  } catch (err) {
    handleZod(res, err, 'updateProduct');
  }
}

async function deleteProduct(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });

    const product = await productService.deleteProduct(id);
    res.json({ success: true, data: product, message: 'Product deactivated successfully' });
  } catch (err) {
    sendError(res, err, 'deleteProduct');
  }
}

module.exports = {
  listProducts,
  getProduct,
  addProduct,
  updateProduct,
  deleteProduct,
};
