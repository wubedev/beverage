'use strict';

const { Router } = require('express');
const router = Router();

const authRoutes = require('./auth.routes');
const catalogueRoutes = require('./catalogue.routes');
const productRoutes = require('./product.routes');
const supplierRoutes = require('./supplier.routes');
const purchaseRoutes = require('./purchase.routes');
const stockRoutes = require('./stock.routes');
const retailerRoutes = require('./retailer.routes');
const saleRoutes = require('./sale.routes');
const paymentRoutes = require('./payment.routes');
const expenseRoutes = require('./expense.routes');
const withdrawalRoutes = require('./withdrawal.routes');
const reportRoutes = require('./report.routes');
const onlineRoutes = require('./online.routes');
const chapaRoutes = require('./chapa.routes');
const assistantRoutes = require('./assistant.routes');
const authController = require('../controllers/auth.controller');

// Top-level login for convenience (uses same login rate limiter as /auth/login)
router.post('/login', authRoutes.loginLimiter, authController.login);

// Auth routes under /auth
router.use('/auth', authRoutes);

// Phase 3
router.use('/catalogue', catalogueRoutes);
router.use('/products', productRoutes);
router.use('/suppliers', supplierRoutes);

// Phase 4
router.use('/purchases', purchaseRoutes);
router.use('/stock', stockRoutes);

// Phase 5
router.use('/retailers', retailerRoutes);
router.use('/sales', saleRoutes);
router.use('/payments', paymentRoutes);

// Phase 6
router.use('/expenses', expenseRoutes);
router.use('/withdrawals', withdrawalRoutes);

// Phase 7
router.use('/reports', reportRoutes);

// Phase 8
router.use('/online', onlineRoutes);

// Phase 9
router.use('/chapa', chapaRoutes);

// Phase 10
router.use('/assistant', assistantRoutes);

router.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      name: 'Wube Beverage API',
      version: '1.0.0',
    },
  });
});

module.exports = router;
