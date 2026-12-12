'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { authenticate } = require('../middleware/auth.middleware');
const c = require('../controllers/chapa.controller');

const router = Router();

const chapaUserLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many payment requests. Please wait a moment.' },
});

const chapaWebhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many webhook requests.' },
});

router.post('/initialize', authenticate, chapaUserLimiter, c.initialize);
router.get('/verify/:txRef', authenticate, chapaUserLimiter, c.verify);
router.post('/webhook', chapaWebhookLimiter, c.webhook);
router.post('/callback', chapaWebhookLimiter, c.webhook);
router.get('/callback', chapaUserLimiter, c.callbackGet);

module.exports = router;
