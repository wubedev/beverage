'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const bcrypt = require('bcrypt');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

function httpReq(baseUrl, method, urlPath, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlPath, baseUrl);
    const opts = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

describe('Phase 1 Security & Auth Gates', () => {
  let server;
  let baseUrl;
  let tempUserId = null;

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'phase1-gate.test.js' });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (tempUserId) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [tempUserId]).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  test('Gate A & B & C: Login JWT works, unauthenticated profile fails 401, deactivated user JWT fails 401 via DB reload', async () => {
    // Gate A: real login returns 200 + JWT
    const loginRes = await httpReq(baseUrl, 'POST', '/api/login', {
      email: 'admin@wube.com',
      password: 'admin123',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.success, true);
    assert.ok(loginRes.body.data?.token, 'Admin login returns JWT');
    assert.equal(loginRes.body.data?.user?.role, 'admin');

    // Gate B: profile without token returns 401
    const noTokenRes = await httpReq(baseUrl, 'GET', '/api/auth/profile');
    assert.equal(noTokenRes.status, 401);

    // Gate C: deactivate temporary admin in DB -> existing JWT is rejected with 401
    const uniq = Date.now();
    const email = `gate_temp_${uniq}@test.local`;
    const hash = await bcrypt.hash('TempPass123!', 10);
    const { rows: [tempUser] } = await query(
      `INSERT INTO users (full_name, email, username, password, role, is_active)
       VALUES ($1, $2, $3, $4, 'admin', true) RETURNING user_id`,
      ['Temp Gate Admin', email, `gate_temp_${uniq}`, hash]
    );
    tempUserId = tempUser.user_id;

    const tempLogin = await httpReq(baseUrl, 'POST', '/api/login', {
      email,
      password: 'TempPass123!',
    });
    assert.equal(tempLogin.status, 200);
    const tempToken = tempLogin.body.data?.token;
    assert.ok(tempToken);

    await query('UPDATE users SET is_active = false WHERE user_id = $1', [tempUserId]);

    const revokedRes = await httpReq(baseUrl, 'GET', '/api/auth/profile', null, {
      Authorization: `Bearer ${tempToken}`,
    });
    assert.equal(revokedRes.status, 401, 'Deactivated user must get 401 via live DB reload');
  });
});
