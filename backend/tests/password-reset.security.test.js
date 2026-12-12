'use strict';

/**
 * Isolated Password Reset & Account Recovery Security Test Suite
 * --------------------------------------------------------------------------
 * Runs 100% against an in-memory mocked PostgreSQL store & mocked email
 * transport — zero reads/writes to wube_db or wube_db_test.
 */

const path = require('path');
const crypto = require('crypto');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-isolated-jwt-secret-key-2026';
process.env.APP_BASE_URL = 'http://localhost:5174';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const dbConfig = require('../conf/db.config');
const emailService = require('../services/email.service');
const authService = require('../services/auth.service');
const { runOwnerRecovery } = require('../scripts/initiate-owner-recovery');
const { APPROVED_DISPOSABLE_DBS, PROTECTED_DATABASES, assertDisposableDatabase } = require('./helpers/testDbGuard');
const app = require('../server');

function createInMemoryStore() {
  const store = {
    nextUserId: 100,
    nextRetailerId: 100,
    nextTokenId: 1,
    users: [],
    retailers: [],
    tokens: [],
    auditLog: [],
  };

  function handleQuery(sql, params = []) {
    const q = String(sql).replace(/\s+/g, ' ').trim();

    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(q)) {
      return { rows: [], rowCount: 0 };
    }

    // register duplicate email / username / phone & insert mocks
    if (q.startsWith('SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1 AND user_id <> $2 LIMIT 1')) {
      const em = String(params[0] || '').trim().toLowerCase();
      const excl = Number(params[1]);
      const found = store.users.find((u) => u.email.trim().toLowerCase() === em && u.user_id !== excl);
      return { rows: found ? [{ user_id: found.user_id }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT user_id FROM users WHERE LOWER(TRIM(email)) = $1 LIMIT 1')) {
      const em = String(params[0] || '').trim().toLowerCase();
      const found = store.users.find((u) => u.email.trim().toLowerCase() === em);
      return { rows: found ? [{ user_id: found.user_id }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT user_id FROM users WHERE LOWER(TRIM(username)) = $1 LIMIT 1')) {
      const un = String(params[0] || '').trim().toLowerCase();
      const found = store.users.find((u) => u.username.trim().toLowerCase() === un);
      return { rows: found ? [{ user_id: found.user_id }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT user_id FROM users WHERE phone = ANY($1::text[]) LIMIT 1')) {
      const variants = params[0] || [];
      const found = store.users.find((u) => u.phone && variants.includes(u.phone));
      return { rows: found ? [{ user_id: found.user_id }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT retailer_id FROM retailers WHERE phone = ANY($1::text[]) LIMIT 1')) {
      const variants = params[0] || [];
      const found = store.retailers.find((r) => r.phone && variants.includes(r.phone));
      return { rows: found ? [{ retailer_id: found.retailer_id }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO users')) {
      const [username, email, passwordHash, fullName, role, phone, mustChange] = params;
      const uid = store.nextUserId++;
      const created = {
        user_id: uid,
        username,
        email,
        password: passwordHash,
        full_name: fullName,
        role,
        phone,
        is_active: true,
        email_verified: false,
        must_change_password: Boolean(mustChange),
        token_version: 1,
        created_at: new Date(),
      };
      store.users.push(created);
      return { rows: [{ ...created }], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO retailers')) {
      const [uid, businessName, phone] = params;
      const rid = store.nextRetailerId++;
      store.retailers.push({
        retailer_id: rid,
        user_id: uid,
        business_name: businessName,
        phone,
        is_approved: false,
        is_active: true,
      });
      return { rows: [], rowCount: 1 };
    }

    // auth.middleware authenticate() reload query
    if (q.includes('FROM users WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const u = store.users.find((x) => x.user_id === uid);
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }

    // auth.middleware retailer active check
    if (q.startsWith('SELECT retailer_id, is_active FROM retailers WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const r = store.retailers.find((x) => x.user_id === uid);
      return { rows: r ? [{ retailer_id: r.retailer_id, is_active: r.is_active }] : [], rowCount: r ? 1 : 0 };
    }

    // login lookup
    if (q.includes('WHERE LOWER(email) = $1 OR LOWER(username) = $1')) {
      const id = String(params[0] || '').toLowerCase();
      const u = store.users.find(
        (x) => x.email.toLowerCase() === id || x.username.toLowerCase() === id
      );
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }

    // forgot-password / initiate-recovery eligibility lookup
    if (q.includes('FROM users u LEFT JOIN retailers r ON r.user_id = u.user_id WHERE LOWER(TRIM(u.email)) = $1')) {
      const em = String(params[0] || '').trim().toLowerCase();
      const u = store.users.find((x) => x.email.trim().toLowerCase() === em);
      if (!u) return { rows: [], rowCount: 0 };
      const ret = store.retailers.find((r) => r.user_id === u.user_id);
      return {
        rows: [
          {
            user_id: u.user_id,
            username: u.username,
            email: u.email,
            full_name: u.full_name,
            role: u.role,
            is_active: u.is_active,
            email_verified: u.email_verified,
            retailer_is_active: ret ? ret.is_active : null,
          },
        ],
        rowCount: 1,
      };
    }
    if (q.includes('FROM users u LEFT JOIN retailers r ON r.user_id = u.user_id WHERE u.user_id = $1')) {
      const uid = Number(params[0]);
      const u = store.users.find((x) => x.user_id === uid);
      if (!u) return { rows: [], rowCount: 0 };
      const ret = store.retailers.find((r) => r.user_id === u.user_id);
      return {
        rows: [
          {
            user_id: u.user_id,
            username: u.username,
            email: u.email,
            full_name: u.full_name,
            role: u.role,
            is_active: u.is_active,
            email_verified: u.email_verified,
            retailer_is_active: ret ? ret.is_active : null,
          },
        ],
        rowCount: 1,
      };
    }

    // schema check for email_verified column
    if (q.includes('FROM information_schema.columns') && q.includes("column_name = 'email_verified'")) {
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    }

    // revoke unused tokens (password_reset, email_verification, or any pending for user)
    if (
      q.startsWith("UPDATE account_security_tokens SET used_at = NOW() WHERE user_id = $1 AND token_type = 'password_reset' AND used_at IS NULL") ||
      q.startsWith("UPDATE account_security_tokens SET used_at = NOW() WHERE user_id = $1 AND token_type = 'email_verification' AND used_at IS NULL") ||
      q.startsWith('UPDATE account_security_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL')
    ) {
      const uid = Number(params[0]);
      const filterType = q.includes("token_type = 'password_reset'")
        ? 'password_reset'
        : q.includes("token_type = 'email_verification'")
          ? 'email_verification'
          : null;
      let count = 0;
      for (const t of store.tokens) {
        if (t.user_id === uid && (!filterType || t.token_type === filterType) && !t.used_at) {
          t.used_at = new Date();
          count++;
        }
      }
      return { rows: [], rowCount: count };
    }
    if (q.startsWith("UPDATE account_security_tokens SET used_at = NOW() WHERE LOWER(TRIM(target_email)) = $1")) {
      const em = String(params[0] || '').trim().toLowerCase();
      for (const t of store.tokens) {
        if (String(t.target_email || '').trim().toLowerCase() === em && t.token_type === 'password_reset' && !t.used_at) {
          t.used_at = new Date();
        }
      }
      return { rows: [], rowCount: 1 };
    }

    // revoke failed email token
    if (q.startsWith('UPDATE account_security_tokens SET used_at = NOW() WHERE token_id = $1 AND used_at IS NULL')) {
      const tid = Number(params[0]);
      const t = store.tokens.find((x) => x.token_id === tid && !x.used_at);
      if (t) t.used_at = new Date();
      return { rows: [], rowCount: t ? 1 : 0 };
    }

    // insert hashed token (password_reset or email_verification)
    if (q.startsWith('INSERT INTO account_security_tokens')) {
      const tokenType = q.includes("'email_verification'") ? 'email_verification' : 'password_reset';
      const [uid, tokenHash, targetEmail, ttlMin, reqIp] = params;
      const tokenId = store.nextTokenId++;
      store.tokens.push({
        token_id: tokenId,
        user_id: uid,
        token_type: tokenType,
        token_hash: tokenHash,
        target_email: targetEmail,
        expires_at: new Date(Date.now() + Number(ttlMin) * 60 * 1000),
        used_at: null,
        requested_ip: reqIp,
        created_at: new Date(),
      });
      return { rows: [{ token_id: tokenId }], rowCount: 1 };
    }

    // token verify & reset/verify-email lock query
    if (q.includes('FROM account_security_tokens t JOIN users u ON u.user_id = t.user_id')) {
      const hash = params[0];
      const expectedType = q.includes("t.token_type = 'email_verification'") ? 'email_verification' : 'password_reset';
      const t = store.tokens.find((x) => x.token_hash === hash && x.token_type === expectedType);
      if (!t) return { rows: [], rowCount: 0 };
      const u = store.users.find((x) => x.user_id === t.user_id);
      if (!u) return { rows: [], rowCount: 0 };
      const ret = store.retailers.find((r) => r.user_id === u.user_id);
      return {
        rows: [
          {
            token_id: t.token_id,
            user_id: t.user_id,
            target_email: t.target_email,
            email: u.email,
            expires_at: t.expires_at,
            used_at: t.used_at,
            requested_ip: t.requested_ip || null,
            role: u.role,
            is_active: u.is_active,
            email_verified: u.email_verified,
            retailer_is_active: ret ? ret.is_active : null,
          },
        ],
        rowCount: 1,
      };
    }

    // mark email_verified = true after verify-email
    if (q.startsWith('UPDATE users SET email_verified = true, email_verified_at = NOW() WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const u = store.users.find((x) => x.user_id === uid);
      if (!u) return { rows: [], rowCount: 0 };
      u.email_verified = true;
      u.email_verified_at = new Date();
      return { rows: [], rowCount: 1 };
    }

    // update user password on reset
    if (q.startsWith('UPDATE users SET password = $2, must_change_password = false, password_changed_at = NOW(), token_version = COALESCE(token_version, 1) + 1 WHERE user_id = $1')) {
      const [uid, newHash] = params;
      const u = store.users.find((x) => x.user_id === Number(uid));
      if (!u) return { rows: [], rowCount: 0 };
      u.password = newHash;
      u.must_change_password = false;
      u.password_changed_at = new Date();
      u.token_version = (u.token_version || 1) + 1;
      return { rows: [], rowCount: 1 };
    }

    // audit_log insert
    if (q.startsWith('INSERT INTO audit_log')) {
      const litMatch = q.match(/VALUES\s*\([^,]+,\s*'([^']+)'/i);
      const parsedAction = litMatch ? litMatch[1] : (params[1] || 'EVENT');
      store.auditLog.push({
        user_id: params[0],
        action: parsedAction,
        raw_params: params,
      });
      return { rows: [], rowCount: 1 };
    }

    // admin getProfile
    if (q.includes('FROM users u WHERE u.user_id = $1')) {
      const u = store.users.find((x) => x.user_id === Number(params[0]));
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }

    // admin updateUser lookups/updates (tested for admin-assisted recovery)
    if (q.startsWith('SELECT user_id, username, email, role, is_active, COALESCE(email_verified, false) AS email_verified FROM users WHERE LOWER(TRIM(email)) = $1')) {
      const em = String(params[0] || '').trim().toLowerCase();
      const rows = store.users
        .filter((x) => String(x.email || '').trim().toLowerCase() === em)
        .map((u) => ({ ...u }));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT user_id, username, email, role, is_active, COALESCE(email_verified, false) AS email_verified FROM users WHERE (user_id = 1')) {
      const rows = store.users
        .filter((x) => (x.user_id === 1 || String(x.email || '').trim().toLowerCase() === 'admin@wube.com') && x.role === 'admin')
        .map((u) => ({ ...u }));
      return { rows, rowCount: rows.length };
    }
    if (q.startsWith('SELECT user_id, username, email, role, is_active FROM users WHERE user_id = $1')) {
      const u = store.users.find((x) => x.user_id === Number(params[0]));
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith('SELECT user_id, username, email, full_name, role, phone, is_active FROM users WHERE user_id = $1')) {
      const u = store.users.find((x) => x.user_id === Number(params[0]));
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith('UPDATE users SET email = $2') && q.includes('WHERE user_id = $1')) {
      const [uid, newEmail] = params;
      const u = store.users.find((x) => x.user_id === Number(uid));
      if (!u) return { rows: [], rowCount: 0 };
      u.email = newEmail;
      u.email_verified = false;
      u.email_verified_at = null;
      return { rows: [{ ...u }], rowCount: 1 };
    }
    if (q.startsWith('UPDATE users SET') && q.includes('WHERE user_id = $')) {
      const uid = Number(params[params.length - 1]);
      const u = store.users.find((x) => x.user_id === uid);
      if (!u) return { rows: [], rowCount: 0 };
      // Support admin temp password reset check
      const hashParam = params.find((p) => typeof p === 'string' && p.startsWith('$2'));
      if (hashParam) {
        u.password = hashParam;
        u.must_change_password = true;
        u.password_changed_at = new Date();
        u.token_version = (u.token_version || 1) + 1;
      }
      return { rows: [{ ...u }], rowCount: 1 };
    }

    throw new Error(`Unexpected SQL in isolated mock store: ${q}`);
  }

  return { store, handleQuery };
}

describe('Wube Beverage — Forgot & Reset Password Security Suite (Isolated)', () => {
  let server;
  let baseUrl;
  let mockStore;
  let sentEmails;
  let originalPasswordHash;
  let queryMock;
  let clientMock;

  before(async () => {
    originalPasswordHash = await bcrypt.hash('OriginalPass1!', 10);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    const created = createInMemoryStore();
    mockStore = created.store;
    sentEmails = [];

    mockStore.users = [
      { user_id: 1, username: 'admin', email: 'admin@wube.com', full_name: 'Owner Admin', role: 'admin', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000001' },
      { user_id: 2, username: 'mgr', email: 'manager@wube.com', full_name: 'Ops Manager', role: 'manager', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000002' },
      { user_id: 3, username: 'stf', email: 'staff@wube.com', full_name: 'Counter Staff', role: 'staff', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000003' },
      { user_id: 4, username: 'ret', email: 'retailer@wube.com', full_name: 'Active Retailer', role: 'retailer', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000004' },
      { user_id: 5, username: 'drv', email: 'driver@wube.com', full_name: 'Company Driver', role: 'driver', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000005' },
      { user_id: 6, username: 'disabled', email: 'disabled@wube.com', full_name: 'Disabled User', role: 'staff', is_active: false, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000006' },
      { user_id: 7, username: 'suspret', email: 'suspended.retailer@wube.com', full_name: 'Suspended Retailer', role: 'retailer', is_active: true, email_verified: true, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000007' },
      { user_id: 8, username: 'unver', email: 'unverified@wube.com', full_name: 'Unverified Employee', role: 'staff', is_active: true, email_verified: false, password: originalPasswordHash, token_version: 1, must_change_password: false, phone: '0911000008' },
    ];
    mockStore.retailers = [
      { retailer_id: 10, user_id: 4, is_active: true },
      { retailer_id: 11, user_id: 7, is_active: false },
    ];

    queryMock?.mock.restore();
    clientMock?.mock.restore();

    let activeTx = Promise.resolve();
    queryMock = mock.method(dbConfig, 'query', async (sql, params) => created.handleQuery(sql, params));
    clientMock = mock.method(dbConfig, 'getClient', async () => {
      let txHeld = false;
      let releaseTx = null;
      return {
        query: async (sql, params) => {
          const q = String(sql).replace(/\s+/g, ' ').trim();
          if (/^BEGIN$/i.test(q) && !txHeld) {
            const prev = activeTx;
            activeTx = new Promise((r) => { releaseTx = r; });
            await prev;
            txHeld = true;
          }
          const res = created.handleQuery(sql, params);
          if (/^(COMMIT|ROLLBACK)$/i.test(q) && txHeld) {
            txHeld = false;
            releaseTx?.();
            releaseTx = null;
          }
          return res;
        },
        release: () => {
          if (txHeld) {
            txHeld = false;
            releaseTx?.();
            releaseTx = null;
          }
        },
      };
    });

    emailService.setEmailTransportForTests(async (msg) => {
      sentEmails.push(msg);
      return { id: `mock-msg-${sentEmails.length}` };
    });
  });

  after(async () => {
    queryMock?.mock.restore();
    clientMock?.mock.restore();
    emailService.setEmailTransportForTests(null);
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await dbConfig.pool.end().catch(() => {});
  });

  function extractTokenFromEmail(emailMsg) {
    const m = emailMsg.text.match(/\/reset-password\?token=([a-f0-9]+)/i);
    assert.ok(m, 'Reset email must include /reset-password?token=...');
    return m[1];
  }

  function extractVerifyTokenFromEmail(emailMsg) {
    const m = emailMsg.text.match(/\/verify-email\?token=([a-f0-9]+)/i);
    assert.ok(m, 'Verification email must include /verify-email?token=...');
    return m[1];
  }

  function extractCodeFromEmail(emailMsg) {
    const m = emailMsg.text.match(/verification code on the Reset Password page:\s*(\d{6})/i);
    assert.ok(m, 'Reset email must include 6-digit verification code');
    return m[1];
  }

  test('1. Supports Admin-managed 6-digit reset code generation, SHA-256 hash storage (never plaintext), single-use, bcrypt hashing, and prior JWT invalidation', async () => {
    // Issue existing session JWT for active retailer (#4) before reset and confirm it works pre-reset
    const oldToken = jwt.sign({ userId: 4, role: 'retailer', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const preResetMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    assert.equal(preResetMe.status, 200);

    const adminJwt = jwt.sign({ userId: 1, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const reqRes = await fetch(`${baseUrl}/api/auth/users/4/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({ reason: 'User verified identity at support desk' }),
    });
    const reqJson = await reqRes.json();
    assert.equal(reqRes.status, 200);
    assert.equal(reqJson.success, true);
    assert.equal(sentEmails.length, 0, 'Password reset must NOT send emails through Resend');
    assert.equal(reqJson.data.target_user_id, 4);
    assert.equal(reqJson.data.target_email, 'retailer@wube.com');
    assert.equal(reqJson.data.expires_in_minutes, 20);

    const resetCode = reqJson.data.reset_code;
    assert.match(resetCode, /^\d{6}$/);

    // Code hash stored in DB must be SHA-256 only, NEVER plaintext
    assert.equal(mockStore.tokens.length, 1);
    assert.notEqual(mockStore.tokens[0].token_hash, resetCode);
    assert.equal(mockStore.tokens[0].token_hash, authService.hashResetCode('retailer@wube.com', resetCode));
    assert.match(String(mockStore.tokens[0].requested_ip || ''), /^admin_recovery:1/);

    // Audit log & HTTP payload must NEVER log plaintext code or password
    assert.ok(!JSON.stringify(mockStore.auditLog).includes(resetCode));

    // Verify endpoint accepts valid email (trimmed/case-insensitive) + 6-digit code
    const verRes = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: '  RETAILER@WUBE.COM  ', code: resetCode }),
    });
    assert.equal(verRes.status, 200);
    assert.equal((await verRes.json()).data.valid, true);

    // Reset password cleanly using the 6-digit code
    const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: '  RETAILER@WUBE.COM  ',
        code: resetCode,
        new_password: 'NewStrongPass99',
        confirm_password: 'NewStrongPass99',
      }),
    });
    assert.equal(resetRes.status, 200);
    const resetJson = await resetRes.json();
    assert.equal(resetJson.message, 'Your password has been reset successfully. You can now sign in.');

    // Verify bcrypt cost 12 hash saved & new login works
    const updatedUser = mockStore.users.find((u) => u.user_id === 4);
    assert.ok(updatedUser.password.startsWith('$2b$12$'));
    assert.equal(await bcrypt.compare('NewStrongPass99', updatedUser.password), true);
    assert.equal(updatedUser.token_version, 2);

    // Verify old JWT was revoked by token_version rotation
    const meOldRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${oldToken}` },
    });
    assert.equal(meOldRes.status, 401);

    // Verify code cannot be reused
    const reuseRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'retailer@wube.com',
        code: resetCode,
        new_password: 'AnotherPass88',
        confirm_password: 'AnotherPass88',
      }),
    });
    assert.equal(reuseRes.status, 400);
    assert.equal((await reuseRes.json()).code, 'INVALID_OR_EXPIRED_TOKEN');

    // Old password must NO LONGER work
    const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'retailer@wube.com', password: 'OriginalPass1!' }),
    });
    assert.equal(oldLoginRes.status, 401);

    // Existing login endpoint works with new password
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'retailer@wube.com', password: 'NewStrongPass99' }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = await loginRes.json();
    assert.ok(loginJson.data.token);
  });

  test('2. Self-service forgot-password & link tokens are disabled (410), plus invalid email & SQLi protection', async () => {
    for (const em of ['retailer@wube.com', 'nobody@wube.com', 'admin@wube.com']) {
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: em }),
      });
      assert.equal(res.status, 410);
      const body = await res.json();
      assert.equal(body.code, 'SELF_SERVICE_RESET_DISABLED');
      assert.equal(body.message, 'Self-service email password reset is disabled. Please contact your administrator to reset your password.');
    }
    assert.equal(sentEmails.length, 0);
    assert.equal(mockStore.tokens.length, 0);

    // Email-link token resets are also discontinued (410)
    const linkVerifyRes = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: '0'.repeat(64) }),
    });
    assert.equal(linkVerifyRes.status, 410);
    assert.equal((await linkVerifyRes.json()).code, 'SELF_SERVICE_RESET_DISABLED');

    const linkResetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: 'a'.repeat(64),
        new_password: 'NewStrongPass99',
        confirm_password: 'NewStrongPass99',
      }),
    });
    assert.equal(linkResetRes.status, 410);

    // Invalid email format rejected on forgot-password
    const badRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badRes.status, 400);

    // SQL injection payload rejected safely
    const sqliRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: "admin@wube.com' OR 1=1 --",
        code: '123456',
        new_password: 'NewStrongPass99',
        confirm_password: 'NewStrongPass99',
      }),
    });
    assert.equal(sqliRes.status, 400);
  });

  test('3. Rejects expired code, wrong code, password mismatch, and invalidates prior pending code when regenerating', async () => {
    // First admin reset code
    const r1 = await authService.initiatePrivilegedRecovery(4, { reason: 'First code' }, 1);
    const firstCode = r1.reset_code;

    // Second admin reset code must invalidate first code immediately
    const r2 = await authService.initiatePrivilegedRecovery(4, { reason: 'Regenerated code' }, 1);
    const secondCode = r2.reset_code;
    assert.match(firstCode, /^\d{6}$/);
    assert.match(secondCode, /^\d{6}$/);

    await assert.rejects(
      () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: firstCode }),
      (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    // Password mismatch rejected before consuming active secondCode
    const mismatchRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'retailer@wube.com',
        code: secondCode,
        new_password: 'ValidPass123',
        confirm_password: 'DifferentPass123',
      }),
    });
    assert.equal(mismatchRes.status, 400);

    // Second code still valid before expiry
    const verOk = await authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: secondCode });
    assert.equal(verOk.valid, true);

    // Expire active code manually
    for (const t of mockStore.tokens) {
      if (!t.used_at) t.expires_at = new Date(Date.now() - 60 * 1000);
    }
    const expRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'retailer@wube.com',
        code: secondCode,
        new_password: 'ValidPass123',
        confirm_password: 'ValidPass123',
      }),
    });
    assert.equal(expRes.status, 400);
    assert.equal((await expRes.json()).code, 'INVALID_OR_EXPIRED_TOKEN');

    // Non-matching code rejected
    const garbageRes = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'retailer@wube.com', code: '999999' }),
    });
    assert.equal(garbageRes.status, 400);
  });

  test('4. Blocks public self-service for all roles and enforces Owner/Admin 6-digit reset-code hierarchy without sending emails', async () => {
    // Public self-service disabled (410) for all roles with 0 emails sent & 0 tokens created
    for (const privEmail of ['admin@wube.com', 'manager@wube.com', 'staff@wube.com', 'driver@wube.com', 'retailer@wube.com']) {
      await assert.rejects(
        () => authService.requestPasswordReset({ email: privEmail, requestIp: '127.0.0.1' }),
        (err) => err.status === 410 && err.code === 'SELF_SERVICE_RESET_DISABLED'
      );
    }
    assert.equal(sentEmails.length, 0);
    assert.equal(mockStore.tokens.length, 0);

    // Non-admin roles (Staff, Driver, Manager, Retailer) CANNOT initiate admin password reset (403)
    for (const userIdx of [1, 2, 3, 4]) { // manager #2, staff #3, retailer #4, driver #5
      const u = mockStore.users[userIdx];
      const tok = jwt.sign({ userId: u.user_id, role: u.role, tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
      const denyRes = await fetch(`${baseUrl}/api/auth/users/3/initiate-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ reason: 'Unauthorized attempt' }),
      });
      assert.equal(denyRes.status, 403);
    }

    // Add peer Admin (#20) to verify Admin can reset Manager/Staff/Driver/Retailer, but NOT Primary Admin (#1)
    mockStore.users.push({
      user_id: 20,
      username: 'peer_admin',
      email: 'admin2@wube.com',
      full_name: 'Secondary Admin',
      role: 'admin',
      is_active: true,
      email_verified: true,
      password: originalPasswordHash,
      token_version: 1,
    });
    const peerAdminJwt = jwt.sign({ userId: 20, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const ownerJwt = jwt.sign({ userId: 1, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });

    // Non-owner Admin cannot initiate recovery for Primary Owner (#1) -> 403 + PRIVILEGED_RECOVERY_DENIED
    const peerOnOwner = await fetch(`${baseUrl}/api/auth/users/1/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${peerAdminJwt}` },
      body: JSON.stringify({ reason: 'Attempted admin takeover' }),
    });
    assert.equal(peerOnOwner.status, 403);
    assert.ok(mockStore.auditLog.some((a) => a.action === 'PRIVILEGED_RECOVERY_DENIED'));

    // Non-owner Admin CAN generate 6-digit codes for Manager (#2), Staff (#3), Retailer (#4), and Driver (#5) without calling Resend
    const targetCodes = {};
    for (const targetId of [2, 3, 4, 5]) {
      const okRec = await fetch(`${baseUrl}/api/auth/users/${targetId}/initiate-recovery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${peerAdminJwt}` },
        body: JSON.stringify({ reason: 'Admin-managed password reset' }),
      });
      assert.equal(okRec.status, 200);
      const okJson = await okRec.json();
      assert.equal(okJson.data.target_user_id, targetId);
      assert.equal(okJson.data.expires_in_minutes, 20);
      assert.match(okJson.data.reset_code, /^\d{6}$/);
      assert.equal('password' in okJson.data, false);
      targetCodes[targetId] = okJson.data.reset_code;
    }
    assert.equal(sentEmails.length, 0);

    // Primary Owner CAN initiate recovery for Admin (#20), and Staff completes reset with 6-digit code (revoking prior Staff session)
    const ownerOnAdmin = await fetch(`${baseUrl}/api/auth/users/20/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerJwt}` },
      body: JSON.stringify({ reason: 'Owner recovery of secondary admin' }),
    });
    assert.equal(ownerOnAdmin.status, 200);
    assert.match((await ownerOnAdmin.json()).data.reset_code, /^\d{6}$/);

    const staffOldJwt = jwt.sign({ userId: 3, role: 'staff', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const staffReset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'staff@wube.com',
        code: targetCodes[3],
        new_password: 'StaffRecovered99',
        confirm_password: 'StaffRecovered99',
      }),
    });
    assert.equal(staffReset.status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staffOldJwt}` } })).status, 401);
    assert.ok(mockStore.auditLog.some((a) => a.action === 'PRIVILEGED_RECOVERY_INITIATED'));
  });

  test('5. Blocks inactive users and suspended retailers from admin reset codes while supporting active unverified-email users', async () => {
    // Disabled user #6 & suspended retailer #7 blocked from admin reset code initiation
    await assert.rejects(
      () => authService.initiatePrivilegedRecovery(6, {}, 1),
      (err) => err.status === 409 && err.code === 'ACCOUNT_INACTIVE'
    );
    await assert.rejects(
      () => authService.initiatePrivilegedRecovery(7, {}, 1),
      (err) => err.status === 409 && err.code === 'ACCOUNT_INACTIVE'
    );

    // Active unverified-email user #8 CAN receive an admin-managed 6-digit reset code & reset password without Resend
    const unvRec = await authService.initiatePrivilegedRecovery(8, { reason: 'Admin verified identity offline' }, 1);
    assert.match(unvRec.reset_code, /^\d{6}$/);
    assert.equal(sentEmails.length, 0);
    await authService.resetPasswordWithToken({
      email: 'unverified@wube.com',
      code: unvRec.reset_code,
      new_password: 'UnverifiedRecovered99',
      requestIp: '127.0.0.1',
    });

    // Admin-assisted temporary password recovery also still works without exposing anything in logs
    const recovery = await authService.updateUser(8, { generate_temporary_password: true }, 1);
    assert.ok(recovery.temporary_password && recovery.temporary_password.length >= 14);
    assert.equal(recovery.must_change_password, true);
  });

  test('6. Password reset works cleanly offline without Resend and sendPasswordResetEmail fails closed (410)', async () => {
    const prevProvider = process.env.EMAIL_PROVIDER;
    const prevResend = process.env.RESEND_API_KEY;
    const prevSmtp = process.env.SMTP_HOST;
    process.env.EMAIL_PROVIDER = '';
    process.env.RESEND_API_KEY = '';
    process.env.SMTP_HOST = '';

    try {
      await assert.rejects(
        () => emailService.sendPasswordResetEmail({
          to: 'retailer@wube.com',
          fullName: 'Active Retailer',
          resetUrl: 'http://localhost:5174/reset-password?token=abc',
          resetCode: '123456',
          expiresInMinutes: 20,
        }),
        (err) => err.status === 410 && err.code === 'SELF_SERVICE_RESET_DISABLED'
      );

      // Admin 6-digit reset-code generation succeeds even with zero email provider configured
      const rec = await authService.initiatePrivilegedRecovery(4, { reason: 'Offline admin reset' }, 1);
      assert.match(rec.reset_code, /^\d{6}$/);
      assert.equal(sentEmails.length, 0);
    } finally {
      if (prevProvider !== undefined) process.env.EMAIL_PROVIDER = prevProvider;
      if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
      if (prevSmtp !== undefined) process.env.SMTP_HOST = prevSmtp;
    }
  });

  test('7. Enforces HTTP rate limiting on reset-password/verify (10/15m) and 5 failed attempts on a 6-digit reset code', async () => {
    const rec = await authService.initiatePrivilegedRecovery(4, { reason: 'Rate limit test' }, 1);
    assert.match(rec.reset_code, /^\d{6}$/);

    // 5 incorrect code attempts trigger brute-force RATE_LIMITED lockout & revoke active code
    for (let i = 0; i < 5; i++) {
      await assert.rejects(
        () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: '000000' }),
        (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
      );
    }
    await assert.rejects(
      () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: rec.reset_code }),
      (err) => err.code === 'RATE_LIMITED'
    );

    // HTTP rate limiter blocks > 10 reset verification attempts per IP/email
    let hit429 = false;
    for (let i = 0; i < 12; i++) {
      const r = await fetch(`${baseUrl}/api/auth/reset-password/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.30.1' },
        body: JSON.stringify({ email: 'rate-limit-check@wube.test', code: '123456' }),
      });
      if (r.status === 429) {
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true);
  });

  test('8. Login validation, public retailer-only signup, duplicate email/username/phone blocks, and admin email-status', async () => {
    // Invalid login rejected
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'retailer@wube.com', password: 'WrongPassword99' }),
    });
    assert.equal(badLogin.status, 401);

    // Public registration rejects privileged roles
    const roleInject = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'bad_role_user',
        email: 'badrole@wube.com',
        password: 'StrongPassword9',
        full_name: 'Bad Role',
        role: 'admin',
      }),
    });
    assert.equal(roleInject.status, 400);

    // Duplicate email rejected with 409 EMAIL_CONFLICT (does not overwrite password/account)
    const dupEmail = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'fresh_ret_1',
        email: 'RETAILER@WUBE.COM',
        password: 'StrongPassword9',
        full_name: 'Dup Email Ret',
      }),
    });
    assert.equal(dupEmail.status, 409);
    assert.equal((await dupEmail.json()).code, 'EMAIL_CONFLICT');

    // Duplicate phone variant (+251911000004 matching 0911000004) rejected with 409 PHONE_CONFLICT
    const dupPhone = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'fresh_ret_2',
        email: 'fresh2@wube.com',
        phone: '+251911000004',
        password: 'StrongPassword9',
        full_name: 'Dup Phone Ret',
      }),
    });
    assert.equal(dupPhone.status, 409);
    assert.equal((await dupPhone.json()).code, 'PHONE_CONFLICT');

    // Clean retailer signup creates pending unapproved retailer account
    const okReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'new_retailer',
        email: 'new.retailer@wube.com',
        phone: '+251911889900',
        password: 'StrongPassword9',
        full_name: 'New Market',
      }),
    });
    assert.equal(okReg.status, 201);
    const regJson = await okReg.json();
    assert.equal(regJson.data.role, 'retailer');
    assert.equal(regJson.data.phone, '0911889900');

    // Admin-only email-status check
    const adminJwt = jwt.sign({ userId: 1, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const staffJwt = jwt.sign({ userId: 3, role: 'staff', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    assert.equal((await fetch(`${baseUrl}/api/auth/email-status`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/auth/email-status`, { headers: { Authorization: `Bearer ${staffJwt}` } })).status, 403);

    const statusRes = await fetch(`${baseUrl}/api/auth/email-status`, {
      headers: { Authorization: `Bearer ${adminJwt}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(typeof statusJson.data.configured, 'boolean');
    assert.equal(typeof statusJson.data.timeout_ms, 'number');
  });

  test('9. User can verify and reset password via 6-digit admin reset code with brute-force throttling', async () => {
    const rec = await authService.initiatePrivilegedRecovery(4, { reason: 'Support desk reset' }, 1);
    assert.equal(sentEmails.length, 0);
    const resetCode = rec.reset_code;
    assert.match(resetCode, /^\d{6}$/);

    // Verify 6-digit admin reset code succeeds
    const ver = await authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: resetCode });
    assert.equal(ver.valid, true);

    // Reset via 6-digit code succeeds & marks token used
    const resetRes = await authService.resetPasswordWithToken({
      email: 'retailer@wube.com',
      code: resetCode,
      new_password: 'CodeResetPass123',
      requestIp: '127.0.0.1',
    });
    assert.match(resetRes.message, /reset successfully/i);

    // Reused code is unusable now
    await assert.rejects(
      () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: resetCode }),
      (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    // 5 invalid 6-digit code attempts trigger brute-force throttle & revoke active code
    const rec2 = await authService.initiatePrivilegedRecovery(4, { reason: 'Second code' }, 1);
    const retCode2 = rec2.reset_code;
    for (let i = 0; i < 5; i++) {
      await assert.rejects(
        () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: '000000' }),
        (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
      );
    }
    await assert.rejects(
      () => authService.verifyPasswordResetToken({ email: 'retailer@wube.com', code: retCode2 }),
      (err) => err.code === 'RATE_LIMITED'
    );
  });

  test('10. Admin email change requires re-verification and never auto-verifies emails', async () => {
    const adminJwt = jwt.sign({ userId: 1, role: 'admin', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const staffJwt = jwt.sign({ userId: 3, role: 'staff', tv: 1 }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });

    // Non-admin blocked (403)
    const staffTry = await fetch(`${baseUrl}/api/auth/users/8/reset-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffJwt}` },
      body: JSON.stringify({ email: 'new8@wube.com' }),
    });
    assert.equal(staffTry.status, 403);

    // Non-owner admin cannot hijack Protected Owner (#1) email (403)
    mockStore.users.push({
      user_id: 20,
      username: 'other_admin',
      email: 'admin2@wube.com',
      full_name: 'Other Admin',
      role: 'admin',
      is_active: true,
      email_verified: true,
      password: originalPasswordHash,
      token_version: 1,
    });
    await assert.rejects(
      () => authService.resetUserEmail(1, { email: 'hijack@wube.com' }, 20),
      (err) => err.status === 403
    );

    // Admin resets Manager (#2) email -> must become email_verified=false until user proves ownership
    const mgrRes = await fetch(`${baseUrl}/api/auth/users/2/reset-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({ email: 'mgr.recovery@wube.com', send_verification_email: true, reason: 'Manager email update' }),
    });
    assert.equal(mgrRes.status, 200);
    const mgrJson = await mgrRes.json();
    assert.equal(mgrJson.verification_email_sent, true);
    const mgrUser = mockStore.users.find((u) => u.user_id === 2);
    assert.equal(mgrUser.email, 'mgr.recovery@wube.com');
    assert.equal(mgrUser.email_verified, false);
    assert.ok(mockStore.auditLog.some((a) => a.action === 'USER_EMAIL_RESET'));

    // Admin-managed 6-digit code STILL works when an active user has a valid email awaiting verification
    const unverifiedRec = await fetch(`${baseUrl}/api/auth/users/2/initiate-recovery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminJwt}` },
      body: JSON.stringify({}),
    });
    assert.equal(unverifiedRec.status, 200);
    assert.match((await unverifiedRec.json()).data.reset_code, /^\d{6}$/);
    assert.equal(sentEmails.length, 1); // only the verification email was sent; recovery did not use Resend

    // Manager opens verification link -> email_verified becomes true
    const verifyTok = extractVerifyTokenFromEmail(sentEmails[0]);
    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: verifyTok }),
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(mockStore.users.find((u) => u.user_id === 2).email_verified, true);
  });

  test('11. Email verification lifecycle: register, valid/invalid/expired/reused/email-changed tokens, and resend rate limit', async () => {
    // 1. Register new retailer -> verification email dispatched (token stored hashed, email_verified stays false)
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'verify_ret',
        email: 'verify.ret@wube.com',
        phone: '+251911770011',
        password: 'StrongPassword9',
        full_name: 'Verify Retail Shop',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    assert.equal(regJson.data.email_verified, false);
    assert.equal(regJson.data.verification_email_sent, true);
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].text, /verify-email\?token=/);
    const regVerifyToken = extractVerifyTokenFromEmail(sentEmails[0]);

    // DB holds only hash of verification token
    const storedVerifyRow = mockStore.tokens.find((t) => t.token_type === 'email_verification' && !t.used_at);
    assert.ok(storedVerifyRow);
    assert.notEqual(storedVerifyRow.token_hash, regVerifyToken);
    assert.equal(storedVerifyRow.token_hash, authService.hashResetToken(regVerifyToken));

    // Public self-service password reset remains disabled even during verification
    await assert.rejects(
      () => authService.requestPasswordReset({ email: 'verify.ret@wube.com', requestIp: '127.0.0.1' }),
      (err) => err.status === 410 && err.code === 'SELF_SERVICE_RESET_DISABLED'
    );
    assert.equal(sentEmails.length, 1); // no password reset sent

    // Invalid token rejected
    const badVer = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: '0'.repeat(64) }),
    });
    assert.equal(badVer.status, 400);

    // Valid token verifies email
    const okVer = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: regVerifyToken }),
    });
    assert.equal(okVer.status, 200);
    assert.equal(mockStore.users.find((u) => u.email === 'verify.ret@wube.com').email_verified, true);
    assert.ok(mockStore.auditLog.some((a) => a.action === 'EMAIL_VERIFIED'));

    // Reused verification token rejected
    const reuseVer = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: regVerifyToken }),
    });
    assert.equal(reuseVer.status, 400);

    // Expired verification token rejected
    await authService.resendVerificationEmail({ email: 'unverified@wube.com', requestIp: '127.0.0.1' });
    const expToken = extractVerifyTokenFromEmail(sentEmails[1]);
    mockStore.tokens[mockStore.tokens.length - 1].expires_at = new Date(Date.now() - 60000);
    await assert.rejects(
      () => authService.verifyEmailToken({ token: expToken }),
      (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    // Email change invalidates old verification token even if unexpired
    await authService.resendVerificationEmail({ email: 'unverified@wube.com', requestIp: '127.0.0.1' });
    const oldEmailTok = extractVerifyTokenFromEmail(sentEmails[2]);
    const emp = mockStore.users.find((u) => u.user_id === 8);
    emp.email = 'changed.emp@wube.com';
    emp.email_verified = false;
    await assert.rejects(
      () => authService.verifyEmailToken({ token: oldEmailTok }),
      (err) => err.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    // Resend verification neutral response & 5/15m HTTP 429 rate limit
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${baseUrl}/api/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nobody.here@wube.com' }),
      });
      assert.equal(r.status, 200);
      assert.match((await r.json()).message, /If an eligible unverified account exists/i);
    }
    const rLimit = await fetch(`${baseUrl}/api/auth/resend-verification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody.here@wube.com' }),
    });
    assert.equal(rLimit.status, 429);
  });

  test('12. Customer, Retailer, Driver & Manager admin-managed 6-digit reset codes and concurrent code consumption', async () => {
    // Customer role admin-managed 6-digit reset
    mockStore.users.push({
      user_id: 21,
      username: 'cust_demo',
      email: 'customer@wube.com',
      full_name: 'Customer Demo',
      role: 'customer',
      is_active: true,
      email_verified: true,
      password: originalPasswordHash,
      token_version: 1,
    });
    const custRec = await authService.initiatePrivilegedRecovery(21, { reason: 'Customer support reset' }, 1);
    const custCode = custRec.reset_code;
    assert.match(custCode, /^\d{6}$/);

    // Concurrent reset consumption: strictly 1 succeeds and 1 fails (never consumed twice)
    const [resA, resB] = await Promise.allSettled([
      authService.resetPasswordWithToken({ email: 'customer@wube.com', code: custCode, new_password: 'CustomerPass123' }),
      authService.resetPasswordWithToken({ email: 'customer@wube.com', code: custCode, new_password: 'CustomerPass123' }),
    ]);
    const fulfilled = [resA, resB].filter((r) => r.status === 'fulfilled');
    const rejected = [resA, resB].filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, 'INVALID_OR_EXPIRED_TOKEN');

    // Driver (#5) recovery initiated by Admin (#1) -> Driver resets password
    const drvRec = await authService.initiatePrivilegedRecovery(5, { reason: 'Driver phone replacement' }, 1);
    await authService.resetPasswordWithToken({ email: 'driver@wube.com', code: drvRec.reset_code, new_password: 'DriverNewPass123' });
    const drvLogin = await authService.login('driver@wube.com', 'DriverNewPass123');
    assert.equal(drvLogin.user.role, 'driver');

    // Manager (#2) recovery initiated by Admin (#1) -> Manager resets password
    const mgrRec = await authService.initiatePrivilegedRecovery(2, { reason: 'Manager lockout' }, 1);
    await authService.resetPasswordWithToken({ email: 'manager@wube.com', code: mgrRec.reset_code, new_password: 'ManagerNewPass123' });
    const mgrLogin = await authService.login('manager@wube.com', 'ManagerNewPass123');
    assert.equal(mgrLogin.user.role, 'manager');
    assert.equal(sentEmails.length, 0);
  });

  test('13. Primary Owner CLI enforces exact Owner checks (wrong email, missing owner, multiple matches, unauthorized target, no secret output)', async () => {
    const cliLogs = [];

    // 1. Valid Owner CLI run works without exposing raw code/password or sending Resend email
    const ok = await runOwnerRecovery({
      targetEmail: 'admin@wube.com',
      queryFn: (sql, p) => dbConfig.query(sql, p),
      logFn: (m) => cliLogs.push(m),
    });
    assert.equal(ok.user_id, 1);
    assert.equal(sentEmails.length, 0);
    assert.ok(!cliLogs.join('\n').match(/\b\d{6}\b/));

    // 2. Explicit wrong email NEVER falls back to user_id=1
    await assert.rejects(
      () =>
        runOwnerRecovery({
          targetEmail: 'wrong-owner@wube.com',
          queryFn: (sql, p) => dbConfig.query(sql, p),
          logFn: () => {},
        }),
      /No account matches/i
    );

    // 3. Unauthorized non-owner account (e.g. staff@wube.com) rejected cleanly
    await assert.rejects(
      () =>
        runOwnerRecovery({
          targetEmail: 'staff@wube.com',
          queryFn: (sql, p) => dbConfig.query(sql, p),
          logFn: () => {},
        }),
      /Unauthorized/i
    );

    // 4. Missing Owner account rejected cleanly
    await assert.rejects(
      () =>
        runOwnerRecovery({
          targetEmail: null,
          queryFn: async () => ({ rows: [] }),
          logFn: () => {},
        }),
      /not found/i
    );

    // 5. Multiple Owner matches rejected cleanly
    await assert.rejects(
      () =>
        runOwnerRecovery({
          targetEmail: null,
          queryFn: async () => ({
            rows: [
              { user_id: 1, email: 'admin@wube.com', role: 'admin', is_active: true, email_verified: true },
              { user_id: 99, email: 'admin@wube.com', role: 'admin', is_active: true, email_verified: true },
            ],
          }),
          logFn: () => {},
        }),
      /Multiple/i
    );

    // 6. Unverified Owner email refused cleanly
    await assert.rejects(
      () =>
        runOwnerRecovery({
          targetEmail: null,
          queryFn: async () => ({
            rows: [
              { user_id: 1, email: 'admin@wube.com', role: 'admin', is_active: true, email_verified: false },
            ],
          }),
          logFn: () => {},
        }),
      /not verified/i
    );
  });

  test('14. Production HTTPS URL guard rejects non-HTTPS & no reset codes or passwords appear in console logs or audit_log', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevUrl = process.env.APP_BASE_URL;
    try {
      process.env.NODE_ENV = 'production';
      process.env.APP_BASE_URL = 'http://evil-http.example.com';
      assert.throws(() => emailService.resolveAppBaseUrl(), /https in production/i);

      process.env.APP_BASE_URL = 'https://erp.wubebeverage.com/';
      assert.equal(emailService.resolveAppBaseUrl(), 'https://erp.wubebeverage.com');
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.APP_BASE_URL = prevUrl;
    }

    const logSpy = [];
    const origLog = console.log;
    const origErr = console.error;
    console.log = (...args) => logSpy.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    console.error = (...args) => logSpy.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    try {
      const rec = await authService.initiatePrivilegedRecovery(4, { reason: 'Log leak check' }, 1);
      const code = rec.reset_code;
      const newSecret = 'AuditCleanPass999';
      await authService.resetPasswordWithToken({ email: 'retailer@wube.com', code, new_password: newSecret, requestIp: '127.0.0.1' });

      const serializedLogs = logSpy.join('\n');
      const serializedAudit = JSON.stringify(mockStore.auditLog);
      assert.ok(!serializedLogs.includes(code), 'Reset code must never appear in console output');
      assert.ok(!serializedLogs.includes(newSecret), 'Password must never appear in console output');
      assert.ok(!serializedAudit.includes(code), 'Reset code must never appear in audit_log');
      assert.ok(!serializedAudit.includes(newSecret), 'Password must never appear in audit_log');
    } finally {
      console.log = origLog;
      console.error = origErr;
    }
  });

  test('15. Resend remains enabled for registration email verification while password reset emails stay disabled (410)', async () => {
    const saved = {
      EMAIL_PROVIDER: process.env.EMAIL_PROVIDER,
      RESEND_API_KEY: process.env.RESEND_API_KEY,
      EMAIL_FROM: process.env.EMAIL_FROM,
      SMTP_FROM: process.env.SMTP_FROM,
      APP_BASE_URL: process.env.APP_BASE_URL,
    };
    const origFetch = globalThis.fetch;
    const origErr = console.error;
    const errLogs = [];
    const fetchCalls = [];

    emailService.setEmailTransportForTests(null);
    console.error = (...args) => errLogs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));

    try {
      // Placeholder key must fail closed
      process.env.EMAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = 're_placeholder_xxxxxxxxxxxx';
      assert.equal(emailService.getEmailProvider(), 'resend');
      assert.equal(emailService.isEmailConfigured(), false);

      // Configured Resend provider + sender + localhost:5174 URL
      const dummyKey = 're_mock_unit_check_999999999';
      process.env.RESEND_API_KEY = dummyKey;
      delete process.env.SMTP_FROM;
      process.env.EMAIL_FROM = 'Wube Beverage <verified-test@wubebeverage.com>';
      process.env.APP_BASE_URL = 'http://localhost:5174';

      const summary = emailService.getEmailConfigSummary();
      assert.equal(summary.provider, 'resend');
      assert.equal(summary.configured, true);
      assert.equal(summary.from_address_set, true);
      assert.equal(summary.app_base_url_set, true);

      // sendPasswordResetEmail is disabled and NEVER hits fetch/Resend
      await assert.rejects(
        () => emailService.sendPasswordResetEmail({
          to: 'retailer@wube.com',
          fullName: 'Active Retailer',
          resetUrl: emailService.buildPasswordResetUrl('a'.repeat(64)),
          resetCode: '654321',
          expiresInMinutes: 20,
        }),
        (err) => err.status === 410 && err.code === 'SELF_SERVICE_RESET_DISABLED'
      );

      globalThis.fetch = async (url, init) => {
        fetchCalls.push({ url, init });
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'resend-verify-msg-1' }),
        };
      };

      const verifyRes = await emailService.sendVerificationEmail({
        to: 'retailer@wube.com',
        fullName: 'Active Retailer',
        verifyUrl: emailService.buildEmailVerificationUrl('a'.repeat(64)),
        expiresInMinutes: 1440,
      });
      assert.equal(verifyRes.id, 'resend-verify-msg-1');
      assert.equal(fetchCalls.length, 1);
      assert.equal(fetchCalls[0].url, 'https://api.resend.com/emails');
      assert.equal(fetchCalls[0].init.headers.Authorization, `Bearer ${dummyKey}`);

      const payload = JSON.parse(fetchCalls[0].init.body);
      assert.equal(payload.from, 'Wube Beverage <verified-test@wubebeverage.com>');
      assert.deepEqual(payload.to, ['retailer@wube.com']);
      assert.match(payload.text, /http:\/\/localhost:5174\/verify-email\?token=/);

      // Resend 403 domain/key error fails closed with 503 EMAIL_DELIVERY_FAILED & never logs API key
      globalThis.fetch = async () => ({
        ok: false,
        status: 403,
        text: async () => '{"message":"Domain not verified"}',
      });
      await assert.rejects(
        () => emailService.sendVerificationEmail({
          to: 'retailer@wube.com',
          fullName: 'Active Retailer',
          verifyUrl: emailService.buildEmailVerificationUrl('b'.repeat(64)),
          expiresInMinutes: 1440,
        }),
        (err) => err.status === 503 && err.code === 'EMAIL_DELIVERY_FAILED'
      );
      assert.ok(!errLogs.join('\n').includes(dummyKey), 'RESEND_API_KEY must never appear in error logs');

      // Resend network failure returns 503 EMAIL_DELIVERY_FAILED
      globalThis.fetch = async () => {
        throw new Error('socket hang up');
      };
      await assert.rejects(
        () => emailService.sendEmail({ to: 'retailer@wube.com', subject: 'Test', text: 'Body', html: '<p>Body</p>' }),
        (err) => err.status === 503 && err.code === 'EMAIL_DELIVERY_FAILED'
      );
      assert.ok(!errLogs.join('\n').includes(dummyKey), 'RESEND_API_KEY must never appear in network error logs');
    } finally {
      globalThis.fetch = origFetch;
      console.error = origErr;
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test('16. testDbGuard strictly allows approved disposable databases, rejects protected/unapproved databases, and fails closed on query errors', async () => {
    for (const protectedDb of [...PROTECTED_DATABASES, 'wube_status_tmp', 'unknown_db']) {
      await assert.rejects(
        () => assertDisposableDatabase({
          query: async () => ({ rows: [{ db: protectedDb, usr: 'wube_user' }] }),
        }, { context: 'unit test' }),
        /REFUSED/
      );
    }

    await assert.rejects(
      () => assertDisposableDatabase({
        query: async () => { throw new Error('ETIMEDOUT'); },
      }, { context: 'unit test' }),
      /Fail-closed/
    );

    for (const allowedDb of APPROVED_DISPOSABLE_DBS) {
      const okDb = await assertDisposableDatabase({
        query: async () => ({ rows: [{ db: allowedDb, usr: 'wube_user' }] }),
      }, { context: 'unit test' });
      assert.equal(okDb.database, allowedDb);
    }
  });
});
