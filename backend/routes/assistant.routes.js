'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/assistant.controller');

const router = Router();

const assistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user?.user_id || req.ip),
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      code: 'RATE_LIMITED',
      message: 'Too many AI assistant requests. Please wait a minute before trying again.',
    });
  },
});

router.get('/tools', authenticate, authorize('admin', 'manager', 'staff'), c.listTools);
router.post('/run', authenticate, authorize('admin', 'manager', 'staff'), assistantLimiter, c.runTool);
router.post('/chat', authenticate, authorize('admin', 'manager', 'staff'), assistantLimiter, c.chat);

module.exports = router;
