'use strict';

const jwt = require('jsonwebtoken');
const db = require('../conf/db.config');
const AppError = require('../utils/AppError');

const query = (...args) => db.query(...args);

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
      decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        throw new AppError(401, 'UNAUTHENTICATED', 'Token expired');
      }
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid token');
    }

    // Always reload user from DB (spec: every request reloads the user's role & security version)
    const { rows } = await query(
      `SELECT user_id, username, email, full_name, role, is_active, phone,
              must_change_password, password_changed_at, token_version
       FROM users
       WHERE user_id = $1`,
      [decoded.userId]
    );

    if (rows.length === 0) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account not found');
    }

    const user = rows[0];
    if (!user.is_active) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Account has been deactivated');
    }

    // Enforce token revocation after password change or admin reset
    if (decoded.tv !== undefined && Number(decoded.tv) !== Number(user.token_version ?? 1)) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Session revoked after password update; please sign in again');
    }
    if (decoded.tv === undefined && user.password_changed_at && decoded.iat) {
      const changedAtSec = Math.floor(new Date(user.password_changed_at).getTime() / 1000);
      if (decoded.iat < changedAtSec) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Session expired after password update; please sign in again');
      }
    }

    // Attach user to request with both .id and .user_id for convenience
    req.user = {
      user_id: user.user_id,
      id: user.user_id,
      username: user.username,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      is_active: user.is_active,
      phone: user.phone,
      must_change_password: Boolean(user.must_change_password),
    };

    // Enforce forced password change before any operational/ERP API calls
    if (user.must_change_password) {
      const reqPath = `${req.baseUrl || ''}${req.path || ''}` || String(req.originalUrl || '').split('?')[0];
      if (!/^\/api\/auth\/(me|profile|change-password)\/?$/.test(reqPath)) {
        throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password before continuing');
      }
    }

    // If user is a retailer, attach retailer_id and ensure retailer account is active
    if (user.role === 'retailer') {
      const { rows: rRows } = await query(
        'SELECT retailer_id, is_active FROM retailers WHERE user_id = $1',
        [user.user_id]
      );
      if (rRows.length > 0) {
        if (!rRows[0].is_active) {
          throw new AppError(403, 'FORBIDDEN', 'Retailer account is inactive or suspended');
        }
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
