'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '.env') });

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
app.set('trust proxy', 1);

// ── Security ─────────────────────────────────────────────────────────
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
  })
);
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. curl, mobile apps, server-to-server webhooks)
      if (!origin) return callback(null, true);
      // In non-production allow any localhost or 127.0.0.1 port for local dev/testing
      if (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) {
        return callback(null, true);
      }
      // Restrict browser origins in production to FRONTEND_ORIGIN list
      const configured = (process.env.FRONTEND_ORIGIN || 'http://localhost:5174')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      if (configured.includes(origin)) return callback(null, true);
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
  })
);

// ── Body parsing ─────────────────────────────────────────────────────
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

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
const { startReservationCleanupJob, stopReservationCleanupJob } = require('./jobs/reservationCleanup');
const { pool, query } = require('./conf/db.config');

if (require.main === module) {
  query('SELECT current_database() AS db')
    .then(({ rows }) => {
      const db = rows[0]?.db;
      console.log(`[DB] Connected to database: ${db} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
    })
    .catch((err) => {
      console.error('[DB] Startup check failed:', err.message);
      process.exit(1);
    });
  startReservationCleanupJob();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wube Beverage API running on 0.0.0.0:${PORT}`);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Server] ${signal} received; shutting down gracefully...`);
    stopReservationCleanupJob();
    const forceTimer = setTimeout(() => {
      console.error('[Server] Forced exit after graceful shutdown timeout');
      process.exit(1);
    }, 10000);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();

    server.close((closeErr) => {
      if (closeErr) {
        console.error('[Server] HTTP close error:', closeErr.message);
      }
      pool.end()
        .then(() => {
          clearTimeout(forceTimer);
          process.exit(closeErr ? 1 : 0);
        })
        .catch((poolErr) => {
          console.error('[Server] Pool close error:', poolErr.message);
          clearTimeout(forceTimer);
          process.exit(1);
        });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
