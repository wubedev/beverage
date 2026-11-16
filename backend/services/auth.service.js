'use strict';

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');

const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_EXPIRY = '8h';

/**
 * Login: validate email + password, return JWT.
 */
async function login(email, password) {
  const { rows } = await query(
    'SELECT user_id, username, email, password, full_name, role, is_active, phone FROM users WHERE email = $1',
    [email]
  );

  if (rows.length === 0) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid email or password');
  }

  const user = rows[0];

  if (!user.is_active) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account has been deactivated');
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid email or password');
  }

  const token = jwt.sign(
    { userId: user.user_id, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );

  // Audit
  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'LOGIN', 'users', $1, $2)`,
    [user.user_id, JSON.stringify({ email: user.email })]
  );

  return {
    token,
    user: {
      id: user.user_id,
      username: user.username,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      phone: user.phone,
    },
  };
}

/**
 * Register: create a new retailer user.
 */
async function register({ username, email, password, full_name, phone, role = 'retailer' }) {
  if (password.length < 8) {
    throw new AppError(400, 'INVALID_VALUE', 'Password must be at least 8 characters');
  }

  const hash = await bcrypt.hash(password, 12);

  const { rows } = await query(
    `INSERT INTO users (username, email, password, full_name, role, phone)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING user_id, username, email, full_name, role, phone, is_active, created_at`,
    [username, email, hash, full_name, role, phone || null]
  );

  // Audit
  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'REGISTER', 'users', $1, $2)`,
    [rows[0].user_id, JSON.stringify({ email, role })]
  );

  return rows[0];
}

/**
 * Get current user profile.
 */
async function getProfile(userId) {
  const { rows } = await query(
    'SELECT user_id, username, email, full_name, role, phone, is_active, created_at FROM users WHERE user_id = $1',
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  return rows[0];
}

/**
 * List all users (admin/manager).
 */
async function listUsers() {
  const { rows } = await query(
    'SELECT user_id, username, email, full_name, role, phone, is_active, created_at FROM users ORDER BY user_id'
  );
  return rows;
}

/**
 * Update a user (admin only). Cannot change own role.
 */
async function updateUser(targetId, updates, currentUserId) {
  if (updates.role && targetId === currentUserId) {
    throw new AppError(403, 'FORBIDDEN', 'Admin cannot change their own role');
  }

  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.full_name !== undefined) {
    fields.push(`full_name = $${idx++}`);
    values.push(updates.full_name);
  }
  if (updates.username !== undefined) {
    fields.push(`username = $${idx++}`);
    values.push(updates.username);
  }
  if (updates.email !== undefined) {
    fields.push(`email = $${idx++}`);
    values.push(updates.email);
  }
  if (updates.phone !== undefined) {
    fields.push(`phone = $${idx++}`);
    values.push(updates.phone);
  }
  if (updates.role !== undefined) {
    fields.push(`role = $${idx++}`);
    values.push(updates.role);
  }
  if (updates.is_active !== undefined) {
    fields.push(`is_active = $${idx++}`);
    values.push(updates.is_active);
  }
  if (updates.password) {
    if (updates.password.length < 8) {
      throw new AppError(400, 'INVALID_VALUE', 'Password must be at least 8 characters');
    }
    const hash = await bcrypt.hash(updates.password, 12);
    fields.push(`password = $${idx++}`);
    values.push(hash);
  }

  if (fields.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'No fields to update');
  }

  values.push(targetId);
  const { rows } = await query(
    `UPDATE users SET ${fields.join(', ')} WHERE user_id = $${idx}
     RETURNING user_id, username, email, full_name, role, phone, is_active, created_at`,
    values
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  // Audit
  const safeUpdates = { ...updates };
  delete safeUpdates.password;
  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'UPDATE_USER', 'users', $2, $3)`,
    [currentUserId, targetId, JSON.stringify(safeUpdates)]
  );

  return rows[0];
}

module.exports = { login, register, getProfile, listUsers, updateUser };
