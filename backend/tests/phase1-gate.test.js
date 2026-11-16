'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const app = require('../server');
const http = require('http');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

function httpReq(method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: '127.0.0.1',
      port: 5670,
      path,
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runGate() {
  const server = app.listen(5670, async () => {
    console.log('Server started on 5670');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });

    try {
      // Gate check a: POST /api/login admin@wube.com/admin123 → 200 + JWT
      console.log('\n=== Gate Check A: Login ===');
      const loginRes = await httpReq('POST', '/api/login', {
        email: 'admin@wube.com',
        password: 'admin123',
      });
      console.log('Status:', loginRes.status);
      console.log('Success:', loginRes.body.success);
      console.log('Has token:', !!loginRes.body.data?.token);
      console.log('User role:', loginRes.body.data?.user?.role);
      const token = loginRes.body.data?.token;

      if (loginRes.status !== 200 || !token) {
        console.log('GATE A FAILED');
        server.close(); await pool.end();
        process.exit(1);
      }
      console.log('GATE A PASSED ✓');

      // Gate check b: GET /api/auth/profile without token → 401
      console.log('\n=== Gate Check B: Profile without token ===');
      const noTokenRes = await httpReq('GET', '/api/auth/profile');
      console.log('Status:', noTokenRes.status);
      console.log('Code:', noTokenRes.body.code);

      if (noTokenRes.status !== 401) {
        console.log('GATE B FAILED');
        server.close(); await pool.end();
        process.exit(1);
      }
      console.log('GATE B PASSED ✓');

      // Gate check c: Deactivate admin → old JWT returns 401 (proves DB reload)
      console.log('\n=== Gate Check C: Role reload from DB ===');
      // Create a temp second admin so we can deactivate the first
      const hash = await bcrypt.hash('temp12345', 12);
      await pool.query(
        "INSERT INTO users (full_name, email, username, password, role) VALUES ('Temp Admin', 'temp@wube.com', 'tempadmin', $1, 'admin')",
        [hash]
      );
      console.log('Temp admin created');

      // Now deactivate the original admin
      await pool.query("UPDATE users SET is_active = false WHERE email = 'admin@wube.com'");
      console.log('Admin deactivated in DB');

      const profileRes = await httpReq('GET', '/api/auth/profile', null, {
        Authorization: 'Bearer ' + token,
      });
      console.log('Status:', profileRes.status);
      console.log('Code:', profileRes.body.code);

      if (profileRes.status !== 401) {
        console.log('GATE C FAILED - expected 401 for deactivated user');
        // Restore
        await pool.query("UPDATE users SET is_active = true WHERE email = 'admin@wube.com'");
        await pool.query("DELETE FROM users WHERE email = 'temp@wube.com'");
        server.close(); await pool.end();
        process.exit(1);
      }
      console.log('GATE C PASSED ✓ - Deactivated user gets 401 (DB role reload works)');

      // Restore admin and remove temp
      await pool.query("UPDATE users SET is_active = true WHERE email = 'admin@wube.com'");
      await pool.query("DELETE FROM audit_log WHERE user_id = (SELECT user_id FROM users WHERE email = 'temp@wube.com')");
      await pool.query("DELETE FROM users WHERE email = 'temp@wube.com'");
      console.log('Admin restored, temp removed');
      await pool.end();

      console.log('\n=== ALL PHASE 1 GATES PASSED ===');
      server.close();
      process.exit(0);
    } catch (err) {
      console.error('Error:', err.message, err.stack);
      try { await pool.end(); } catch (_) {}
      server.close();
      process.exit(1);
    }
  });
}

runGate();
