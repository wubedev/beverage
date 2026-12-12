'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const productController = require('../controllers/product.controller');

const router = Router();

// Public routes for browsing catalogue
router.get('/', productController.listProducts);
router.get('/:id', productController.getProduct);

// Admin / Manager routes
router.post('/', authenticate, authorize('admin', 'manager'), productController.addProduct);
router.put('/:id', authenticate, authorize('admin', 'manager'), productController.updateProduct);
router.delete('/:id', authenticate, authorize('admin', 'manager'), productController.deleteProduct);

module.exports = router;
