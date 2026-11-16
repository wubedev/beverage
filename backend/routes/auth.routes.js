'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const authController = require('../controllers/auth.controller');
const { authenticate, authorize } = require('../middleware/auth.middleware');

const router = Router();

// Rate limit login: 5 attempts per 15 minutes
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: 'Too many login attempts, please try again after 15 minutes',
    });
  },
});

// Public
router.post('/login', loginLimiter, authController.login);
router.post('/register', authController.register);

// Authenticated
router.get('/profile', authenticate, authController.getProfile);

// Admin only
router.get('/users', authenticate, authorize('admin', 'manager'), authController.listUsers);
router.post('/users', authenticate, authorize('admin'), authController.createUser);
router.put('/users/:id', authenticate, authorize('admin'), authController.updateUser);

module.exports = router;
