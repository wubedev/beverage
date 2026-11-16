'use strict';

const { z } = require('zod');
const onlineService = require('../services/online.service');
const saleService = require('../services/sale.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (isNaN(id)) return { error: 'Invalid ID' };
  return { id };
}

// ── Catalog ──

async function getCatalog(_req, res) {
  try {
    const data = await onlineService.getOnlineCatalog();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getCatalog'); }
}

// ── Cart ──

async function getCart(req, res) {
  try {
    const retailerId = req.user.retailer_id;
    if (!retailerId) return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Not a retailer' });
    const data = await onlineService.getCartItems(retailerId);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getCart'); }
}

async function addToCart(req, res) {
  try {
    const schema = z.object({ product_id: z.number().int().positive(), quantity: z.number().int().positive().default(1) }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.addToCart(req.user.retailer_id, body.product_id, body.quantity);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'addToCart'); }
}

async function updateCartItem(req, res) {
  try {
    const productId = parseInt(req.params.productId, 10);
    const schema = z.object({ quantity: z.number().int().min(0) }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.updateCartItem(req.user.retailer_id, productId, body.quantity);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'updateCartItem'); }
}

async function clearCart(req, res) {
  try {
    await onlineService.clearCart(req.user.retailer_id);
    res.json({ success: true, data: { message: 'Cart cleared' } });
  } catch (err) { sendError(res, err, 'clearCart'); }
}

// ── Orders ──

async function getMyOrders(req, res) {
  try {
    const data = await onlineService.getRetailerOrders(req.user.retailer_id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getMyOrders'); }
}

async function placeOrder(req, res) {
  try {
    const schema = z.object({
      items: z.array(z.object({ product_id: z.number().int().positive(), quantity: z.number().int().positive() })).min(1),
      delivery_type: z.enum(['pickup', 'owner_delivery']).default('pickup'),
      delivery_zone: z.string().optional(),
      payment_method: z.enum(['cash', 'bank', 'mobile', 'chapa']).default('chapa'),
      shown_total: z.number().optional(),
    }).strict();
    const body = schema.parse(req.body);

    const data = await saleService.checkout({
      retailer_id: req.user.retailer_id,
      items: body.items,
      delivery_type: body.delivery_type,
      delivery_zone: body.delivery_zone,
      payment_amount: 0, // payment handled separately via chapa
      payment_method: body.payment_method,
      shown_total: body.shown_total,
    }, req.user.user_id);

    // Create delivery record for owner_delivery
    if (body.delivery_type === 'owner_delivery') {
      await onlineService.createDelivery(data.sale_id);
    }

    // Clear cart after order
    await onlineService.clearCart(req.user.retailer_id);

    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'placeOrder'); }
}

// ── Deliveries ──

async function getDeliveries(req, res) {
  try {
    const filters = {};
    if (req.query.status) filters.status = req.query.status;
    if (req.query.driver_id) filters.driver_id = parseInt(req.query.driver_id, 10);
    const data = await onlineService.getDeliveries(filters);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getDeliveries'); }
}

async function assignDriver(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z.object({ driver_id: z.number().int().positive() }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.assignDriver(id, body.driver_id);
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'assignDriver'); }
}

async function markDelivered(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.markDelivered(id, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'markDelivered'); }
}

// ── Reviews ──

async function createReview(req, res) {
  try {
    const schema = z.object({
      sale_id: z.number().int().positive(),
      product_id: z.number().int().positive(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().optional(),
    }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.createReview({
      ...body,
      retailer_id: req.user.retailer_id,
    });
    res.status(201).json({ success: true, data });
  } catch (err) { handleZod(res, err, 'createReview'); }
}

async function getProductReviews(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.getProductReviews(id);
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'getProductReviews'); }
}

module.exports = {
  getCatalog, getCart, addToCart, updateCartItem, clearCart,
  getMyOrders, placeOrder,
  getDeliveries, assignDriver, markDelivered,
  createReview, getProductReviews,
};
