'use strict';

/**
 * Central error handler middleware.
 * All errors flow here; responses follow the spec pattern.
 */
const { sendError } = require('../utils/errorResponse');

function errorHandler(err, req, res, _next) {
  sendError(res, err, `${req.method} ${req.originalUrl}`);
}

module.exports = errorHandler;
