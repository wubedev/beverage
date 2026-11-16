'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/catalogue.controller');

const router = Router();

// ── Categories ───────────────────────────────────────────────────────
router.get('/categories', authenticate, c.listCategories);
router.get('/categories/:id', authenticate, c.getCategory);
router.post('/categories', authenticate, authorize('admin', 'manager'), c.createCategory);
router.put('/categories/:id', authenticate, authorize('admin', 'manager'), c.updateCategory);
router.delete('/categories/:id', authenticate, authorize('admin', 'manager'), c.deleteCategory);

// ── Brands ───────────────────────────────────────────────────────────
router.get('/brands', authenticate, c.listBrands);
router.get('/brands/:id', authenticate, c.getBrand);
router.post('/brands', authenticate, authorize('admin', 'manager'), c.createBrand);
router.put('/brands/:id', authenticate, authorize('admin', 'manager'), c.updateBrand);
router.delete('/brands/:id', authenticate, authorize('admin', 'manager'), c.deleteBrand);

// ── Products ─────────────────────────────────────────────────────────
router.get('/products', authenticate, c.listProducts);
router.get('/products/:id', authenticate, c.getProduct);
router.post('/products', authenticate, authorize('admin', 'manager'), c.createProduct);
router.put('/products/:id', authenticate, authorize('admin'), c.updateProduct);   // price changes admin only
router.get('/products/:id/price-history', authenticate, c.getProductPriceHistory);

// ── Delivery Rates ───────────────────────────────────────────────────
router.get('/delivery-rates', authenticate, c.listDeliveryRates);
router.post('/delivery-rates', authenticate, authorize('admin'), c.createDeliveryRate);
router.put('/delivery-rates/:id', authenticate, authorize('admin'), c.updateDeliveryRate);
router.delete('/delivery-rates/:id', authenticate, authorize('admin'), c.deleteDeliveryRate);

module.exports = router;
