'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/online.controller');

const router = Router();

// Public catalog (authenticated retailers)
router.get('/catalog', authenticate, c.getCatalog);

// Cart (retailer only)
router.get('/cart', authenticate, authorize('retailer'), c.getCart);
router.post('/cart', authenticate, authorize('retailer'), c.addToCart);
router.put('/cart/:productId', authenticate, authorize('retailer'), c.updateCartItem);
router.delete('/cart', authenticate, authorize('retailer'), c.clearCart);

// Orders (retailer)
router.get('/orders', authenticate, authorize('retailer'), c.getMyOrders);
router.post('/orders', authenticate, authorize('retailer'), c.placeOrder);

// Deliveries (admin, manager, driver)
router.get('/deliveries', authenticate, authorize('admin', 'manager', 'driver'), c.getDeliveries);
router.post('/deliveries/:id/assign', authenticate, authorize('admin', 'manager'), c.assignDriver);
router.post('/deliveries/:id/delivered', authenticate, authorize('admin', 'manager', 'driver'), c.markDelivered);

// Reviews (retailer)
router.post('/reviews', authenticate, authorize('retailer'), c.createReview);
router.get('/reviews/:id', authenticate, c.getProductReviews);

module.exports = router;
