'use strict';

const { Router } = require('express');
const { authenticate } = require('../middleware/auth.middleware');
const c = require('../controllers/chapa.controller');

const router = Router();

router.post('/initialize', authenticate, c.initialize);
router.get('/verify/:txRef', authenticate, c.verify);
router.post('/callback', c.callback); // webhook — no auth

module.exports = router;
