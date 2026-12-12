'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/catalogue.controller');

const router = Router();


// -- Categories -------------------------------------------------------
router.get('/categories', c.listCategories);
router.get('/categories/:id', c.getCategory);
router.post('/categories', authenticate, authorize('admin'), c.createCategory);
router.put('/categories/:id', authenticate, authorize('admin'), c.updateCategory);
router.delete('/categories/:id', authenticate, authorize('admin'), c.deleteCategory);

// -- Brands -----------------------------------------------------------
router.get('/brands', c.listBrands);
router.get('/brands/:id', c.getBrand);
router.post('/brands', authenticate, authorize('admin'), c.createBrand);
router.put('/brands/:id', authenticate, authorize('admin'), c.updateBrand);
router.delete('/brands/:id', authenticate, authorize('admin'), c.deleteBrand);
// ── Products ─────────────────────────────────────────────────────────
router.get('/products', authenticate, authorize('admin', 'manager', 'staff', 'retailer'), c.listProducts);
router.get('/products/:id', authenticate, authorize('admin', 'manager', 'staff', 'retailer'), c.getProduct);
router.post('/products', authenticate, authorize('admin', 'manager'), c.createProduct);
router.put('/products/:id', authenticate, authorize('admin'), c.updateProduct);   // price changes admin only
router.get('/products/:id/price-history', authenticate, authorize('admin', 'manager'), c.getProductPriceHistory);

// ── Delivery Rates ───────────────────────────────────────────────────
router.get('/delivery-rates', authenticate, authorize('admin', 'manager', 'staff', 'retailer', 'driver'), c.listDeliveryRates);
router.post('/delivery-rates/zones', authenticate, authorize('admin'), c.createZoneDeliveryRate);
router.put('/delivery-rates/zones/:zone', authenticate, authorize('admin'), c.updateZoneDeliveryRate);
router.post('/delivery-rates', authenticate, authorize('admin'), c.createDeliveryRate);
router.put('/delivery-rates/:id', authenticate, authorize('admin'), c.updateDeliveryRate);
router.delete('/delivery-rates/:id', authenticate, authorize('admin'), c.deleteDeliveryRate);

module.exports = router;
