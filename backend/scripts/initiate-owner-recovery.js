'use strict';

/**
 * Out-of-band Authorized Owner Recovery CLI
 * -----------------------------------------
 * Allows the host Owner to send a single-use 20-minute password recovery link to
 * the primary Protected Owner's verified email if locked out.
 *
 * Safety invariants:
 * - Never falls back to user_id = 1 when an explicit email argument does not match.
 * - Fails closed if 0 or >1 accounts match.
 * - Refuses non-Owner, inactive, or unverified-email targets.
 * - Never prints passwords, raw reset tokens, verification codes, or secrets.
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { query, pool } = require('../conf/db.config');
const authService = require('../services/auth.service');

async function runOwnerRecovery({
  targetEmail = null,
  queryFn = query,
  initiateRecoveryFn = authService.initiatePrivilegedRecovery,
  logFn = console.log,
} = {}) {
  const cleanEmail = targetEmail ? String(targetEmail).trim().toLowerCase() : '';

  let rows;
  if (cleanEmail) {
    const res = await queryFn(
      `SELECT user_id, username, email, role, is_active, COALESCE(email_verified, false) AS email_verified
       FROM users
       WHERE LOWER(TRIM(email)) = $1`,
      [cleanEmail]
    );
    rows = res.rows || [];
    if (rows.length === 0) {
      throw new Error('No account matches the specified owner email.');
    }
    if (rows.length > 1) {
      throw new Error('Multiple accounts matched the specified email; refusing ambiguous owner recovery.');
    }
  } else {
    const res = await queryFn(
      `SELECT user_id, username, email, role, is_active, COALESCE(email_verified, false) AS email_verified
       FROM users
       WHERE (user_id = 1 OR LOWER(TRIM(email)) = 'admin@wube.com')
         AND role = 'admin'`
    );
    rows = res.rows || [];
    if (rows.length === 0) {
      throw new Error('Protected Owner account not found.');
    }
    if (rows.length > 1) {
      throw new Error('Multiple Protected Owner accounts matched; resolve duplicates or pass an explicit owner email.');
    }
  }

  const owner = rows[0];
  if (owner.role !== 'admin' || !authService.isProtectedOwner(owner)) {
    throw new Error('Unauthorized: specified account is not the authorized Protected Owner.');
  }
  if (!owner.is_active) {
    throw new Error('Protected Owner account is inactive; recovery refused.');
  }
  if (owner.email_verified !== true) {
    throw new Error('Protected Owner email is not verified; recovery refused.');
  }

  const result = await initiateRecoveryFn(
    owner.user_id,
    { reason: 'Authorized host Owner-level CLI recovery', requestIp: 'host-cli' },
    owner.user_id
  );

  logFn(`Recovery email initiated for owner user_id=${owner.user_id} (expires in ${result.expires_in_minutes} minutes).`);
  return { user_id: owner.user_id, expires_in_minutes: result.expires_in_minutes };
}

if (require.main === module) {
  const explicitEmail = process.argv[2] || null;
  runOwnerRecovery({ targetEmail: explicitEmail })
    .catch((err) => {
      console.error('Owner recovery initiation failed:', err?.message || 'Unexpected error');
      process.exitCode = 1;
    })
    .finally(() => pool.end().catch(() => {}));
}

module.exports = { runOwnerRecovery };
