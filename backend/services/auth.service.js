'use strict';

const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { normalizeEthiopianPhone, ethiopianPhoneVariants } = require('../utils/phone');
const emailService = require('./email.service');

const query = (...args) => db.query(...args);
const getClient = (...args) => db.getClient(...args);

const FORGOT_PASSWORD_DISABLED_MESSAGE =
  'Self-service email password reset is disabled. Please contact your administrator to reset your password.';
const INVALID_RESET_CODE_MESSAGE =
  'This reset code is invalid or has expired. Please contact your administrator for a new code.';
const EMAIL_VERIFICATION_NEUTRAL_MESSAGE =
  'If an eligible unverified account exists with this email address, a verification link will be sent.';
const INVALID_RESET_TOKEN_MESSAGE =
  'Email password-reset links are disabled. Please enter your email and the 6-digit reset code from your administrator.';
const INVALID_EMAIL_VERIFICATION_MESSAGE =
  'This verification link is invalid or has expired. Please request a new one.';
const SELF_SERVICE_RECOVERY_ROLES = new Set(['retailer', 'customer']);

const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_EXPIRY = '8h';
const ETHIOPIAN_MOBILE_REGEX = /^0[79]\d{8}$/;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MINUTES = 15;
const PUBLIC_RESET_NEUTRAL_MESSAGE =
  'If an account exists with this email address, you will receive instructions to reset your password.';

function isPublicEmailRecoveryEnabled() {
  return String(process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY || '').trim().toLowerCase() === 'true';
}

function isProtectedOwner(user) {
  if (!user) return false;
  return Number(user.user_id) === 1 || String(user.email || '').trim().toLowerCase() === 'admin@wube.com';
}

function isProtectedSystemAccount(user) {
  if (!user) return false;
  return isProtectedOwner(user) || String(user.email || '').trim().toLowerCase() === 'wubedev21@gmail.com';
}

function normalizeAndValidateOptionalPhone(rawPhone) {
  if (rawPhone === undefined || rawPhone === null) return null;
  const trimmed = String(rawPhone).trim();
  if (!trimmed) return null;
  const normalized = normalizeEthiopianPhone(trimmed);
  if (!ETHIOPIAN_MOBILE_REGEX.test(normalized)) {
    throw new AppError(400, 'BAD_INPUT', 'Enter a valid Ethiopian phone number (e.g. 09xxxxxxxx or 07xxxxxxxx)');
  }
  return normalized;
}

function generateTemporaryPassword() {
  // Unambiguous high-entropy temporary password (>= 14 chars with upper/lower/digit/symbol)
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(14);
  let out = '';
  for (let i = 0; i < 14; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return `${out}A9!`;
}

function issueAuthToken(user) {
  return jwt.sign(
    { userId: user.user_id, role: user.role, tv: Number(user.token_version ?? 1) },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY, algorithm: 'HS256' }
  );
}

/**
 * Login: validate email/username + password, enforce persistent DB lockout (5 failures -> 15 min), return JWT.
 */
async function login(email, password) {
  const cleanIdentifier = String(email || '').trim().toLowerCase();
  const hasLockoutCols = await hasLoginLockoutColumns();
  const lockoutSelect = hasLockoutCols
    ? ', COALESCE(failed_login_attempts, 0) AS failed_login_attempts, last_failed_login_at, locked_until'
    : '';
  const { rows } = await query(
    `SELECT user_id, username, email, password, full_name, role, is_active, phone,
            must_change_password, token_version${lockoutSelect}
     FROM users
     WHERE LOWER(email) = $1 OR LOWER(username) = $1`,
    [cleanIdentifier]
  );

  if (rows.length === 0) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid email/username or password');
  }

  const user = rows[0];
  if (!user.is_active) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account has been deactivated');
  }

  if (hasLockoutCols && user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    throw new AppError(
      423,
      'ACCOUNT_LOCKED',
      `Too many failed login attempts. Your account is temporarily locked for ${LOGIN_LOCKOUT_MINUTES} minutes. Please try again later.`
    );
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    if (hasLockoutCols) {
      const { rows: lockRows } = await query(
        `UPDATE users
         SET failed_login_attempts = CASE
               WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN 1
               WHEN last_failed_login_at IS NOT NULL AND last_failed_login_at < NOW() - ($2::int || ' minutes')::interval THEN 1
               ELSE COALESCE(failed_login_attempts, 0) + 1
             END,
             last_failed_login_at = NOW(),
             locked_until = CASE
               WHEN (CASE
                       WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN 1
                       WHEN last_failed_login_at IS NOT NULL AND last_failed_login_at < NOW() - ($2::int || ' minutes')::interval THEN 1
                       ELSE COALESCE(failed_login_attempts, 0) + 1
                     END) >= $3
                 THEN NOW() + ($2::int || ' minutes')::interval
               ELSE NULL
             END
         WHERE user_id = $1
         RETURNING failed_login_attempts, locked_until`,
        [user.user_id, LOGIN_LOCKOUT_MINUTES, MAX_FAILED_LOGIN_ATTEMPTS]
      );
      const lockState = lockRows[0];
      if (lockState?.locked_until && new Date(lockState.locked_until).getTime() > Date.now()) {
        await query(
          `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
           VALUES ($1, 'LOGIN_LOCKOUT_TRIGGERED', 'users', $1, $2)`,
          [
            user.user_id,
            JSON.stringify({
              failed_attempts: lockState.failed_login_attempts,
              locked_until: lockState.locked_until,
              lockout_minutes: LOGIN_LOCKOUT_MINUTES,
            }),
          ]
        ).catch(() => {});
        throw new AppError(
          423,
          'ACCOUNT_LOCKED',
          `Too many failed login attempts. Your account is temporarily locked for ${LOGIN_LOCKOUT_MINUTES} minutes. Please try again later.`
        );
      }
    }
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid email/username or password');
  }

  if (
    hasLockoutCols &&
    (Number(user.failed_login_attempts || 0) > 0 || user.last_failed_login_at || user.locked_until)
  ) {
    await query(
      `UPDATE users
       SET failed_login_attempts = 0,
           last_failed_login_at = NULL,
           locked_until = NULL
       WHERE user_id = $1`,
      [user.user_id]
    );
  }

  const token = issueAuthToken(user);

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
      user_id: user.user_id,
      username: user.username,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      phone: user.phone,
      must_change_password: Boolean(user.must_change_password),
      is_protected_owner: isProtectedOwner(user),
      is_protected_account: isProtectedSystemAccount(user),
    },
  };
}

/**
 * Register or Admin-provision a user.
 */
async function register({
  username,
  email,
  password,
  generate_temporary_password = false,
  full_name,
  phone,
  vehicle_label,
  role = 'retailer',
  must_change_password = false,
  actorUserId = null,
}) {
  if (!actorUserId && !SELF_SERVICE_RECOVERY_ROLES.has(role)) {
    throw new AppError(403, 'FORBIDDEN', 'Public registration is restricted to customer/retailer accounts only');
  }

  let actor = null;
  if (actorUserId) {
    const { rows: actorRows } = await query(
      `SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1`,
      [actorUserId]
    );
    actor = actorRows[0] || null;
    if (!actor || !actor.is_active || actor.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'Only active administrators can provision user accounts');
    }
    if (role === 'admin' && !isProtectedOwner(actor)) {
      throw new AppError(403, 'FORBIDDEN', 'Only the protected owner account can create administrator accounts');
    }
  }

  let plainPassword = password;
  let generatedTempPassword = null;
  if (generate_temporary_password || !plainPassword) {
    if (!actorUserId) {
      throw new AppError(400, 'INVALID_VALUE', 'Password must be at least 8 characters');
    }
    generatedTempPassword = generateTemporaryPassword();
    plainPassword = generatedTempPassword;
  }
  if (String(plainPassword).length < 8) {
    throw new AppError(400, 'INVALID_VALUE', 'Password must be at least 8 characters');
  }
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const normalizedUsername = String(username || '').trim();
  const cleanPhone = normalizeAndValidateOptionalPhone(phone);
  const forceChange = Boolean(must_change_password);

  const hash = await bcrypt.hash(plainPassword, 12);
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows: dupEmail } = await client.query(
      'SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1 LIMIT 1',
      [normalizedEmail]
    );
    if (dupEmail.length > 0) {
      throw new AppError(409, 'EMAIL_CONFLICT', 'An account with this email address already exists');
    }

    const { rows: dupUser } = await client.query(
      'SELECT user_id FROM users WHERE LOWER(TRIM(username)) = $1 LIMIT 1',
      [normalizedUsername.toLowerCase()]
    );
    if (dupUser.length > 0) {
      throw new AppError(409, 'USERNAME_CONFLICT', 'This username is already in use');
    }

    if (cleanPhone) {
      const variants = ethiopianPhoneVariants(cleanPhone);
      const { rows: dupUserPhone } = await client.query(
        'SELECT user_id FROM users WHERE phone = ANY($1::text[]) LIMIT 1',
        [variants]
      );
      if (dupUserPhone.length > 0) {
        throw new AppError(409, 'PHONE_CONFLICT', 'An account with this phone number already exists');
      }
      const { rows: dupRetPhone } = await client.query(
        'SELECT retailer_id FROM retailers WHERE phone = ANY($1::text[]) LIMIT 1',
        [variants]
      );
      if (dupRetPhone.length > 0) {
        throw new AppError(409, 'PHONE_CONFLICT', 'An account with this phone number already exists');
      }
    }

    const { rows } = await client.query(
      `INSERT INTO users (username, email, password, full_name, role, phone, must_change_password, token_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
       RETURNING user_id, username, email, full_name, role, phone, is_active, must_change_password, created_at`,
      [normalizedUsername, normalizedEmail, hash, full_name, role, cleanPhone, forceChange]
    );
    const createdUser = rows[0];

    // If registering as a retailer, automatically create a linked retailers row (pending approval)
    if (role === 'retailer') {
      const retailerPhone = cleanPhone || `RET-${createdUser.user_id}`;
      await client.query(
        `INSERT INTO retailers (user_id, business_name, phone, is_approved, credit_limit)
         VALUES ($1, $2, $3, false, 0)`,
        [createdUser.user_id, full_name, retailerPhone]
      );
    }

    // Link existing company_drivers profile or register new active delivery driver profile
    if (role === 'driver') {
      const { rowCount: linkedExisting } = await client.query(
        `UPDATE company_drivers
         SET user_id = $1,
             phone = COALESCE(NULLIF($3, ''), phone),
             updated_at = NOW()
         WHERE suggested_username = $2 AND is_active = true`,
        [createdUser.user_id, normalizedUsername, cleanPhone || '']
      );
      if (linkedExisting === 0) {
        const cleanVehicle = vehicle_label && String(vehicle_label).trim()
          ? String(vehicle_label).trim()
          : 'Company Delivery';
        await client.query(
          `INSERT INTO company_drivers (user_id, full_name, suggested_username, phone, vehicle_label, is_active)
           VALUES ($1, $2, $3, $4, $5, true)`,
          [createdUser.user_id, String(full_name).trim(), normalizedUsername, cleanPhone || '', cleanVehicle]
        );
      }
    }

    // Audit (never log passwords)
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, $2, 'users', $3, $4)`,
      [
        actorUserId || createdUser.user_id,
        actorUserId ? 'ADMIN_CREATE_USER' : 'REGISTER',
        createdUser.user_id,
        JSON.stringify({ email: normalizedEmail, role, must_change_password: forceChange }),
      ]
    );

    await client.query('COMMIT');

    let verificationEmailSent = false;
    if (!actorUserId && SELF_SERVICE_RECOVERY_ROLES.has(createdUser.role) && emailService.isEmailConfigured() && isDeliverableEmailAddress(normalizedEmail)) {
      try {
        await issueAndSendEmailVerification({
          user: { ...createdUser, email: normalizedEmail },
          auditUserId: createdUser.user_id,
          auditAction: 'EMAIL_VERIFICATION_SENT',
          requestIp: null,
        });
        verificationEmailSent = true;
      } catch (verifyErr) {
        console.error('[AuthService] Registration verification email dispatch failed:', {
          code: verifyErr?.code || 'EMAIL_DELIVERY_FAILED',
          userId: createdUser.user_id,
        });
      }
    }

    const baseResult = {
      ...createdUser,
      email_verified: false,
      verification_email_sent: verificationEmailSent,
    };
    return generatedTempPassword
      ? { ...baseResult, temporary_password: generatedTempPassword }
      : baseResult;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Get current user profile.
 */
async function getProfile(userId) {
  const { rows } = await query(
    `SELECT u.user_id, u.username, u.email, u.full_name, u.role, u.phone, u.is_active,
            u.must_change_password, u.password_changed_at, u.created_at,
            (u.user_id = 1 OR LOWER(TRIM(u.email)) = 'admin@wube.com') AS is_protected_owner,
            (u.user_id = 1 OR LOWER(TRIM(u.email)) IN ('admin@wube.com', 'wubedev21@gmail.com')) AS is_protected_account
     FROM users u
     WHERE u.user_id = $1`,
    [userId]
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  return rows[0];
}

async function hasEmailVerifiedColumn() {
  const { rows } = await query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email_verified'`,
    []
  ).catch(() => ({ rows: [] }));
  return rows.length > 0;
}

async function hasLoginLockoutColumns() {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS cnt
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'users'
       AND column_name IN ('failed_login_attempts', 'last_failed_login_at', 'locked_until')`,
    []
  ).catch(() => ({ rows: [{ cnt: 0 }] }));
  return Number(rows[0]?.cnt || 0) === 3;
}

/**
 * List all users (admin only).
 */
async function listUsers() {
  const hasEv = await hasEmailVerifiedColumn();
  const evSelect = hasEv ? 'u.email_verified, u.email_verified_at,' : '';
  const { rows } = await query(
    `SELECT u.user_id, u.username, u.email, u.full_name, u.role, u.phone, u.is_active,
            ${evSelect}
            u.must_change_password, u.password_changed_at, u.created_at,
            cd.company_driver_id, cd.vehicle_label,
            (u.user_id = 1 OR LOWER(TRIM(u.email)) = 'admin@wube.com') AS is_protected_owner,
            (u.user_id = 1 OR LOWER(TRIM(u.email)) IN ('admin@wube.com', 'wubedev21@gmail.com')) AS is_protected_account
     FROM users u
     LEFT JOIN company_drivers cd ON cd.user_id = u.user_id
     ORDER BY u.user_id`
  );
  return rows;
}

/**
 * Change own password & rotate token_version (revokes prior sessions).
 */
async function changePassword(userId, { current_password, new_password }) {
  if (!new_password || String(new_password).length < 8) {
    throw new AppError(400, 'INVALID_VALUE', 'New password must be at least 8 characters');
  }
  if (String(new_password) === String(current_password)) {
    throw new AppError(400, 'INVALID_VALUE', 'New password must be different from your current password');
  }

  const { rows } = await query(
    `SELECT user_id, username, email, password, full_name, role, phone, is_active, token_version
     FROM users
     WHERE user_id = $1`,
    [userId]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const user = rows[0];
  if (!user.is_active) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Account has been deactivated');
  }

  const valid = await bcrypt.compare(String(current_password || ''), user.password);
  if (!valid) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Current password is incorrect');
  }

  const hash = await bcrypt.hash(String(new_password), 12);
  const clearLockSql = (await hasLoginLockoutColumns())
    ? ', failed_login_attempts = 0, last_failed_login_at = NULL, locked_until = NULL'
    : '';
  const { rows: [updated] } = await query(
    `UPDATE users
     SET password = $2,
         must_change_password = false,
         password_changed_at = NOW(),
         token_version = COALESCE(token_version, 1) + 1${clearLockSql}
     WHERE user_id = $1
     RETURNING user_id, username, email, full_name, role, phone, is_active,
               must_change_password, password_changed_at, token_version, created_at`,
    [userId, hash]
  );

  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, 'PASSWORD_CHANGED', 'users', $1, $2)`,
    [userId, JSON.stringify({ self_service: true })]
  );

  const token = issueAuthToken(updated);
  return {
    token,
    user: {
      id: updated.user_id,
      user_id: updated.user_id,
      username: updated.username,
      email: updated.email,
      full_name: updated.full_name,
      role: updated.role,
      phone: updated.phone,
      must_change_password: false,
      password_changed_at: updated.password_changed_at,
    },
  };
}

/**
 * Update a user (admin only, subject to owner/admin/manager role protections).
 */
async function updateUser(targetId, updates, currentUserId) {
  const { rows: actorRows } = await query(
    `SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1`,
    [currentUserId]
  );
  const actor = actorRows[0];
  if (!actor || !actor.is_active || actor.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only active administrators can manage users');
  }

  const { rows: targetRows } = await query(
    `SELECT user_id, username, email, full_name, role, phone, is_active
     FROM users
     WHERE user_id = $1`,
    [targetId]
  );
  if (targetRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const target = targetRows[0];

  if (updates.role !== undefined && updates.role !== target.role && Number(targetId) === Number(currentUserId)) {
    throw new AppError(403, 'FORBIDDEN', 'Admin cannot change their own role');
  }
  if (updates.is_active === false && Number(targetId) === Number(currentUserId)) {
    throw new AppError(403, 'FORBIDDEN', 'Admin cannot deactivate their own account');
  }

  // Protected Owner / System account checks
  if (isProtectedOwner(target) && Number(target.user_id) !== Number(actor.user_id)) {
    throw new AppError(403, 'FORBIDDEN', 'Protected owner account cannot be modified, demoted, or deactivated by another user');
  }
  if (isProtectedSystemAccount(target) && Number(target.user_id) !== Number(actor.user_id)) {
    throw new AppError(403, 'FORBIDDEN', 'Protected system account cannot be modified or deactivated');
  }

  // Administrators cannot modify, demote, or deactivate another administrator
  if (target.role === 'admin' && Number(target.user_id) !== Number(actor.user_id)) {
    throw new AppError(403, 'FORBIDDEN', 'Administrators cannot modify, demote, or deactivate another administrator');
  }

  // Administrators cannot modify, demote, or deactivate manager accounts
  if (target.role === 'manager') {
    throw new AppError(403, 'FORBIDDEN', 'Administrators cannot modify, demote, or deactivate manager accounts');
  }

  // Promoting any user to admin is strictly restricted to the Protected Owner
  if (updates.role === 'admin' && target.role !== 'admin' && !isProtectedOwner(actor)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the protected owner account can promote users to administrator');
  }

  const fields = [];
  const values = [];
  let idx = 1;

  if (updates.full_name !== undefined) {
    fields.push(`full_name = $${idx++}`);
    values.push(String(updates.full_name).trim());
  }
  if (updates.username !== undefined) {
    fields.push(`username = $${idx++}`);
    values.push(String(updates.username).trim());
  }
  let emailChanged = false;
  if (updates.email !== undefined) {
    const cleanEmail = String(updates.email).trim().toLowerCase();
    emailChanged = cleanEmail !== String(target.email || '').trim().toLowerCase();
    const { rows: dupEmail } = await query(
      'SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1 AND user_id <> $2 LIMIT 1',
      [cleanEmail, targetId]
    );
    if (dupEmail.length > 0) {
      throw new AppError(409, 'EMAIL_CONFLICT', 'Another account is already using this email address');
    }
    fields.push(`email = $${idx++}`);
    values.push(cleanEmail);
    if (emailChanged && await hasEmailVerifiedColumn()) {
      fields.push(`email_verified = false`);
      fields.push(`email_verified_at = NULL`);
    }
  }
  if (updates.phone !== undefined) {
    const normalizedPhone = normalizeAndValidateOptionalPhone(updates.phone);
    fields.push(`phone = $${idx++}`);
    values.push(normalizedPhone);
  }
  if (updates.role !== undefined) {
    fields.push(`role = $${idx++}`);
    values.push(updates.role);
  }
  if (updates.is_active !== undefined) {
    fields.push(`is_active = $${idx++}`);
    values.push(updates.is_active);
    if (updates.is_active === false) {
      fields.push(`token_version = COALESCE(token_version, 1) + 1`);
    }
  }

  let generatedTempPassword = null;
  let plainPassword = updates.password;
  if (updates.generate_temporary_password) {
    generatedTempPassword = generateTemporaryPassword();
    plainPassword = generatedTempPassword;
  }

  if (plainPassword) {
    if (String(plainPassword).length < 8) {
      throw new AppError(400, 'INVALID_VALUE', 'Password must be at least 8 characters');
    }
    const hash = await bcrypt.hash(String(plainPassword), 12);
    const forceRotate = updates.must_change_password !== undefined ? Boolean(updates.must_change_password) : true;
    fields.push(`password = $${idx++}`);
    values.push(hash);
    fields.push(`must_change_password = $${idx++}`);
    values.push(forceRotate);
    fields.push(`password_changed_at = NOW()`);
    fields.push(`token_version = COALESCE(token_version, 1) + 1`);
    if (await hasLoginLockoutColumns()) {
      fields.push(`failed_login_attempts = 0`);
      fields.push(`last_failed_login_at = NULL`);
      fields.push(`locked_until = NULL`);
    }
  } else if (updates.must_change_password !== undefined) {
    fields.push(`must_change_password = $${idx++}`);
    values.push(Boolean(updates.must_change_password));
  }

  if (fields.length === 0) {
    throw new AppError(400, 'BAD_INPUT', 'No fields to update');
  }

  values.push(targetId);
  const { rows } = await query(
    `UPDATE users SET ${fields.join(', ')} WHERE user_id = $${idx}
     RETURNING user_id, username, email, full_name, role, phone, is_active,
               must_change_password, password_changed_at, created_at`,
    values
  );

  if (rows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  const updatedUser = rows[0];
  if (emailChanged) {
    await query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [updatedUser.user_id]
    ).catch(() => {});

    if (updatedUser.is_active && emailService.isEmailConfigured() && isDeliverableEmailAddress(updatedUser.email)) {
      await issueAndSendEmailVerification({
        user: updatedUser,
        auditUserId: currentUserId,
        auditAction: 'EMAIL_VERIFICATION_SENT',
        requestIp: null,
      }).catch(() => {});
    }
  }
  if (updatedUser.role === 'driver') {
    const { rowCount: matchedDrv } = await query(
      `UPDATE company_drivers
       SET user_id = CASE WHEN $2 THEN $1 ELSE NULL END,
           phone = COALESCE(NULLIF($4, ''), phone),
           updated_at = NOW()
       WHERE suggested_username = $3 OR user_id = $1`,
      [updatedUser.user_id, updatedUser.is_active !== false, updatedUser.username, updatedUser.phone || '']
    ).catch(() => ({ rowCount: 0 }));
    if (matchedDrv === 0 && updatedUser.is_active !== false && updates.role === 'driver' && target.role !== 'driver') {
      await query(
        `INSERT INTO company_drivers (user_id, full_name, suggested_username, phone, vehicle_label, is_active)
         VALUES ($1, $2, $3, $4, 'Company Delivery', true)`,
        [updatedUser.user_id, updatedUser.full_name, updatedUser.username, updatedUser.phone || '']
      ).catch(() => {});
    }
  } else if (updates.role !== undefined) {
    await query(
      `UPDATE company_drivers SET user_id = NULL, updated_at = NOW() WHERE user_id = $1`,
      [updatedUser.user_id]
    ).catch(() => {});
  }

  // Audit (never log passwords)
  const safeUpdates = { ...updates };
  delete safeUpdates.password;
  const roleChanged = updates.role !== undefined && updates.role !== target.role;
  const auditAction = updates.is_active === false
    ? 'DEACTIVATE_USER'
    : updates.is_active === true && !target.is_active
      ? 'ACTIVATE_USER'
      : roleChanged
        ? 'ROLE_CHANGE'
        : 'UPDATE_USER';
  await query(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
     VALUES ($1, $2, 'users', $3, $4)`,
    [
      currentUserId,
      auditAction,
      targetId,
      JSON.stringify({
        ...safeUpdates,
        previous_role: target.role,
        new_role: updatedUser.role,
        previous_is_active: target.is_active,
        new_is_active: updatedUser.is_active,
        password_reset: Boolean(plainPassword),
        actor_user_id: currentUserId,
        target_user_id: targetId,
        recorded_at: new Date().toISOString(),
      }),
    ]
  );

  return generatedTempPassword
    ? { ...updatedUser, temporary_password: generatedTempPassword }
    : updatedUser;
}

function getResetTtlMinutes() {
  const parsed = parseInt(process.env.PASSWORD_RESET_TTL_MINUTES || '20', 10);
  if (!Number.isFinite(parsed)) return 20;
  return Math.min(30, Math.max(15, parsed));
}

function getVerificationTtlMinutes() {
  const parsed = parseInt(process.env.EMAIL_VERIFICATION_TTL_MINUTES || '1440', 10);
  if (!Number.isFinite(parsed)) return 1440;
  return Math.min(4320, Math.max(15, parsed));
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function hashResetCode(email, code) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanCode = String(code || '').trim();
  return crypto.createHash('sha256').update(`code:${cleanEmail}:${cleanCode}`).digest('hex');
}

function generateSixDigitCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function isValidRawTokenFormat(rawToken) {
  return typeof rawToken === 'string' && /^[a-f0-9]{64}$/i.test(rawToken.trim());
}

function isValidSixDigitCodeFormat(code) {
  return typeof code === 'string' && /^\d{6}$/.test(code.trim());
}

const MAX_CODE_VERIFY_ATTEMPTS = 5;
const CODE_VERIFY_WINDOW_MS = 15 * 60 * 1000;
const failedCodeAttemptsByEmail = new Map();

function checkCodeAttemptLimit(cleanEmail) {
  const rec = failedCodeAttemptsByEmail.get(cleanEmail);
  if (!rec) return;
  if (Date.now() - rec.windowStart > CODE_VERIFY_WINDOW_MS) {
    failedCodeAttemptsByEmail.delete(cleanEmail);
    return;
  }
  if (rec.count >= MAX_CODE_VERIFY_ATTEMPTS) {
    throw new AppError(
      429,
      'RATE_LIMITED',
      'Too many invalid verification code attempts. Please request a new password reset email.'
    );
  }
}

async function recordFailedCodeAttempt(cleanEmail) {
  const now = Date.now();
  const prev = failedCodeAttemptsByEmail.get(cleanEmail);
  const next = !prev || now - prev.windowStart > CODE_VERIFY_WINDOW_MS
    ? { count: 1, windowStart: now }
    : { count: prev.count + 1, windowStart: prev.windowStart };
  failedCodeAttemptsByEmail.set(cleanEmail, next);

  if (next.count >= MAX_CODE_VERIFY_ATTEMPTS) {
    await query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE LOWER(TRIM(target_email)) = $1
         AND token_type = 'password_reset'
         AND used_at IS NULL`,
      [cleanEmail]
    ).catch(() => {});
  }
}

function clearCodeAttemptLimit(cleanEmail) {
  if (cleanEmail) failedCodeAttemptsByEmail.delete(cleanEmail);
}

/**
 * Dedicated Admin endpoint to update/reset a user's recovery email safely.
 * Per security policy, changing or setting an email NEVER marks it verified automatically;
 * the email is set to unverified until the account holder proves ownership via verification link.
 */
async function resetUserEmail(
  targetId,
  { email, send_verification_email = true, reason = null },
  currentUserId
) {
  const { rows: actorRows } = await query(
    `SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1`,
    [currentUserId]
  );
  const actor = actorRows[0];
  if (!actor || !actor.is_active || actor.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only active administrators can reset user email addresses');
  }

  const { rows: targetRows } = await query(
    `SELECT user_id, username, email, full_name, role, phone, is_active
     FROM users
     WHERE user_id = $1`,
    [targetId]
  );
  if (targetRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const target = targetRows[0];

  const isSelf = Number(target.user_id) === Number(actor.user_id);
  if (!isSelf) {
    if (isProtectedOwner(target)) {
      throw new AppError(403, 'FORBIDDEN', 'Protected owner email can only be updated by the protected owner account');
    }
    if ((target.role === 'admin' || isProtectedSystemAccount(target)) && !isProtectedOwner(actor)) {
      throw new AppError(403, 'FORBIDDEN', 'Only the protected owner account can update another administrator or protected account email');
    }
  }

  const cleanEmail = String(email || '').trim().toLowerCase();
  const { rows: dupEmail } = await query(
    `SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1 AND user_id <> $2 LIMIT 1`,
    [cleanEmail, targetId]
  );
  if (dupEmail.length > 0) {
    throw new AppError(409, 'EMAIL_CONFLICT', 'Another account is already using this email address');
  }

  const hasEmailVerifiedCol = await hasEmailVerifiedColumn();

  let updatedUser;
  const client = await getClient();
  try {
    await client.query('BEGIN');

    if (hasEmailVerifiedCol) {
      const { rows } = await client.query(
        `UPDATE users
         SET email = $2,
             email_verified = false,
             email_verified_at = NULL
         WHERE user_id = $1
         RETURNING user_id, username, email, full_name, role, phone, is_active,
                   email_verified, must_change_password, password_changed_at, created_at`,
        [targetId, cleanEmail]
      );
      updatedUser = rows[0];
    } else {
      const { rows } = await client.query(
        `UPDATE users
         SET email = $2
         WHERE user_id = $1
         RETURNING user_id, username, email, full_name, role, phone, is_active,
                   must_change_password, password_changed_at, created_at`,
        [targetId, cleanEmail]
      );
      updatedUser = { ...rows[0], email_verified: false };
    }

    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND used_at IS NULL`,
      [targetId]
    ).catch(() => {});

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'USER_EMAIL_RESET', 'users', $2, $3)`,
      [
        currentUserId,
        targetId,
        JSON.stringify({
          previous_email: target.email,
          new_email: cleanEmail,
          target_role: target.role,
          email_verified: false,
          verification_required: true,
          reason: reason ? String(reason).trim().slice(0, 300) : null,
          actor_user_id: currentUserId,
          target_user_id: targetId,
          recorded_at: new Date().toISOString(),
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  let verificationEmailSent = false;
  let verificationEmailNotice = null;
  if (send_verification_email !== false && updatedUser?.is_active && isDeliverableEmailAddress(cleanEmail)) {
    if (!emailService.isEmailConfigured()) {
      verificationEmailNotice = 'Email updated as unverified. Configure the email service so the user can verify the new address.';
    } else {
      try {
        await issueAndSendEmailVerification({
          user: { ...updatedUser, email: cleanEmail },
          auditUserId: currentUserId,
          auditAction: 'EMAIL_VERIFICATION_SENT',
          requestIp: null,
        });
        verificationEmailSent = true;
      } catch (err) {
        verificationEmailNotice = err?.message || 'Verification email could not be sent right now.';
      }
    }
  }

  return {
    user: updatedUser,
    verification_email_sent: verificationEmailSent,
    verification_email_notice: verificationEmailNotice,
    reset_email_sent: false,
  };
}

function isDeliverableEmailAddress(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(clean)) return false;
  if (/\.(local|invalid|unprovisioned)$/i.test(clean) || clean.endsWith('.wube.local')) return false;
  return true;
}

/**
 * Shared transactional helper to revoke prior pending email_verification tokens,
 * persist a single-use SHA-256 hash in account_security_tokens, record audit log,
 * and dispatch the verification link with fail-closed revocation on delivery failure.
 */
async function issueAndSendEmailVerification({
  user,
  auditUserId,
  auditAction = 'EMAIL_VERIFICATION_SENT',
  requestIp = null,
}) {
  const cleanEmail = String(user.email || '').trim().toLowerCase();
  const expiresInMinutes = getVerificationTtlMinutes();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);

  let createdTokenId = null;
  const client = await getClient();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1
         AND token_type = 'email_verification'
         AND used_at IS NULL`,
      [user.user_id]
    );

    const { rows: [inserted] } = await client.query(
      `INSERT INTO account_security_tokens
         (user_id, token_type, token_hash, target_email, expires_at, requested_ip)
       VALUES ($1, 'email_verification', $2, $3, NOW() + ($4::int || ' minutes')::interval, $5)
       RETURNING token_id`,
      [user.user_id, tokenHash, cleanEmail, expiresInMinutes, requestIp || null]
    );
    createdTokenId = inserted?.token_id || null;

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, $2, 'users', $3, $4)`,
      [
        auditUserId || user.user_id,
        auditAction,
        user.user_id,
        JSON.stringify({
          role: user.role,
          expires_in_minutes: expiresInMinutes,
          ip: requestIp || null,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const verifyUrl = emailService.buildEmailVerificationUrl(rawToken);
  try {
    await emailService.sendVerificationEmail({
      to: cleanEmail,
      fullName: user.full_name,
      verifyUrl,
      expiresInMinutes,
    });
  } catch (err) {
    console.error('[AuthService] Verification email delivery failed:', {
      code: err?.code || 'EMAIL_DELIVERY_FAILED',
      role: user.role,
      message: String(err?.message || 'Delivery failed').slice(0, 160),
    });

    if (createdTokenId) {
      await query(
        `UPDATE account_security_tokens
         SET used_at = NOW()
         WHERE token_id = $1 AND used_at IS NULL`,
        [createdTokenId]
      ).catch(() => {});
    }

    await query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'EMAIL_VERIFICATION_EMAIL_FAILED', 'users', $2, $3)`,
      [
        auditUserId || user.user_id,
        user.user_id,
        JSON.stringify({
          role: user.role,
          reason: err?.code || 'EMAIL_DELIVERY_FAILED',
        }),
      ]
    ).catch(() => {});

    throw new AppError(
      503,
      'EMAIL_DELIVERY_FAILED',
      'Unable to send the verification email right now. Please try again later.'
    );
  }

  return { expiresInMinutes };
}

/**
 * Validate and consume a single-use SHA-256 email verification token atomically.
 * Ensures the token's target_email still matches the user's current email address.
 */
async function verifyEmailToken({ token, requestIp = null }) {
  if (!isValidRawTokenFormat(token)) {
    throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_EMAIL_VERIFICATION_MESSAGE);
  }

  const tokenHash = hashResetToken(token.trim());
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT t.token_id, t.user_id, t.target_email, t.expires_at, t.used_at,
              u.email, u.role, u.is_active,
              r.is_active AS retailer_is_active
       FROM account_security_tokens t
       JOIN users u ON u.user_id = t.user_id
       LEFT JOIN retailers r ON r.user_id = u.user_id
       WHERE t.token_hash = $1
         AND t.token_type = 'email_verification'
       LIMIT 1
       FOR UPDATE OF t, u`,
      [tokenHash]
    );

    const record = rows[0];
    const expired = !record || !record.expires_at || new Date(record.expires_at).getTime() <= Date.now();
    const emailMismatch = record
      && String(record.target_email || '').trim().toLowerCase() !== String(record.email || '').trim().toLowerCase();
    const retailerSuspended = record && record.role === 'retailer' && record.retailer_is_active === false;

    if (!record || record.used_at || expired || emailMismatch || !record.is_active || retailerSuspended) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_EMAIL_VERIFICATION_MESSAGE);
    }

    await client.query(
      `UPDATE users
       SET email_verified = true,
           email_verified_at = NOW()
       WHERE user_id = $1`,
      [record.user_id]
    );

    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1
         AND token_type = 'email_verification'
         AND used_at IS NULL`,
      [record.user_id]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'EMAIL_VERIFIED', 'users', $1, $2)`,
      [
        record.user_id,
        JSON.stringify({
          role: record.role,
          ip: requestIp || null,
        }),
      ]
    );

    await client.query('COMMIT');
    return {
      verified: true,
      message: 'Your email address has been verified.',
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Resend verification email with neutral response & rate limiting protection.
 */
async function resendVerificationEmail({ email, requestIp = null }) {
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!emailService.isEmailConfigured()) {
    console.error('[AuthService] Email verification unavailable: email provider is not configured', emailService.getEmailConfigSummary());
    throw new AppError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Unable to send the verification email right now. Please try again later.'
    );
  }

  const { rows } = await query(
    `SELECT u.user_id, u.email, u.full_name, u.role, u.is_active, u.email_verified,
            r.is_active AS retailer_is_active
     FROM users u
     LEFT JOIN retailers r ON r.user_id = u.user_id
     WHERE LOWER(TRIM(u.email)) = $1
     LIMIT 1`,
    [cleanEmail]
  );

  const user = rows[0];
  if (!user) {
    return { message: EMAIL_VERIFICATION_NEUTRAL_MESSAGE };
  }

  const isRetailerSuspended = user.role === 'retailer' && user.retailer_is_active === false;
  if (!user.is_active || isRetailerSuspended || user.email_verified === true || !isDeliverableEmailAddress(user.email)) {
    return { message: EMAIL_VERIFICATION_NEUTRAL_MESSAGE };
  }

  await issueAndSendEmailVerification({
    user,
    auditUserId: user.user_id,
    auditAction: 'EMAIL_VERIFICATION_RESENT',
    requestIp,
  });

  return { message: EMAIL_VERIFICATION_NEUTRAL_MESSAGE };
}

/**
 * Authorized Admin/Owner trigger to send a verification link to a user's unverified registered email.
 */
async function sendVerificationForUser(targetId, currentUserId, requestIp = null) {
  const { rows: actorRows } = await query(
    `SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1`,
    [currentUserId]
  );
  const actor = actorRows[0];
  if (!actor || !actor.is_active || actor.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only active administrators can send verification links');
  }

  const { rows: targetRows } = await query(
    `SELECT u.user_id, u.email, u.full_name, u.role, u.is_active, u.email_verified,
            r.is_active AS retailer_is_active
     FROM users u
     LEFT JOIN retailers r ON r.user_id = u.user_id
     WHERE u.user_id = $1`,
    [targetId]
  );
  if (targetRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const target = targetRows[0];

  const isSelf = Number(target.user_id) === Number(actor.user_id);
  if (!isSelf && (target.role === 'admin' || isProtectedOwner(target) || isProtectedSystemAccount(target)) && !isProtectedOwner(actor)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the authorized Owner account can manage administrator verification');
  }

  if (!target.is_active || (target.role === 'retailer' && target.retailer_is_active === false)) {
    throw new AppError(409, 'ACCOUNT_INACTIVE', 'Cannot send verification email to an inactive or suspended account');
  }
  if (!isDeliverableEmailAddress(target.email)) {
    throw new AppError(422, 'INVALID_RECOVERY_EMAIL', 'User does not have a valid registered email address.');
  }
  if (target.email_verified === true) {
    throw new AppError(409, 'ALREADY_VERIFIED', 'User email address is already verified.');
  }
  if (!emailService.isEmailConfigured()) {
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the verification email right now. Please try again later.');
  }

  const { expiresInMinutes } = await issueAndSendEmailVerification({
    user: target,
    auditUserId: actor.user_id,
    auditAction: 'ADMIN_EMAIL_VERIFICATION_SENT',
    requestIp,
  });

  return {
    message: 'A single-use verification link has been sent to the user\'s registered email address.',
    target_user_id: target.user_id,
    expires_in_minutes: expiresInMinutes,
  };
}

/**
 * Public self-service email password reset.
 * Gated behind ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY=true (disabled by default: HTTP 410).
 */
async function requestPasswordReset({ email = null, requestIp = null } = {}) {
  if (!isPublicEmailRecoveryEnabled()) {
    throw new AppError(410, 'SELF_SERVICE_RESET_DISABLED', FORGOT_PASSWORD_DISABLED_MESSAGE);
  }

  if (!emailService.isEmailConfigured()) {
    throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Unable to send the reset email right now. Please try again later.');
  }

  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { message: PUBLIC_RESET_NEUTRAL_MESSAGE };
  }

  const { rows } = await query(
    `SELECT u.user_id, u.email, u.full_name, u.role, u.is_active,
            COALESCE(u.email_verified, false) AS email_verified,
            r.is_active AS retailer_is_active
     FROM users u
     LEFT JOIN retailers r ON r.user_id = u.user_id
     WHERE LOWER(TRIM(u.email)) = $1
     LIMIT 1`,
    [cleanEmail]
  );
  const user = rows[0];
  const isRetailerSuspended = user && user.role === 'retailer' && user.retailer_is_active === false;
  if (
    !user ||
    !user.is_active ||
    isRetailerSuspended ||
    !SELF_SERVICE_RECOVERY_ROLES.has(user.role) ||
    !user.email_verified ||
    !isDeliverableEmailAddress(user.email)
  ) {
    return { message: PUBLIC_RESET_NEUTRAL_MESSAGE };
  }

  const expiresInMinutes = getResetTtlMinutes();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  let createdTokenId = null;

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1 AND token_type = 'password_reset' AND used_at IS NULL`,
      [user.user_id]
    );
    const { rows: [inserted] } = await client.query(
      `INSERT INTO account_security_tokens
         (user_id, token_type, token_hash, target_email, expires_at, requested_ip)
       VALUES ($1, 'password_reset', $2, $3, NOW() + ($4::int || ' minutes')::interval, $5)
       RETURNING token_id`,
      [user.user_id, tokenHash, cleanEmail, expiresInMinutes, requestIp || null]
    );
    createdTokenId = inserted?.token_id || null;
    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PASSWORD_RESET_EMAIL_REQUESTED', 'users', $1, $2)`,
      [user.user_id, JSON.stringify({ role: user.role, expires_in_minutes: expiresInMinutes, ip: requestIp || null })]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const resetUrl = emailService.buildPasswordResetUrl(rawToken);
  try {
    await emailService.sendPasswordResetEmail({
      to: cleanEmail,
      fullName: user.full_name,
      resetUrl,
      expiresInMinutes,
    });
  } catch (err) {
    if (createdTokenId) {
      await query(
        `UPDATE account_security_tokens SET used_at = NOW() WHERE token_id = $1 AND used_at IS NULL`,
        [createdTokenId]
      ).catch(() => {});
    }
    throw err;
  }

  return { message: PUBLIC_RESET_NEUTRAL_MESSAGE };
}

/**
 * Authorized Owner/Admin 6-digit reset code generation.
 * - Owner can generate a one-time 6-digit reset code for primary Admin, other Admins, Manager, Staff, Driver, Retailer.
 * - Admin (non-owner) can generate a code for Manager, Staff, Driver, Retailer ONLY.
 * - Invalidates any previous unused reset codes, stores ONLY the SHA-256 hash in account_security_tokens,
 *   writes an audit entry without the code, never calls Resend, and returns the code ONCE to the admin.
 */
async function initiatePrivilegedRecovery(
  targetId,
  { reason = null, requestIp = null } = {},
  currentUserId
) {
  const { rows: actorRows } = await query(
    `SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1`,
    [currentUserId]
  );
  const actor = actorRows[0];
  if (!actor || !actor.is_active || actor.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only active administrators or the owner can generate password reset codes');
  }

  const { rows: targetRows } = await query(
    `SELECT u.user_id, u.username, u.email, u.full_name, u.role, u.is_active,
            r.is_active AS retailer_is_active
     FROM users u
     LEFT JOIN retailers r ON r.user_id = u.user_id
     WHERE u.user_id = $1`,
    [targetId]
  );
  if (targetRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }
  const target = targetRows[0];

  if (target.role === 'admin' || isProtectedOwner(target) || isProtectedSystemAccount(target)) {
    if (!isProtectedOwner(actor)) {
      await query(
        `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
         VALUES ($1, 'PRIVILEGED_RECOVERY_DENIED', 'users', $2, $3)`,
        [
          actor.user_id,
          target.user_id,
          JSON.stringify({
            actor_role: actor.role,
            target_role: target.role,
            reason: 'owner_authorization_required_for_admin_recovery',
            ip: requestIp || null,
          }),
        ]
      ).catch(() => {});
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the authorized Owner account can generate password reset codes for administrator or primary owner accounts'
      );
    }
  }

  if (!target.is_active || (target.role === 'retailer' && target.retailer_is_active === false)) {
    throw new AppError(409, 'ACCOUNT_INACTIVE', 'Cannot generate a reset code for an inactive or suspended account');
  }

  const cleanEmail = String(target.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new AppError(
      422,
      'INVALID_RECOVERY_EMAIL',
      'User does not have a valid email address on file. Update the user email first.'
    );
  }

  const expiresInMinutes = getResetTtlMinutes();
  const resetCode = generateSixDigitCode();
  const codeHash = hashResetCode(cleanEmail, resetCode);
  const requestedIpTag = `admin_recovery:${actor.user_id}:${requestIp || 'direct'}`;

  clearCodeAttemptLimit(cleanEmail);

  const client = await getClient();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1
         AND token_type = 'password_reset'
         AND used_at IS NULL`,
      [target.user_id]
    );

    await client.query(
      `INSERT INTO account_security_tokens
         (user_id, token_type, token_hash, target_email, expires_at, requested_ip)
       VALUES ($1, 'password_reset', $2, $3, NOW() + ($4::int || ' minutes')::interval, $5)`,
      [target.user_id, codeHash, cleanEmail, expiresInMinutes, requestedIpTag]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PRIVILEGED_RECOVERY_INITIATED', 'users', $2, $3)`,
      [
        actor.user_id,
        target.user_id,
        JSON.stringify({
          initiated_by_user_id: actor.user_id,
          initiated_by_username: actor.username,
          initiated_by_role: actor.role,
          target_user_id: target.user_id,
          target_role: target.role,
          reason: reason ? String(reason).trim().slice(0, 300) : null,
          expires_in_minutes: expiresInMinutes,
          delivery_mode: 'admin_manual_code',
          ip: requestIp || null,
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return {
    message: 'One-time 6-digit password reset code generated. Share it directly with the user.',
    target_user_id: target.user_id,
    target_role: target.role,
    target_email: cleanEmail,
    expires_in_minutes: expiresInMinutes,
    reset_code: resetCode,
  };
}

/**
 * Verify a reset token (when public email recovery flag is enabled) or admin-issued 6-digit reset code.
 */
async function verifyPasswordResetToken({ token = null, email = null, code = null }) {
  const hasToken = Boolean(token && String(token).trim());
  if (hasToken) {
    if (!isPublicEmailRecoveryEnabled()) {
      throw new AppError(410, 'SELF_SERVICE_RESET_DISABLED', INVALID_RESET_TOKEN_MESSAGE);
    }
    const cleanToken = String(token).trim();
    if (!isValidRawTokenFormat(cleanToken)) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired.');
    }
    const tokenHash = hashResetToken(cleanToken);
    const { rows } = await query(
      `SELECT t.token_id, t.expires_at, t.used_at, t.requested_ip,
              u.role, u.is_active, COALESCE(u.email_verified, false) AS email_verified,
              r.is_active AS retailer_is_active
       FROM account_security_tokens t
       JOIN users u ON u.user_id = t.user_id
       LEFT JOIN retailers r ON r.user_id = u.user_id
       WHERE t.token_hash = $1 AND t.token_type = 'password_reset'
       LIMIT 1`,
      [tokenHash]
    );
    const rec = rows[0];
    const expired = !rec || !rec.expires_at || new Date(rec.expires_at).getTime() <= Date.now();
    const suspended = rec && rec.role === 'retailer' && rec.retailer_is_active === false;
    const isAdminCode = Boolean(rec && String(rec.requested_ip || '').startsWith('admin_recovery:'));
    if (
      !rec || rec.used_at || expired || !rec.is_active || suspended || isAdminCode ||
      !SELF_SERVICE_RECOVERY_ROLES.has(rec.role) || !rec.email_verified
    ) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired.');
    }
    return { valid: true };
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanCode = code ? String(code).trim() : '';

  if (!cleanEmail || !isValidSixDigitCodeFormat(cleanCode)) {
    throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_RESET_CODE_MESSAGE);
  }

  checkCodeAttemptLimit(cleanEmail);
  const tokenHash = hashResetCode(cleanEmail, cleanCode);

  const { rows } = await query(
    `SELECT t.token_id, t.expires_at, t.used_at, t.requested_ip,
            u.role, u.is_active,
            r.is_active AS retailer_is_active
     FROM account_security_tokens t
     JOIN users u ON u.user_id = t.user_id
     LEFT JOIN retailers r ON r.user_id = u.user_id
     WHERE t.token_hash = $1
       AND t.token_type = 'password_reset'
     LIMIT 1`,
    [tokenHash]
  );

  const record = rows[0];
  const expired = !record || !record.expires_at || new Date(record.expires_at).getTime() <= Date.now();
  const retailerSuspended = record && record.role === 'retailer' && record.retailer_is_active === false;
  const isAuthorizedAdminRecovery = Boolean(record && String(record.requested_ip || '').startsWith('admin_recovery:'));

  if (!record || record.used_at || expired || !record.is_active || retailerSuspended || !isAuthorizedAdminRecovery) {
    await recordFailedCodeAttempt(cleanEmail);
    throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_RESET_CODE_MESSAGE);
  }

  clearCodeAttemptLimit(cleanEmail);
  return { valid: true };
}

/**
 * Complete password reset atomically via token (when enabled by env flag) or email + admin-issued 6-digit code:
 * hash new password, rotate token_version, clear login lockout, consume token single-use, and write audit log.
 */
async function resetPasswordWithToken({ token = null, email = null, code = null, new_password, requestIp = null }) {
  const hasToken = Boolean(token && String(token).trim());
  const pw = String(new_password || '');
  const validatePassword = () => {
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
      throw new AppError(
        400,
        'INVALID_VALUE',
        'Password must be at least 8 characters and include letters and numbers'
      );
    }
  };
  const hasLockoutCols = await hasLoginLockoutColumns();
  const clearLockSql = hasLockoutCols
    ? ', failed_login_attempts = 0, last_failed_login_at = NULL, locked_until = NULL'
    : '';

  if (hasToken) {
    if (!isPublicEmailRecoveryEnabled()) {
      throw new AppError(410, 'SELF_SERVICE_RESET_DISABLED', INVALID_RESET_TOKEN_MESSAGE);
    }
    const cleanToken = String(token).trim();
    if (!isValidRawTokenFormat(cleanToken)) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired.');
    }
    validatePassword();
    const newHash = await bcrypt.hash(pw, 12);
    const tokenHash = hashResetToken(cleanToken);
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `SELECT t.token_id, t.user_id, t.expires_at, t.used_at, t.requested_ip,
                u.role, u.is_active, COALESCE(u.email_verified, false) AS email_verified,
                r.is_active AS retailer_is_active
         FROM account_security_tokens t
         JOIN users u ON u.user_id = t.user_id
         LEFT JOIN retailers r ON r.user_id = u.user_id
         WHERE t.token_hash = $1 AND t.token_type = 'password_reset'
         LIMIT 1
         FOR UPDATE OF t, u`,
        [tokenHash]
      );
      const rec = rows[0];
      const expired = !rec || !rec.expires_at || new Date(rec.expires_at).getTime() <= Date.now();
      const suspended = rec && rec.role === 'retailer' && rec.retailer_is_active === false;
      const isAdminCode = Boolean(rec && String(rec.requested_ip || '').startsWith('admin_recovery:'));
      if (
        !rec || rec.used_at || expired || !rec.is_active || suspended || isAdminCode ||
        !SELF_SERVICE_RECOVERY_ROLES.has(rec.role) || !rec.email_verified
      ) {
        throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'This password reset link is invalid or has expired.');
      }
      await client.query(
        `UPDATE users
         SET password = $2,
             must_change_password = false,
             password_changed_at = NOW(),
             token_version = COALESCE(token_version, 1) + 1${clearLockSql}
         WHERE user_id = $1`,
        [rec.user_id, newHash]
      );
      await client.query(
        `UPDATE account_security_tokens
         SET used_at = NOW()
         WHERE user_id = $1 AND token_type = 'password_reset' AND used_at IS NULL`,
        [rec.user_id]
      );
      await client.query(
        `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
         VALUES ($1, 'PASSWORD_RESET_COMPLETED', 'users', $1, $2)`,
        [rec.user_id, JSON.stringify({ self_service: true, method: 'email_link', role: rec.role, ip: requestIp || null })]
      );
      await client.query('COMMIT');
      return { message: 'Your password has been reset successfully. You can now sign in.' };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const cleanEmail = email ? String(email).trim().toLowerCase() : '';
  const cleanCode = code ? String(code).trim() : '';

  if (!cleanEmail || !isValidSixDigitCodeFormat(cleanCode)) {
    throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_RESET_CODE_MESSAGE);
  }

  checkCodeAttemptLimit(cleanEmail);
  const tokenHash = hashResetCode(cleanEmail, cleanCode);

  validatePassword();

  const newHash = await bcrypt.hash(pw, 12);

  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT t.token_id, t.user_id, t.expires_at, t.used_at, t.requested_ip,
              u.role, u.is_active,
              r.is_active AS retailer_is_active
       FROM account_security_tokens t
       JOIN users u ON u.user_id = t.user_id
       LEFT JOIN retailers r ON r.user_id = u.user_id
       WHERE t.token_hash = $1
         AND t.token_type = 'password_reset'
       LIMIT 1
       FOR UPDATE OF t, u`,
      [tokenHash]
    );

    const record = rows[0];
    const expired = !record || !record.expires_at || new Date(record.expires_at).getTime() <= Date.now();
    const retailerSuspended = record && record.role === 'retailer' && record.retailer_is_active === false;
    const isAuthorizedAdminRecovery = Boolean(record && String(record.requested_ip || '').startsWith('admin_recovery:'));

    if (!record || record.used_at || expired || !record.is_active || retailerSuspended || !isAuthorizedAdminRecovery) {
      await client.query('ROLLBACK').catch(() => {});
      await recordFailedCodeAttempt(cleanEmail);
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', INVALID_RESET_CODE_MESSAGE);
    }

    await client.query(
      `UPDATE users
       SET password = $2,
           must_change_password = false,
           password_changed_at = NOW(),
           token_version = COALESCE(token_version, 1) + 1${clearLockSql}
       WHERE user_id = $1`,
      [record.user_id, newHash]
    );

    await client.query(
      `UPDATE account_security_tokens
       SET used_at = NOW()
       WHERE user_id = $1
         AND token_type = 'password_reset'
         AND used_at IS NULL`,
      [record.user_id]
    );

    await client.query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'PASSWORD_RESET_COMPLETED', 'users', $1, $2)`,
      [
        record.user_id,
        JSON.stringify({
          self_service: false,
          initiated_by_admin_recovery: isAuthorizedAdminRecovery,
          method: 'admin_reset_code',
          role: record.role,
          ip: requestIp || null,
        }),
      ]
    );

    await client.query('COMMIT');
    clearCodeAttemptLimit(cleanEmail);
    return {
      message: 'Your password has been reset successfully. You can now sign in.',
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  login,
  register,
  getProfile,
  listUsers,
  updateUser,
  resetUserEmail,
  sendVerificationForUser,
  initiatePrivilegedRecovery,
  changePassword,
  verifyEmailToken,
  resendVerificationEmail,
  requestPasswordReset,
  verifyPasswordResetToken,
  resetPasswordWithToken,
  hashResetToken,
  hashResetCode,
  isProtectedOwner,
};
