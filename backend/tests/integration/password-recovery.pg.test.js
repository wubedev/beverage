'use strict';

/**
 * Real PostgreSQL Password Recovery & Email Verification Integration Suite
 * -------------------------------------------------------------------------
 * Target: ONLY explicitly approved disposable database `wube_status_tmp`.
 * Never runs against wube_db, wube_db_test, beverage_db, or beverage_test.
 *
 * Usage (once wube_status_tmp exists and migration 042 is applied):
 *   $env:TEST_DISPOSABLE_DATABASE_URL="postgresql://wube_user:<pass>@127.0.0.1:5432/wube_status_tmp"
 *   node --test tests/integration/password-recovery.pg.test.js
 */

const path = require('path');

process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

if (process.env.TEST_DISPOSABLE_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DISPOSABLE_DATABASE_URL;
  process.env.DATABASE_URL_TEST = process.env.TEST_DISPOSABLE_DATABASE_URL;
} else if (process.env.DATABASE_URL_TEST) {
  // Replace only the path database name to point safely to wube_status_clone unless already disposable
  const u = new URL(process.env.DATABASE_URL_TEST);
  if (!['wube_restore_check', 'wube_rehearsal', 'wube_status_zero', 'wube_status_clone', 'wube_restore_final'].includes(u.pathname.replace(/^\//, ''))) {
    u.pathname = '/wube_status_clone';
  }
  process.env.DATABASE_URL = u.toString();
  process.env.DATABASE_URL_TEST = u.toString();
}

process.env.JWT_SECRET = process.env.JWT_SECRET || 'disposable-pg-test-secret-2026';
process.env.APP_BASE_URL = process.env.APP_BASE_URL || 'http://localhost:5174';

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const dbConfig = require('../../conf/db.config');
const { assertDisposableDatabase } = require('../helpers/testDbGuard');
const emailService = require('../../services/email.service');
const authService = require('../../services/auth.service');
const { runOwnerRecovery } = require('../../scripts/initiate-owner-recovery');
const app = require('../../server');

describe('Wube Beverage — Real PostgreSQL Password Recovery Integration (wube_status_tmp ONLY)', () => {
  let server;
  let baseUrl;
  let sentEmails = [];
  let syntheticIds = {};
  let baselineHash;

  function extractResetToken(msg) {
    const m = msg.text.match(/\/reset-password\?token=([a-f0-9]{64})/i);
    assert.ok(m, 'Expected /reset-password?token=... in email');
    return m[1];
  }

  function extractResetCode(msg) {
    const m = msg.text.match(/verification code on the Reset Password page:\s*(\d{6})/i);
    assert.ok(m, 'Expected 6-digit code in email');
    return m[1];
  }

  function extractVerifyToken(msg) {
    const m = msg.text.match(/\/verify-email\?token=([a-f0-9]{64})/i);
    assert.ok(m, 'Expected /verify-email?token=... in email');
    return m[1];
  }

  let origUserOneSnapshot = null;

  before(async () => {
    await assertDisposableDatabase(dbConfig, { context: 'PostgreSQL integration before()' });

    const { rows: u1Rows } = await dbConfig.query('SELECT * FROM users WHERE user_id = 1 LIMIT 1');
    origUserOneSnapshot = u1Rows[0] || null;

    const schemaCheck = await dbConfig.query(
      `SELECT
         EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename='account_security_tokens') AS has_tokens,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='email_verified') AS has_ev`
    );
    assert.equal(schemaCheck.rows[0].has_tokens, true, 'account_security_tokens must exist in wube_status_tmp (apply 042)');
    assert.equal(schemaCheck.rows[0].has_ev, true, 'users.email_verified must exist in wube_status_tmp (apply 042)');

    baselineHash = await bcrypt.hash('InitialSynthPass9!', 12);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    // Ensure baseline synthetic accounts exist idempotently without violating immutable audit_log FKs
    const upsertUser = async (username, email, fullName, role, { verified = true, active = true, forceIdOne = false } = {}) => {
      const { rows: existing } = await dbConfig.query(
        'SELECT * FROM users WHERE LOWER(TRIM(email)) = LOWER(TRIM($1)) LIMIT 1',
        [email]
      );
      if (existing.length > 0) {
        const { rows: [updated] } = await dbConfig.query(
          `UPDATE users
           SET password = $2,
               is_active = $3,
               email_verified = $4,
               email_verified_at = CASE WHEN $4 THEN NOW() ELSE NULL END,
               must_change_password = false,
               token_version = 1
           WHERE user_id = $1
           RETURNING *`,
          [existing[0].user_id, baselineHash, active, verified]
        );
        return updated;
      }
      if (forceIdOne) {
        const { rows: byIdOne } = await dbConfig.query('SELECT * FROM users WHERE user_id = 1');
        if (byIdOne.length === 0) {
          const { rows: [inserted] } = await dbConfig.query(
            `INSERT INTO users (user_id, username, email, password, full_name, role, is_active, email_verified, email_verified_at, must_change_password, token_version)
             VALUES (1, $1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END, false, 1)
             RETURNING *`,
            [username, email, baselineHash, fullName, role, active, verified]
          );
          await dbConfig.query("SELECT setval(pg_get_serial_sequence('users', 'user_id'), GREATEST(1, (SELECT MAX(user_id) FROM users)), true)");
          return inserted;
        }
      }
      const { rows: [inserted] } = await dbConfig.query(
        `INSERT INTO users (username, email, password, full_name, role, is_active, email_verified, email_verified_at, must_change_password, token_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END, false, 1)
         RETURNING *`,
        [username, email, baselineHash, fullName, role, active, verified]
      );
      return inserted;
    };

    syntheticIds.owner = await upsertUser('admin', 'admin@wube.com', 'Synth Protected Owner', 'admin', { forceIdOne: true });
    syntheticIds.admin2 = await upsertUser('admin2', 'synth_admin2@example.test', 'Synth Peer Admin', 'admin');
    syntheticIds.manager = await upsertUser('mgr1', 'synth_mgr@example.test', 'Synth Manager', 'manager');
    syntheticIds.staff = await upsertUser('stf1', 'synth_staff@example.test', 'Synth Staff', 'staff');
    syntheticIds.driver = await upsertUser('drv1', 'synth_driver@example.test', 'Synth Driver', 'driver');
    syntheticIds.retailer = await upsertUser('ret1', 'synth_retailer@example.test', 'Synth Retailer', 'retailer');
    syntheticIds.unverified = await upsertUser('ret_unv', 'synth_unverified@example.test', 'Synth Unverified', 'retailer', { verified: false });
    syntheticIds.sinkUser = await upsertUser('ret_sink', 'delivered@resend.dev', 'Synth Resend Sink', 'retailer', { verified: true });

    const ensureRetailer = async (uid, name, phone, approved) => {
      const { rows } = await dbConfig.query('SELECT retailer_id FROM retailers WHERE user_id = $1 LIMIT 1', [uid]);
      if (rows.length === 0) {
        await dbConfig.query(
          'INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved) VALUES ($1, $2, $3, true, $4)',
          [uid, name, phone, approved]
        );
      } else {
        await dbConfig.query('UPDATE retailers SET is_active = true WHERE retailer_id = $1', [rows[0].retailer_id]);
      }
    };
    await ensureRetailer(syntheticIds.retailer.user_id, 'Synth Retail Shop', '0911000901', true);
    await ensureRetailer(syntheticIds.unverified.user_id, 'Synth Unverified Shop', '0911000902', false);
    await ensureRetailer(syntheticIds.sinkUser.user_id, 'Synth Sink Shop', '0911000903', true);
  });

  beforeEach(async () => {
    await assertDisposableDatabase(dbConfig, { context: 'PostgreSQL integration beforeEach()' });
    sentEmails = [];
    emailService.setEmailTransportForTests(async (msg) => {
      sentEmails.push(msg);
      return { id: `pg-mock-msg-${sentEmails.length}` };
    });

    await dbConfig.query('DELETE FROM account_security_tokens');
    await dbConfig.query(
      `UPDATE users
       SET password = $1,
           is_active = true,
           must_change_password = false,
           token_version = 1,
           email_verified = CASE WHEN user_id = $2 THEN false ELSE true END,
           email_verified_at = CASE WHEN user_id = $2 THEN NULL ELSE NOW() END
       WHERE user_id = ANY($3::int[])`,
      [
        baselineHash,
        syntheticIds.unverified.user_id,
        Object.values(syntheticIds).map((u) => u.user_id),
      ]
    );
  });

  after(async () => {
    emailService.setEmailTransportForTests(null);
    if (origUserOneSnapshot) {
      await dbConfig.query(
        `UPDATE users
         SET username = $2,
             email = $3,
             password = $4,
             full_name = $5,
             role = $6,
             is_active = $7,
             email_verified = $8,
             email_verified_at = $9,
             must_change_password = $10,
             token_version = $11
         WHERE user_id = $1`,
        [
          origUserOneSnapshot.user_id,
          origUserOneSnapshot.username,
          origUserOneSnapshot.email,
          origUserOneSnapshot.password,
          origUserOneSnapshot.full_name,
          origUserOneSnapshot.role,
          origUserOneSnapshot.is_active,
          origUserOneSnapshot.email_verified,
          origUserOneSnapshot.email_verified_at,
          origUserOneSnapshot.must_change_password,
          origUserOneSnapshot.token_version,
        ]
      ).catch(() => {});
    }
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await dbConfig.pool.end().catch(() => {});
  });

  test('1. Admin-managed 6-digit code stores SHA-256 hash in PostgreSQL, enforces 20m TTL, rotates token_version, invalidates JWT, and rejects reuse/concurrent reset', async () => {
    const oldJwt = jwt.sign(
      { userId: syntheticIds.retailer.user_id, role: 'retailer', tv: 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const ownerJwt = jwt.sign(
      { userId: syntheticIds.owner.user_id, role: 'admin', tv: 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const recRes = await fetch(`${baseUrl}/api/auth/users/${syntheticIds.retailer.user_id}/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerJwt}` },
      body: JSON.stringify({ reason: 'PG integration reset code' }),
    });
    assert.equal(recRes.status, 200);
    assert.equal(sentEmails.length, 0, 'Password reset must NOT send Resend emails');
    const recJson = await recRes.json();
    const resetCode = recJson.data.reset_code;
    assert.match(resetCode, /^\d{6}$/);

    // Check PostgreSQL stores ONLY SHA-256 hash and TTL ~20 min
    const { rows: tokRows } = await dbConfig.query(
      `SELECT token_id, token_hash, used_at, requested_ip, EXTRACT(EPOCH FROM (expires_at - created_at))/60 AS ttl_mins
       FROM account_security_tokens
       WHERE user_id = $1 AND token_type = 'password_reset'`,
      [syntheticIds.retailer.user_id]
    );
    assert.equal(tokRows.length, 1);
    assert.notEqual(tokRows[0].token_hash, resetCode);
    assert.equal(tokRows[0].token_hash, authService.hashResetCode('synth_retailer@example.test', resetCode));
    assert.match(String(tokRows[0].requested_ip || ''), /^admin_recovery:/);
    assert.ok(Number(tokRows[0].ttl_mins) >= 19 && Number(tokRows[0].ttl_mins) <= 21);

    // Wrong 6-digit code fails
    const badCodeRes = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'synth_retailer@example.test', code: '000000' }),
    });
    assert.equal(badCodeRes.status, 400);

    // Concurrent reset requests: PostgreSQL FOR UPDATE OF t, u allows strictly 1 success
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'synth_retailer@example.test', code: resetCode, new_password: 'NewPgPassword9', confirm_password: 'NewPgPassword9' }),
      }),
      fetch(`${baseUrl}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'synth_retailer@example.test', code: resetCode, new_password: 'NewPgPassword9', confirm_password: 'NewPgPassword9' }),
      }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 400]);

    // Prior JWT invalidated via PostgreSQL token_version increment
    const meOld = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${oldJwt}` } });
    assert.equal(meOld.status, 401);

    // Code cannot be reused
    const codeReuse = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'synth_retailer@example.test', code: resetCode, new_password: 'AnotherPass9' }),
    });
    assert.equal(codeReuse.status, 400);
  });

  test('2. Email verification preserved + expiry, code replacement invalidation & 5-attempt lockout in PostgreSQL', async () => {
    // Public forgot-password is disabled (410) without touching DB or Resend
    await assert.rejects(
      () => authService.requestPasswordReset({ email: 'synth_unverified@example.test', requestIp: '127.0.0.1' }),
      (e) => e.status === 410 && e.code === 'SELF_SERVICE_RESET_DISABLED'
    );
    assert.equal(sentEmails.length, 0);

    // Resend email verification link STILL works -> verify token in PostgreSQL
    await authService.resendVerificationEmail({ email: 'synth_unverified@example.test', requestIp: '127.0.0.1' });
    assert.equal(sentEmails.length, 1);
    const verTok = extractVerifyToken(sentEmails[0]);
    await authService.verifyEmailToken({ token: verTok, requestIp: '127.0.0.1' });

    // Admin generates code -> backdated expiry rejected in PostgreSQL
    const firstRec = await authService.initiatePrivilegedRecovery(syntheticIds.unverified.user_id, { reason: 'First code' }, syntheticIds.owner.user_id);
    const expCode = firstRec.reset_code;
    await dbConfig.query(
      `UPDATE account_security_tokens SET expires_at = NOW() - INTERVAL '1 minute' WHERE user_id = $1 AND used_at IS NULL`,
      [syntheticIds.unverified.user_id]
    );
    await assert.rejects(() => authService.verifyPasswordResetToken({ email: 'synth_unverified@example.test', code: expCode }), /invalid or has expired/i);

    // Regenerating a fresh code invalidates prior unused code, and 5 failed attempts trigger RATE_LIMITED lockout
    const freshRec = await authService.initiatePrivilegedRecovery(syntheticIds.unverified.user_id, { reason: 'Fresh code' }, syntheticIds.owner.user_id);
    const freshCode = freshRec.reset_code;
    await assert.rejects(() => authService.verifyPasswordResetToken({ email: 'synth_unverified@example.test', code: expCode }));
    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => authService.verifyPasswordResetToken({ email: 'synth_unverified@example.test', code: '999999' }));
    }
    await assert.rejects(() => authService.verifyPasswordResetToken({ email: 'synth_unverified@example.test', code: freshCode }), (e) => e.code === 'RATE_LIMITED');
  });

  test('3. Self-service disabled for all roles, Owner/Admin recovery hierarchy, Owner CLI, and audit_log immutability in PostgreSQL', async () => {
    for (const privEmail of ['admin@wube.com', 'synth_mgr@example.test', 'synth_staff@example.test', 'synth_driver@example.test']) {
      await assert.rejects(
        () => authService.requestPasswordReset({ email: privEmail, requestIp: '127.0.0.1' }),
        (e) => e.status === 410 && e.code === 'SELF_SERVICE_RESET_DISABLED'
      );
    }
    assert.equal(sentEmails.length, 0);

    // Peer admin can initiate 6-digit recovery for Staff/Manager/Driver, CANNOT recover Owner
    const peerJwt = jwt.sign({ userId: syntheticIds.admin2.user_id, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const staffRec = await fetch(`${baseUrl}/api/auth/users/${syntheticIds.staff.user_id}/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${peerJwt}` },
      body: JSON.stringify({ reason: 'PG integration staff recovery' }),
    });
    assert.equal(staffRec.status, 200);
    const staffJson = await staffRec.json();
    assert.match(staffJson.data.reset_code, /^\d{6}$/);

    const peerOnOwner = await fetch(`${baseUrl}/api/auth/users/${syntheticIds.owner.user_id}/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${peerJwt}` },
      body: JSON.stringify({}),
    });
    assert.equal(peerOnOwner.status, 403);

    // Owner CLI strict checks against real PostgreSQL
    await runOwnerRecovery({ targetEmail: 'admin@wube.com', logFn: () => {} });
    await assert.rejects(() => runOwnerRecovery({ targetEmail: 'missing@example.test', logFn: () => {} }), /No account/i);

    // Confirm audit_log recorded events without plaintext reset codes and remains immutable
    const { rows: auditRows } = await dbConfig.query(
      `SELECT action, details FROM audit_log WHERE action IN ('PRIVILEGED_RECOVERY_INITIATED', 'PRIVILEGED_RECOVERY_DENIED')`
    );
    assert.ok(auditRows.length >= 3);
    assert.ok(!JSON.stringify(auditRows).includes(staffJson.data.reset_code));
    await assert.rejects(() => dbConfig.query('DELETE FROM audit_log WHERE id = (SELECT MAX(id) FROM audit_log)'), /cannot be modified or deleted/i);
  });

  test('4. Public forgot-password returns HTTP 410 SELF_SERVICE_RESET_DISABLED with zero Resend calls or tokens in PostgreSQL', async () => {
    const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'synth_retailer@example.test' }),
    });
    assert.equal(res.status, 410);
    const json = await res.json();
    assert.equal(json.code, 'SELF_SERVICE_RESET_DISABLED');
    assert.equal(sentEmails.length, 0);

    const { rows } = await dbConfig.query(
      `SELECT COUNT(*)::int AS active_cnt FROM account_security_tokens WHERE user_id = $1 AND used_at IS NULL`,
      [syntheticIds.retailer.user_id]
    );
    assert.equal(rows[0].active_cnt, 0);
  });

  test('5. Live end-to-end Admin-managed 6-digit code lifecycle in PostgreSQL (wube_status_tmp) without Resend', async () => {
    emailService.setEmailTransportForTests(null);
    const ownerJwt = jwt.sign(
      { userId: syntheticIds.owner.user_id, role: 'admin', tv: 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const initRes = await fetch(`${baseUrl}/api/auth/users/${syntheticIds.sinkUser.user_id}/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerJwt}` },
      body: JSON.stringify({ reason: 'End-to-end PostgreSQL admin reset code check' }),
    });
    assert.equal(initRes.status, 200);
    const initJson = await initRes.json();
    assert.equal(initJson.success, true);
    const resetCode = initJson.data.reset_code;
    assert.match(resetCode, /^\d{6}$/);

    const { rows } = await dbConfig.query(
      `SELECT COUNT(*)::int AS cnt FROM account_security_tokens WHERE user_id = $1 AND token_type = 'password_reset' AND used_at IS NULL`,
      [syntheticIds.sinkUser.user_id]
    );
    assert.equal(rows[0].cnt, 1);

    const verRes = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'delivered@resend.dev', code: resetCode }),
    });
    assert.equal(verRes.status, 200);

    const finishRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'delivered@resend.dev',
        code: resetCode,
        new_password: 'PgAdminManaged99',
        confirm_password: 'PgAdminManaged99',
      }),
    });
    assert.equal(finishRes.status, 200);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'delivered@resend.dev', password: 'PgAdminManaged99' }),
    });
    assert.equal(loginRes.status, 200);
  });
});
