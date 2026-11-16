'use strict';

const { Router } = require('express');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const c = require('../controllers/assistant.controller');

const router = Router();

router.get('/tools', authenticate, authorize('admin', 'manager'), c.listTools);
router.post('/run', authenticate, authorize('admin', 'manager'), c.runTool);
router.post('/chat', authenticate, authorize('admin', 'manager'), c.chat);

module.exports = router;
