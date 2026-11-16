'use strict';

const { Router } = require('express');
const router = Router();

const authRoutes = require('./auth.routes');
const authController = require('../controllers/auth.controller');

// Top-level login for convenience
router.post('/login', authController.login);

// Auth routes under /auth
router.use('/auth', authRoutes);

router.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      name: 'Wube Beverage API',
      version: '0.0.1',
    },
  });
});

module.exports = router;
