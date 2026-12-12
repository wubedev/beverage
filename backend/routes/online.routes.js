'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/online.controller');

const router = Router();

const onlineMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
});

// Online catalog & active delivery rates for checkout
router.get('/catalog', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getCatalog);
router.get('/delivery-rates', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getCheckoutDeliveryRates);
router.get('/addresses', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getSavedAddresses);

// Cart (all authenticated active roles)
router.get('/cart', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getCart);
router.post('/cart', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.addToCart);
router.put('/cart/:productId', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.updateCartItem);
router.delete('/cart', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.clearCart);

// Customer Orders (all authenticated active roles, strictly scoped to own orders)
router.get('/orders', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getMyOrders);
router.get('/orders/:id', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.getMyOrderById);
router.post('/orders', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.placeOrder);
router.put('/orders/:id/delivery-details', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.updateDeliveryDetails);
router.post('/orders/:id/cancel', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.cancelOrder);
router.post('/orders/:id/confirm-delivery', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.confirmDelivery);
router.post('/orders/:id/requests', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.createOrderRequest);
router.post('/orders/:id/returns', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.createReturnRequest);
router.put('/orders/:id/correct', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), onlineMutationLimiter, c.correctOrder);
router.post('/orders/:id/request-correction', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.requestCorrection);
router.post('/orders/:id/approve-correction', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.approveCorrection);
router.post('/orders/:id/final-cancel', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.finalCancelOrder);
router.post('/orders/:id/reject', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.rejectOrder);
router.patch('/orders/:id/refund-status', authenticate, authorize('admin'), onlineMutationLimiter, c.updateRefundStatus);

// Customer Order Correction & Cancellation Requests (Admin / Manager review)
router.get('/requests', authenticate, authorize('admin', 'manager'), c.listOrderRequests);
router.post('/requests/:requestId/approve', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.approveOrderRequest);
router.post('/requests/:requestId/reject', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.rejectOrderRequest);

// Customer Returns & Stock Inspection (Admin / Manager review)
router.get('/returns', authenticate, authorize('admin', 'manager'), c.listOrderReturns);
router.post('/returns/:returnId/inspect', authenticate, authorize('admin', 'manager'), onlineMutationLimiter, c.inspectReturnRequest);

// Official Company Drivers (Seid & Biniyam only)
router.get('/drivers', authenticate, authorize('admin', 'manager'), c.listCompanyDrivers);
router.post('/drivers/:id/provision', authenticate, authorize('admin'), onlineMutationLimiter, c.provisionCompanyDriver);

// Deliveries & Warehouse Pickup (admin, manager, staff, driver — drivers strictly scoped in service)
router.get('/deliveries', authenticate, authorize('admin', 'manager', 'staff', 'driver'), c.getDeliveries);
router.get('/deliveries/order/:saleId', authenticate, authorize('admin', 'manager', 'staff', 'driver'), c.getDeliveryOrderDetail);
router.post('/deliveries/:id/assign', authenticate, authorize('admin'), c.assignDriver);
router.patch('/deliveries/:id/assign', authenticate, authorize('admin'), c.assignDriver);
router.patch('/deliveries/:id/status', authenticate, authorize('admin', 'manager', 'staff', 'driver'), c.transitionStatus);
router.post('/deliveries/:id/delivered', authenticate, authorize('admin', 'manager', 'staff', 'driver'), c.markDelivered);

// Reviews (all authenticated buyers on their own delivered orders)
router.post('/reviews', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.createReview);
router.get('/reviews/:id', authenticate, c.getProductReviews);

module.exports = router;
