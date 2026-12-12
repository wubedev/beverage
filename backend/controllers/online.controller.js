'use strict';

const { z } = require('zod');
const onlineService = require('../services/online.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
    });
  }
  return sendError(res, err, ctx);
}

function parseId(raw) {
  const id = parseInt(raw, 10);
  if (isNaN(id) || id <= 0) return { error: 'Invalid ID' };
  return { id };
}

function customerActor(req) {
  return {
    user_id: req.user.user_id,
    retailer_id: req.user.retailer_id || null,
    role: req.user.role,
    full_name: req.user.full_name,
  };
}

// ── Catalog ──

async function getCatalog(req, res) {
  try {
    const data = await onlineService.getOnlineCatalog({
      category_id: req.query.category_id,
      brand_id: req.query.brand_id,
      search: req.query.search,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getCatalog');
  }
}

async function getCheckoutDeliveryRates(_req, res) {
  try {
    const data = await onlineService.getCheckoutDeliveryRates();
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getCheckoutDeliveryRates');
  }
}

// ── Cart ──

async function getCart(req, res) {
  try {
    const data = await onlineService.getCartItems(customerActor(req));
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getCart');
  }
}

async function addToCart(req, res) {
  try {
    const schema = z
      .object({
        product_id: z.number().int().positive(),
        quantity: z.number().int().positive().default(1),
        expected_size: z.string().nullable().optional(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.addToCart(
      customerActor(req),
      body.product_id,
      body.quantity,
      body.expected_size
    );
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'addToCart');
  }
}

async function updateCartItem(req, res) {
  try {
    const { id: productId, error } = parseId(req.params.productId);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        quantity: z.number().int().min(0).optional(),
        new_product_id: z.number().int().positive().optional(),
      })
      .strict()
      .refine((d) => d.quantity !== undefined || d.new_product_id !== undefined, {
        message: 'quantity or new_product_id is required',
      });
    const body = schema.parse(req.body);
    const data = await onlineService.updateCartItem(
      customerActor(req),
      productId,
      body.quantity,
      body.new_product_id
    );
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'updateCartItem');
  }
}

async function clearCart(req, res) {
  try {
    await onlineService.clearCart(customerActor(req));
    res.json({ success: true, data: { message: 'Cart cleared' } });
  } catch (err) {
    sendError(res, err, 'clearCart');
  }
}

// ── Orders ──

async function getMyOrders(req, res) {
  try {
    const data = await onlineService.getRetailerOrders(customerActor(req));
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getMyOrders');
  }
}

async function getMyOrderById(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.getRetailerOrderById(customerActor(req), id);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getMyOrderById');
  }
}

async function placeOrder(req, res) {
  try {
    const schema = z
      .object({
        items: z
          .array(
            z
              .object({
                product_id: z.number().int().positive(),
                quantity: z.number().int().positive(),
                expected_size: z.string().nullable().optional(),
              })
              .strict()
          )
          .min(1),
        delivery_type: z.enum(['pickup', 'owner_delivery']).default('pickup'),
        transport_option: z.enum(['own_transport', 'company_vehicle']).optional().nullable(),
        delivery_zone: z.string().trim().max(120).optional().nullable(),
        delivery_address: z.string().trim().max(500).optional().nullable(),
        delivery_subcity: z.string().trim().max(120).optional().nullable(),
        delivery_kebele: z.string().trim().max(60).optional().nullable(),
        delivery_house_no: z.string().trim().max(80).optional().nullable(),
        delivery_landmark: z.string().trim().max(200).optional().nullable(),
        delivery_lat: z.number().min(-90).max(90).optional().nullable(),
        delivery_lng: z.number().min(-180).max(180).optional().nullable(),
        defer_delivery_details: z.boolean().optional(),
        save_address: z.boolean().optional(),
        address_label: z.string().trim().max(80).optional().nullable(),
        customer_name: z.string().trim().min(1, 'Customer name is required').max(150),
        customer_phone: z.string().trim().min(9, 'Phone number is required').max(30),
        payment_method: z.literal('chapa').default('chapa'),
        notes: z.string().trim().max(500).optional().nullable(),
        shown_total: z.number().nonnegative().optional().nullable(),
        client_order_key: z.string().trim().max(100).optional().nullable(),
      })
      .strict();

    const body = schema.parse(req.body);

    const data = await onlineService.placeOnlineOrder(
      {
        retailer_id: req.user.retailer_id || null,
        customer_user_id: req.user.user_id,
        items: body.items,
        delivery_type: body.delivery_type,
        transport_option: body.transport_option || null,
        delivery_zone: body.delivery_zone || null,
        delivery_address: body.delivery_address || null,
        delivery_subcity: body.delivery_subcity || null,
        delivery_kebele: body.delivery_kebele || null,
        delivery_house_no: body.delivery_house_no || null,
        delivery_landmark: body.delivery_landmark || null,
        delivery_lat: body.delivery_lat ?? null,
        delivery_lng: body.delivery_lng ?? null,
        defer_delivery_details: Boolean(body.defer_delivery_details),
        save_address: Boolean(body.save_address),
        address_label: body.address_label || null,
        customer_name: body.customer_name,
        customer_phone: body.customer_phone,
        notes: body.notes || null,
        shown_total: body.shown_total,
        client_order_key: body.client_order_key || req.get('idempotency-key') || null,
      },
      req.user
    );

    res.status(201).json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'placeOrder');
  }
}

async function cancelOrder(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.cancelUnpaidOrder(customerActor(req), id, req.user.user_id);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'cancelOrder');
  }
}

// ── Deliveries & Pickup Management ──

async function getDeliveries(req, res) {
  try {
    const filters = {
      fulfillment_type: req.query.fulfillment_type || 'all',
      delivery_status: req.query.delivery_status || req.query.status,
      payment_status: req.query.payment_status,
      delivery_zone: req.query.delivery_zone,
      driver_id: req.query.driver_id ? parseInt(req.query.driver_id, 10) : undefined,
      search: req.query.search,
      date_from: req.query.date_from,
      date_to: req.query.date_to,
      page: req.query.page,
      page_size: req.query.page_size,
    };
    const data = await onlineService.getDeliveries(filters, req.user);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getDeliveries');
  }
}

async function getDeliveryOrderDetail(req, res) {
  try {
    const { id, error } = parseId(req.params.saleId);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.getDeliveryOrderDetail(id, req.user);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getDeliveryOrderDetail');
  }
}

async function assignDriver(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        driver_id: z.number().int().positive().optional(),
        company_driver_id: z.number().int().positive().optional(),
        by_sale: z.boolean().optional(),
      })
      .strict()
      .refine((d) => d.driver_id !== undefined || d.company_driver_id !== undefined, {
        message: 'company_driver_id or driver_id is required',
      });
    const body = schema.parse(req.body);
    const data = await onlineService.assignDriver(
      id,
      { driverId: body.driver_id, companyDriverId: body.company_driver_id },
      req.user,
      { bySale: !!body.by_sale }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'assignDriver');
  }
}

async function transitionStatus(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        status: z.enum([
          'pending',
          'confirmed',
          'processing',
          'ready_for_dispatch',
          'assigned',
          'dispatched',
          'out_for_delivery',
          'in_transit',
          'delivered',
          'failed_delivery',
          'cancelled',
          'rejected',
        ]),
        note: z.string().trim().max(500).optional().nullable(),
        customer_message: z.string().trim().max(500).optional().nullable(),
        by_sale: z.boolean().optional(),
      })
      .strict();
    const body = schema.parse(req.body);
    if (body.customer_message && !['admin', 'manager'].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN',
        message: 'Only admin or manager users can send custom customer status messages',
      });
    }
    const data = await onlineService.transitionDeliveryStatus(id, body.status, req.user, body.note || null, {
      bySale: !!body.by_sale,
      customerMessage: body.customer_message || null,
    });
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'transitionStatus');
  }
}

async function markDelivered(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.markDelivered(id, req.user);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'markDelivered');
  }
}

// ── Reviews ──

async function createReview(req, res) {
  try {
    const schema = z
      .object({
        sale_id: z.number().int().positive(),
        product_id: z.number().int().positive(),
        rating: z.number().int().min(1).max(5),
        comment: z.string().optional(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.createReview({
      ...body,
      retailer_id: req.user.retailer_id || null,
      user_id: req.user.user_id,
      customer: customerActor(req),
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'createReview');
  }
}

async function getProductReviews(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.getProductReviews(id);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getProductReviews');
  }
}

async function requestCorrection(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z.object({ message: z.string().trim().min(3, 'Correction message must be at least 3 characters').max(500) }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.requestOrderCorrection(id, body.message, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'requestCorrection');
  }
}

async function correctOrder(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        customer_name: z.string().trim().min(1).max(150).optional(),
        customer_phone: z.string().trim().min(9).max(30).optional(),
        delivery_zone: z.string().trim().max(120).optional().nullable(),
        delivery_address: z.string().trim().max(500).optional().nullable(),
        delivery_subcity: z.string().trim().max(120).optional().nullable(),
        delivery_kebele: z.string().trim().max(60).optional().nullable(),
        delivery_house_no: z.string().trim().max(80).optional().nullable(),
        delivery_landmark: z.string().trim().max(200).optional().nullable(),
        delivery_lat: z.number().min(-90).max(90).optional().nullable(),
        delivery_lng: z.number().min(-180).max(180).optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
        customer_correction_note: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.submitCustomerOrderCorrection(customerActor(req), id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'correctOrder');
  }
}

async function approveCorrection(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z.object({ note: z.string().trim().max(500).optional().nullable() }).strict();
    const body = schema.parse(req.body || {});
    const data = await onlineService.approveOrderCorrection(id, body.note || null, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'approveCorrection');
  }
}

async function finalCancelOrder(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z.object({ reason: z.string().trim().min(5, 'Cancellation reason must be at least 5 characters').max(500) }).strict();
    const body = schema.parse(req.body);
    const data = await onlineService.finalCancelOrder(id, body.reason, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'finalCancelOrder');
  }
}

async function updateRefundStatus(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        refund_status: z.enum(['not_started', 'pending', 'processing', 'refunded', 'failed']),
        refund_reference: z.string().trim().max(150).optional().nullable(),
        refund_note: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.updateOrderRefundStatus(id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'updateRefundStatus');
  }
}

async function confirmDelivery(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const data = await onlineService.confirmOrderDelivery(customerActor(req), id, req.user);
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'confirmDelivery');
  }
}

async function listCompanyDrivers(req, res) {
  try {
    const data = await onlineService.listCompanyDrivers();
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'listCompanyDrivers');
  }
}

async function provisionCompanyDriver(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        email: z.string().trim().email('Valid email is required'),
        password: z.string().min(8, 'Password must be at least 8 characters').max(128),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.provisionCompanyDriverAccount(id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'provisionCompanyDriver');
  }
}

async function createOrderRequest(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        request_type: z.enum(['address_correction', 'order_correction', 'cancellation']),
        reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(500),
        customer_name: z.string().trim().min(1).max(150).optional(),
        customer_phone: z.string().trim().min(9).max(30).optional(),
        delivery_zone: z.string().trim().max(120).optional().nullable(),
        delivery_address: z.string().trim().max(500).optional().nullable(),
        delivery_subcity: z.string().trim().max(120).optional().nullable(),
        delivery_kebele: z.string().trim().max(60).optional().nullable(),
        delivery_house_no: z.string().trim().max(80).optional().nullable(),
        delivery_landmark: z.string().trim().max(200).optional().nullable(),
        delivery_lat: z.number().min(-90).max(90).optional().nullable(),
        delivery_lng: z.number().min(-180).max(180).optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.createCustomerOrderRequest(customerActor(req), id, body, req.user);
    res.status(201).json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'createOrderRequest');
  }
}

async function listOrderRequests(req, res) {
  try {
    const data = await onlineService.listOrderRequests({
      status: req.query.status || 'all',
      request_type: req.query.request_type || 'all',
      search: req.query.search || '',
      page: req.query.page,
      page_size: req.query.page_size,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'listOrderRequests');
  }
}

async function approveOrderRequest(req, res) {
  try {
    const { id, error } = parseId(req.params.requestId);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        explanation: z.string().trim().min(3, 'Explanation must be at least 3 characters').max(500),
        customer_message: z.string().trim().max(500).optional().nullable(),
        internal_note: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.approveOrderRequest(id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'approveOrderRequest');
  }
}

async function rejectOrderRequest(req, res) {
  try {
    const { id, error } = parseId(req.params.requestId);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        explanation: z.string().trim().min(3, 'Explanation must be at least 3 characters').max(500),
        customer_message: z.string().trim().max(500).optional().nullable(),
        internal_note: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.rejectOrderRequest(id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'rejectOrderRequest');
  }
}

async function getSavedAddresses(req, res) {
  try {
    const data = await onlineService.getSavedCustomerAddresses(customerActor(req));
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'getSavedAddresses');
  }
}

async function updateDeliveryDetails(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        delivery_zone: z.string().trim().min(1, 'Qebele is required').max(120),
        delivery_address: z.string().trim().max(500).optional().nullable(),
        delivery_subcity: z.string().trim().max(120).optional().nullable(),
        delivery_kebele: z.string().trim().max(60).optional().nullable(),
        delivery_house_no: z.string().trim().max(80).optional().nullable(),
        delivery_landmark: z.string().trim().max(200).optional().nullable(),
        delivery_lat: z.number().min(-90).max(90).optional().nullable(),
        delivery_lng: z.number().min(-180).max(180).optional().nullable(),
        save_address: z.boolean().optional(),
        address_label: z.string().trim().max(80).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.updateOrderDeliveryDetails(customerActor(req), id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'updateDeliveryDetails');
  }
}

async function rejectOrder(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        reason: z.string().trim().min(5, 'Rejection reason must be at least 5 characters').max(500),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.rejectOnlineOrder(id, body.reason, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'rejectOrder');
  }
}

async function createReturnRequest(req, res) {
  try {
    const { id, error } = parseId(req.params.id);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        reason: z.string().trim().min(5, 'Return reason must be at least 5 characters').max(500),
        items: z
          .array(
            z
              .object({
                sale_item_id: z.number().int().positive().optional(),
                product_id: z.number().int().positive(),
                quantity: z.number().int().positive(),
              })
              .strict()
          )
          .min(1, 'Select at least one item to return'),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.createReturnRequest(customerActor(req), id, body, req.user);
    res.status(201).json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'createReturnRequest');
  }
}

async function listOrderReturns(req, res) {
  try {
    const data = await onlineService.listOrderReturns({
      status: req.query.status || 'all',
      search: req.query.search || '',
      page: req.query.page,
      page_size: req.query.page_size,
    });
    res.json({ success: true, data });
  } catch (err) {
    sendError(res, err, 'listOrderReturns');
  }
}

async function inspectReturnRequest(req, res) {
  try {
    const { id, error } = parseId(req.params.returnId);
    if (error) return res.status(400).json({ success: false, code: 'BAD_INPUT', message: error });
    const schema = z
      .object({
        decision: z.enum(['approve', 'reject']),
        items: z
          .array(
            z
              .object({
                return_item_id: z.number().int().positive(),
                received_quantity: z.number().int().min(0).optional(),
                sellable_quantity: z.number().int().min(0).default(0),
                damaged_quantity: z.number().int().min(0).default(0),
                expired_quantity: z.number().int().min(0).default(0),
                unsuitable_quantity: z.number().int().min(0).default(0),
                inspection_note: z.string().trim().max(300).optional().nullable(),
              })
              .strict()
          )
          .optional()
          .default([]),
        refund_decision: z.enum(['pending', 'approved', 'partial', 'none', 'rejected']).optional().default('none'),
        refund_amount: z.number().min(0).optional().default(0),
        refund_reference: z.string().trim().max(150).optional().nullable(),
        refund_note: z.string().trim().max(500).optional().nullable(),
        admin_note: z.string().trim().max(500).optional().nullable(),
        rejection_reason: z.string().trim().max(500).optional().nullable(),
      })
      .strict();
    const body = schema.parse(req.body);
    const data = await onlineService.inspectReturnRequest(id, body, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'inspectReturnRequest');
  }
}

module.exports = {
  getCatalog,
  getCheckoutDeliveryRates,
  getSavedAddresses,
  getCart,
  addToCart,
  updateCartItem,
  clearCart,
  getMyOrders,
  getMyOrderById,
  placeOrder,
  updateDeliveryDetails,
  cancelOrder,
  confirmDelivery,
  createOrderRequest,
  listOrderRequests,
  approveOrderRequest,
  rejectOrderRequest,
  createReturnRequest,
  listOrderReturns,
  inspectReturnRequest,
  listCompanyDrivers,
  provisionCompanyDriver,
  requestCorrection,
  correctOrder,
  approveCorrection,
  finalCancelOrder,
  rejectOrder,
  updateRefundStatus,
  getDeliveries,
  getDeliveryOrderDetail,
  assignDriver,
  transitionStatus,
  markDelivered,
  createReview,
  getProductReviews,
};
