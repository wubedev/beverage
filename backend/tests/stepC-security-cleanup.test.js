'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'stepc-test-secret-key-min-32-chars!!';
process.env.DATABASE_URL_TEST =
  process.env.DATABASE_URL_TEST || 'postgresql://unused:unused@127.0.0.1:5432/wube_status_clone';

const dbConfig = require('../conf/db.config');
const authService = require('../services/auth.service');
const emailService = require('../services/email.service');
const stockAvailability = require('../services/stockAvailability.service');
const { runCleanupOnce } = require('../jobs/reservationCleanup');

function makeMockAuthDb({ hash }) {
  const users = [
    {
      user_id: 501,
      username: 'lock_retailer',
      email: 'lock.ret@wube.com',
      password: hash,
      full_name: 'Lock Retailer',
      role: 'retailer',
      is_active: true,
      email_verified: true,
      phone: '0911555501',
      must_change_password: false,
      token_version: 1,
      failed_login_attempts: 0,
      last_failed_login_at: null,
      locked_until: null,
    },
    {
      user_id: 502,
      username: 'lock_staff',
      email: 'lock.staff@wube.com',
      password: hash,
      full_name: 'Lock Staff',
      role: 'staff',
      is_active: true,
      email_verified: true,
      phone: '0911555502',
      must_change_password: false,
      token_version: 1,
      failed_login_attempts: 0,
      last_failed_login_at: null,
      locked_until: null,
    },
  ];
  const tokens = [];
  const audits = [];
  let seq = 1;

  const exec = async (sql, params = []) => {
    const q = String(sql).replace(/\s+/g, ' ').trim();

    if (q.includes("column_name IN ('failed_login_attempts', 'last_failed_login_at', 'locked_until')")) {
      return { rows: [{ cnt: 3 }] };
    }
    if (q.includes("column_name = 'email_verified'")) {
      return { rows: [{ '?column?': 1 }] };
    }
    if (q.includes('FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $1')) {
      const id = String(params[0] || '').toLowerCase();
      return { rows: users.filter((u) => u.email === id || u.username === id).map((u) => ({ ...u })) };
    }
    if (q.includes('FROM users WHERE user_id = $1') && !q.includes('UPDATE')) {
      const uid = Number(params[0]);
      return { rows: users.filter((u) => u.user_id === uid).map((u) => ({ ...u })) };
    }
    if (q.startsWith('UPDATE users SET failed_login_attempts = CASE')) {
      const uid = Number(params[0]);
      const mins = Number(params[1]);
      const maxAtt = Number(params[2]);
      const u = users.find((x) => x.user_id === uid);
      const lockExpired = u.locked_until && new Date(u.locked_until).getTime() <= Date.now();
      const windowExpired = u.last_failed_login_at && new Date(u.last_failed_login_at).getTime() < Date.now() - mins * 60000;
      u.failed_login_attempts = lockExpired || windowExpired ? 1 : (u.failed_login_attempts || 0) + 1;
      u.last_failed_login_at = new Date();
      u.locked_until = u.failed_login_attempts >= maxAtt ? new Date(Date.now() + mins * 60000) : null;
      return { rows: [{ failed_login_attempts: u.failed_login_attempts, locked_until: u.locked_until }] };
    }
    if (q.startsWith('UPDATE users SET failed_login_attempts = 0')) {
      const uid = Number(params[0]);
      const u = users.find((x) => x.user_id === uid);
      u.failed_login_attempts = 0;
      u.last_failed_login_at = null;
      u.locked_until = null;
      return { rows: [] };
    }
    if (q.startsWith('INSERT INTO audit_log')) {
      audits.push({ action: q, params });
      return { rows: [] };
    }
    if (q.includes('FROM users u LEFT JOIN retailers r ON r.user_id = u.user_id WHERE LOWER(TRIM(u.email)) = $1')) {
      const em = String(params[0] || '').toLowerCase();
      return {
        rows: users.filter((u) => u.email === em).map((u) => ({ ...u, retailer_is_active: true })),
      };
    }
    if (q.startsWith("UPDATE account_security_tokens SET used_at = NOW() WHERE user_id = $1 AND token_type = 'password_reset'")) {
      const uid = Number(params[0]);
      tokens.forEach((t) => {
        if (t.user_id === uid && t.token_type === 'password_reset' && !t.used_at) t.used_at = new Date();
      });
      return { rows: [] };
    }
    if (q.startsWith('INSERT INTO account_security_tokens')) {
      const rec = {
        token_id: seq++,
        user_id: Number(params[0]),
        token_type: 'password_reset',
        token_hash: params[1],
        target_email: params[2],
        expires_at: new Date(Date.now() + Number(params[3]) * 60000),
        requested_ip: params[4],
        used_at: null,
      };
      tokens.push(rec);
      return { rows: [{ token_id: rec.token_id }] };
    }
    if (q.includes('FROM account_security_tokens t JOIN users u ON u.user_id = t.user_id') && q.includes('WHERE t.token_hash = $1')) {
      const h = params[0];
      return {
        rows: tokens
          .filter((t) => t.token_hash === h && t.token_type === 'password_reset')
          .map((t) => {
            const u = users.find((x) => x.user_id === t.user_id);
            return { ...t, role: u.role, is_active: u.is_active, email_verified: u.email_verified, retailer_is_active: true };
          }),
      };
    }
    if (q.startsWith('UPDATE users SET password = $2')) {
      const uid = Number(params[0]);
      const u = users.find((x) => x.user_id === uid);
      u.password = params[1];
      u.must_change_password = false;
      u.token_version = (u.token_version || 1) + 1;
      u.failed_login_attempts = 0;
      u.last_failed_login_at = null;
      u.locked_until = null;
      return { rows: [{ ...u, created_at: new Date(), password_changed_at: new Date() }] };
    }
    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') return { rows: [] };
    return { rows: [] };
  };

  return { users, tokens, audits, exec };
}

describe('Step C Security & Cleanup Unit Tests (Isolated)', () => {
  test('C1: Login locks after 5 failures for 15 minutes (423) and resets on valid login / password change', async () => {
    const hash = await bcrypt.hash('CorrectPass1', 4);
    const mock = makeMockAuthDb({ hash });
    const origQuery = dbConfig.query;
    const origPoolQuery = dbConfig.pool.query.bind(dbConfig.pool);
    dbConfig.query = mock.exec;
    dbConfig.pool.query = mock.exec;

    try {
      // Attempts 1..4 fail with 401 and do not lock
      for (let i = 1; i <= 4; i++) {
        await assert.rejects(
          () => authService.login('lock.ret@wube.com', 'WrongPass1'),
          (err) => err.status === 401 && err.code === 'UNAUTHENTICATED'
        );
        assert.equal(mock.users[0].failed_login_attempts, i);
        assert.equal(mock.users[0].locked_until, null);
      }

      // 5th failed attempt triggers 15-min lockout (423)
      await assert.rejects(
        () => authService.login('lock.ret@wube.com', 'WrongPass1'),
        (err) => err.status === 423 && err.code === 'ACCOUNT_LOCKED'
      );
      assert.equal(mock.users[0].failed_login_attempts, 5);
      assert.ok(new Date(mock.users[0].locked_until).getTime() > Date.now() + 14 * 60000);

      // Even CORRECT password is rejected with 423 while locked
      await assert.rejects(
        () => authService.login('lock.ret@wube.com', 'CorrectPass1'),
        (err) => err.status === 423 && err.code === 'ACCOUNT_LOCKED'
      );

      // Simulate 15 minutes elapsed -> valid password succeeds and resets failed_login_attempts & locked_until
      mock.users[0].locked_until = new Date(Date.now() - 1000);
      const loginOk = await authService.login('lock.ret@wube.com', 'CorrectPass1');
      assert.ok(loginOk.token);
      assert.equal(mock.users[0].failed_login_attempts, 0);
      assert.equal(mock.users[0].locked_until, null);
      assert.equal(mock.users[0].last_failed_login_at, null);

      // Expired lock + wrong password starts fresh at attempt #1 instead of re-locking immediately
      mock.users[0].failed_login_attempts = 5;
      mock.users[0].locked_until = new Date(Date.now() - 1000);
      await assert.rejects(
        () => authService.login('lock.ret@wube.com', 'WrongPass1'),
        (err) => err.status === 401
      );
      assert.equal(mock.users[0].failed_login_attempts, 1);
      assert.equal(mock.users[0].locked_until, null);

      // changePassword clears any prior failed attempts
      const changed = await authService.changePassword(501, {
        current_password: 'CorrectPass1',
        new_password: 'NewCorrectPass2',
      });
      assert.ok(changed.token);
      assert.equal(mock.users[0].failed_login_attempts, 0);
      assert.equal(mock.users[0].locked_until, null);
    } finally {
      dbConfig.query = origQuery;
      dbConfig.pool.query = origPoolQuery;
    }
  });

  test('C3: Public email password recovery defaults OFF (410) and works ONLY when ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY=true', async () => {
    const hash = await bcrypt.hash('Pass1234', 4);
    const mock = makeMockAuthDb({ hash });
    const origQuery = dbConfig.query;
    const origPoolQuery = dbConfig.pool.query.bind(dbConfig.pool);
    const origGetClient = dbConfig.getClient;
    const origFlag = process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY;
    const sent = [];

    dbConfig.query = mock.exec;
    dbConfig.pool.query = mock.exec;
    dbConfig.getClient = async () => ({ query: mock.exec, release() {} });
    emailService.setEmailTransportForTests(async (msg) => {
      sent.push(msg);
      return { id: `mock-${sent.length}` };
    });

    try {
      delete process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY;
      await assert.rejects(
        () => authService.requestPasswordReset({ email: 'lock.ret@wube.com' }),
        (err) => err.status === 410 && err.code === 'SELF_SERVICE_RESET_DISABLED'
      );
      assert.equal(sent.length, 0);

      process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY = 'true';
      process.env.EMAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = 're_test_mock_key_value';
      process.env.APP_BASE_URL = 'http://localhost:5174';

      // Staff role remains blocked from public self-service even when flag is true (neutral response, 0 emails)
      const staffRes = await authService.requestPasswordReset({ email: 'lock.staff@wube.com' });
      assert.match(staffRes.message, /if an account exists/i);
      assert.equal(sent.length, 0);

      // Verified retailer receives link & completes reset
      const retRes = await authService.requestPasswordReset({ email: 'lock.ret@wube.com' });
      assert.match(retRes.message, /if an account exists/i);
      assert.equal(sent.length, 1);
      const tokenMatch = sent[0].text.match(/token=([a-f0-9]{64})/i);
      assert.ok(tokenMatch, 'Reset email contains 64-hex token URL');

      const ver = await authService.verifyPasswordResetToken({ token: tokenMatch[1] });
      assert.equal(ver.valid, true);

      const done = await authService.resetPasswordWithToken({ token: tokenMatch[1], new_password: 'ResetLinkPass9' });
      assert.match(done.message, /reset successfully/i);
      assert.equal(mock.tokens[0].used_at !== null, true);
    } finally {
      if (origFlag === undefined) delete process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY;
      else process.env.ENABLE_PUBLIC_EMAIL_PASSWORD_RECOVERY = origFlag;
      emailService.setEmailTransportForTests(null);
      dbConfig.query = origQuery;
      dbConfig.pool.query = origPoolQuery;
      dbConfig.getClient = origGetClient;
    }
  });

  test('C2: reservationCleanup orphan guard always excludes confirmed orders, deliveries, and confirmed/converted reservations', async () => {
    const guardSql = stockAvailability.buildUnvoidableOrderGuardSql('s', {
      hasIsConfirmed: true,
    });
    for (const status of ['confirmed', 'processing', 'ready_for_dispatch', 'dispatched', 'assigned', 'out_for_delivery', 'in_transit', 'delivered']) {
      assert.ok(guardSql.includes(`'${status}'`), `Guard must protect delivery status ${status}`);
    }
    assert.ok(guardSql.includes('sr.is_confirmed'), 'Guard must protect confirmed reservations');
    assert.ok(guardSql.includes("'converted'"), 'Guard must protect converted reservations');

    const queries = [];
    const origGetClient = dbConfig.getClient;
    dbConfig.getClient = async () => ({
      async query(sql) {
        const s = String(sql).replace(/\s+/g, ' ').trim();
        queries.push(s);
        if (s.includes('FROM information_schema.columns')) {
          return {
            rows: [{ '?column?': 1 }],
          };
        }
        return { rows: [], rowCount: 0 };
      },
      release() {},
    });

    try {
      const out = await runCleanupOnce();
      assert.equal(out.expiredReservationsCount, 0);
      assert.equal(out.voidedSalesCount, 0);
      const orphanUpdate = queries.find((q) => q.startsWith('UPDATE sales s SET status = \'voided\'') && q.includes("NOW() - INTERVAL '1 minute'"));
      assert.ok(orphanUpdate, 'runCleanupOnce executed orphan cleanup UPDATE');
      assert.ok(orphanUpdate.includes('FROM deliveries d') && orphanUpdate.includes("'confirmed'"), 'Orphan cleanup checks deliveries.status');
      assert.ok(orphanUpdate.includes('COALESCE(sr.is_confirmed, false) = true'), 'Orphan cleanup checks sr.is_confirmed');
      assert.ok(orphanUpdate.includes("sr.status IN ('converted', 'used')"), 'Orphan cleanup checks converted/used reservations');
    } finally {
      dbConfig.getClient = origGetClient;
    }
  });
});
