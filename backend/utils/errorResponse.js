'use strict';

const AppError = require('./AppError');
const { mapPgError } = require('../conf/pgErrors');

/**
 * Standard error response helper.
 * Controllers call: sendError(res, err, 'checkout')
 */
function sendError(res, err, context = '') {
  // Already an AppError — use its fields directly
  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      message: err.message,
    });
  }

  // PostgreSQL error — map SQLSTATE
  if (err.code && err.severity) {
    console.error(`[${context}] PostgreSQL error:`, {
      code: err.code,
      message: err.message,
      detail: err.detail,
      hint: err.hint,
      position: err.position,
      where: err.where
    });
    const mapped = mapPgError(err);
    return res.status(mapped.status).json({
      success: false,
      code: mapped.code,
      message: mapped.message,
    });
  }

  // Unknown error — 500
  console.error(`[${context}] Unexpected error:`, err.message);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected database error occurred',
  });
}

module.exports = { sendError };
