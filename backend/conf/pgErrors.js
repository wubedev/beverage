'use strict';

/**
 * Map PostgreSQL SQLSTATE codes to HTTP status + app error codes.
 * Spec section 4 — Error handling.
 */

const SQLSTATE_MAP = {
  '23505': { status: 409, code: 'DUPLICATE' },
  '23503': { status: 409, code: 'RELATED_RECORD' },
  '23502': { status: 400, code: 'MISSING_VALUE' },
  '23514': { status: 400, code: 'INVALID_VALUE' },
  '22003': { status: 400, code: 'INVALID_VALUE' },
  '22P02': { status: 400, code: 'BAD_INPUT' },
  'P0001': { status: 422, code: 'BUSINESS_RULE' },
  '40001': { status: 409, code: 'SERIALIZATION_FAILURE' },
  '40P01': { status: 409, code: 'DEADLOCK' },
};

/**
 * Map a pg error to { status, code, message }.
 */
function mapPgError(err) {
  const mapped = SQLSTATE_MAP[err.code];
  if (mapped) {
    // For P0001 (RAISE EXCEPTION), use the message from the function
    const message =
      err.code === 'P0001'
        ? err.message
        : mapped.code === 'DUPLICATE'
          ? `A record with that value already exists`
          : mapped.code === 'RELATED_RECORD'
            ? `Cannot complete: a related record exists or is missing`
            : mapped.code === 'MISSING_VALUE'
              ? `A required field is missing`
              : mapped.code === 'INVALID_VALUE'
                ? `A field value is out of range or invalid`
                : mapped.code === 'BAD_INPUT'
                  ? `Invalid input format`
                  : err.message;

    return { status: mapped.status, code: mapped.code, message };
  }

  // Unknown SQLSTATE — internal error
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected database error occurred',
  };
}

module.exports = { mapPgError };
