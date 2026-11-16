'use strict';

/**
 * AppError — thrown by services for known business problems.
 */
class AppError extends Error {
  /**
   * @param {number} status  HTTP status code (400, 401, 403, 404, 409, 422)
   * @param {string} code    Machine-readable code (e.g. BAD_INPUT, DUPLICATE)
   * @param {string} message Human-readable message
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

module.exports = AppError;
