'use strict';

/**
 * 404 handler for unknown routes.
 * Returns JSON, not HTML.
 */
function notFound(req, res, _next) {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

module.exports = notFound;
