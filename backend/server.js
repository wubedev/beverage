'use strict';

require('dotenv').config();

// ── Check required env vars ──────────────────────────────────────────
const REQUIRED = ['DATABASE_URL', 'JWT_SECRET'];
const missing = REQUIRED.filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(', ')}`);
  process.exit(1);
}

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const crypto = require('crypto');

const routes = require('./routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// ── Security ─────────────────────────────────────────────────────────
app.use(helmet());
app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5174',
    credentials: true,
  })
);

// ── Body parsing ─────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));

// ── Request ID & logging ─────────────────────────────────────────────
app.use((req, _res, next) => {
  req.id = crypto.randomUUID();
  req.startTime = Date.now();
  next();
});

app.use((req, res, next) => {
  res.on('finish', () => {
    const duration = Date.now() - req.startTime;
    const log = {
      id: req.id,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      duration,
      userId: req.user?.id || null,
    };
    console.log(JSON.stringify(log));
  });
  next();
});

// ── Routes ───────────────────────────────────────────────────────────
app.use('/api', routes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok' } });
});

// ── Fallback ─────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ── Start ────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT, 10) || 5000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Wube Beverage API running on port ${PORT}`);
  });
}

module.exports = app;
