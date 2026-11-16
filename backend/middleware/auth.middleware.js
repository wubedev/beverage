'use strict';

const jwt = require('jsonwebtoken');
const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

const JWT_SECRET = process.env.JWT_SECRET;

/**
 * Authenticate — verify JWT and load fresh user from DB.
 * Every request reloads the user's role from the database.
 */
async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHENTICATED', 'No token provided');
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Token expired');
      }
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid token');
    }

    // Always reload user from DB (spec: every request reloads the user's role)
    const { rows } = await query(
      'SELECT user_id, username, email, full_name, role, is_active, phone FROM users WHERE user_id = $1',
      [decoded.userId]
    );

    if (rows.length === 0) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account not found');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account has been deactivated');
    }

    // Attach user to request with both .id and .user_id for convenience
    req.user = { ...user, id: user.user_id };

    // If user is a retailer, attach retailer_id
    if (user.role === 'retailer') {
      const { rows: rRows } = await query(
        'SELECT retailer_id FROM retailers WHERE user_id = $1',
        [user.user_id]
      );
      if (rRows.length > 0) {
        req.user.retailer_id = rRows[0].retailer_id;
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Authorize — check if user has one of the allowed roles.
 */
function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Not authenticated'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource')
      );
    }
    next();
  };
}

module.exports = { authenticate, authorize };
