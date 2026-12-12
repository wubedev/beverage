'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const bcrypt = require('bcrypt');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');
const { escapeCsvCell } = require('../controllers/report.controller');
const {
  validateUploadedFile,
  resolveSafeUploadPath,
  validateSafeExternalUrl,
  MAX_UPLOAD_BYTES,
} = require('../utils/uploadSecurity');

function reqJson(baseUrl, method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const opts = {
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
    };
    const req = http.request(opts, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: raw ? JSON.parse(raw) : null });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, body: raw });
        }
      });
    });
    req.on('error', reject);
    if (body !== null) req.write(JSON.stringify(body));
    req.end();
  });
}

describe('Wube Beverage — Security Hardening & Role-Scoped Dashboard Suite', () => {
  let server;
  let baseUrl;
  const createdUsers = [];
  const createdRetailers = [];
  const createdSales = [];

  let adminCreds;
  let managerCreds;
  let staffCreds;
  let driverCreds;
  let retailerACreds;
  let retailerBCreds;

  let adminToken;
  let managerToken;
  let staffToken;
  let driverToken;
  let retailerAToken;
  let retailerBToken;
  let targetStaffId;
  let sampleProduct;

  async function createTestUser({ role, suffix }) {
    const password = 'TestPass#2026!';
    const hash = await bcrypt.hash(password, 10);
    const username = `sec_${role}_${suffix}`;
    const email = `sec_${role}_${suffix}@test.local`;
    const { rows: [u] } = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active, must_change_password, token_version)
       VALUES ($1, $2, $3, $4, $5, true, false, 1)
       RETURNING user_id, username, email, role`,
      [username, email, hash, `Sec ${role} ${suffix}`, role]
    );
    createdUsers.push(u.user_id);

    if (role === 'retailer') {
      const { rows: [ret] } = await query(
        `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved, credit_limit)
         VALUES ($1, $2, $3, true, true, 50000)
         RETURNING retailer_id`,
        [u.user_id, `Sec Retailer ${suffix}`, `0999${String(u.user_id).padStart(6, '0').slice(-6)}`]
      );
      createdRetailers.push(ret.retailer_id);
      u.retailer_id = ret.retailer_id;
    }

    return { ...u, password };
  }

  async function loginForToken(creds) {
    const r = await reqJson(baseUrl, 'POST', '/api/auth/login', {
      email: creds.email,
      password: creds.password,
    });
    assert.equal(r.status, 200, `Login failed for ${creds.role}: ${JSON.stringify(r.body)}`);
    return r.body.data.token;
  }

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'security-hardening-and-dashboard.test.js' });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const ts = Date.now();
    adminCreds = await createTestUser({ role: 'admin', suffix: `a_${ts}` });
    managerCreds = await createTestUser({ role: 'manager', suffix: `m_${ts}` });
    staffCreds = await createTestUser({ role: 'staff', suffix: `s_${ts}` });
    driverCreds = await createTestUser({ role: 'driver', suffix: `d_${ts}` });
    retailerACreds = await createTestUser({ role: 'retailer', suffix: `ra_${ts}` });
    retailerBCreds = await createTestUser({ role: 'retailer', suffix: `rb_${ts}` });
    targetStaffId = staffCreds.user_id;

    adminToken = await loginForToken(adminCreds);
    managerToken = await loginForToken(managerCreds);
    staffToken = await loginForToken(staffCreds);
    driverToken = await loginForToken(driverCreds);
    retailerAToken = await loginForToken(retailerACreds);
    retailerBToken = await loginForToken(retailerBCreds);

    const { rows: prodRows } = await query(
      `SELECT p.product_id, p.unit_price, c.name AS category_name, b.name AS brand_name, p.name AS product_name, p.size
       FROM products p
       JOIN categories c ON c.category_id = p.category_id
       JOIN brands b ON b.brand_id = p.brand_id
       WHERE p.is_active = true AND p.unit_price > 0
       LIMIT 1`
    );
    sampleProduct = prodRows[0] || null;
  });

  after(async () => {
    for (const saleId of createdSales) {
      await query('DELETE FROM order_customer_updates WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM stock_reservations WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM sale_payments WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM payments WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM sale_items WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM deliveries WHERE sale_id = $1', [saleId]).catch(() => {});
      await query('DELETE FROM sales WHERE sale_id = $1', [saleId]).catch(() => {});
    }
    for (const rid of createdRetailers) {
      await query('DELETE FROM retailers WHERE retailer_id = $1', [rid]).catch(() => {});
    }
    for (const uid of createdUsers) {
      await query('DELETE FROM audit_log WHERE user_id = $1', [uid]).catch(() => {});
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]).catch(() => {});
      await query('DELETE FROM users WHERE user_id = $1', [uid]).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end();
  });

  test('1. Security headers (CSP, X-Content-Type-Options, no X-Powered-By)', async () => {
    const res = await reqJson(baseUrl, 'GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['x-content-type-options'], 'nosniff');
    assert.ok(String(res.headers['content-security-policy'] || '').includes("default-src 'none'"));
  });

  test('2. Unauthenticated requests rejected with 401', async () => {
    const endpoints = [
      ['GET', '/api/reports/dashboard-summary'],
      ['GET', '/api/auth/users'],
      ['GET', '/api/online/orders'],
      ['GET', '/api/online/deliveries'],
    ];
    for (const [m, p] of endpoints) {
      const r = await reqJson(baseUrl, m, p);
      assert.equal(r.status, 401, `${m} ${p} should reject unauthenticated request`);
    }
  });

  test('3. Dashboard role isolation (Admin, Manager, Staff, Retailer, Driver)', async () => {
    const rRet = await reqJson(baseUrl, 'GET', '/api/reports/dashboard-summary', null, { Authorization: `Bearer ${retailerAToken}` });
    assert.equal(rRet.status, 403);
    const rDrv = await reqJson(baseUrl, 'GET', '/api/reports/dashboard-summary', null, { Authorization: `Bearer ${driverToken}` });
    assert.equal(rDrv.status, 403);

    const rStaff = await reqJson(baseUrl, 'GET', '/api/reports/dashboard-summary?period=this_month', null, { Authorization: `Bearer ${staffToken}` });
    assert.equal(rStaff.status, 200);
    assert.equal(rStaff.body.data.business_overview, undefined, 'Staff must not receive business_overview');
    assert.equal(rStaff.body.data.financial_overview, undefined, 'Staff must not receive financial_overview');
    assert.equal(rStaff.body.data.today.sales_amount, undefined, 'Staff must not receive today sales_amount');
    assert.equal(rStaff.body.data.today.purchases_amount, undefined, 'Staff must not receive today purchases_amount');
    assert.equal(rStaff.body.data.inventory_overview.inventory_value, undefined, 'Staff must not receive inventory_value');

    const rMgr = await reqJson(baseUrl, 'GET', '/api/reports/dashboard-summary?period=this_month', null, { Authorization: `Bearer ${managerToken}` });
    assert.equal(rMgr.status, 200);
    assert.ok(rMgr.body.data.business_overview);
    assert.ok(rMgr.body.data.financial_overview);
    assert.equal(rMgr.body.data.financial_overview.owner_cash, undefined, 'Manager must not receive owner_cash');

    const rAdm = await reqJson(baseUrl, 'GET', '/api/reports/dashboard-summary?period=this_month', null, { Authorization: `Bearer ${adminToken}` });
    assert.equal(rAdm.status, 200);
    assert.ok(rAdm.body.data.financial_overview.owner_cash, 'Admin must receive owner_cash');
    assert.equal(typeof rAdm.body.data.financial_overview.owner_cash.available_cash, 'number');
  });

  test('4. SQL injection attempts & invalid query parameters safely parameterized/rejected', async () => {
    const sqli = encodeURIComponent("' OR '1'='1'; DROP TABLE users;--");
    const retRes = await reqJson(
      baseUrl,
      'GET',
      `/api/retailers?search=${sqli}&sort_by=debt;DROP%20TABLE%20users&sort_dir=asc;SELECT%201`,
      null,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(retRes.status, 200);

    const badPeriod = await reqJson(
      baseUrl,
      'GET',
      `/api/reports/dashboard-summary?period=this_month'`,
      null,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(badPeriod.status, 400);

    const badCustom = await reqJson(
      baseUrl,
      'GET',
      '/api/reports/dashboard-summary?period=custom&from=2026-12-10&to=2026-12-01',
      null,
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(badCustom.status, 400);
  });

  test('5. Unexpected request fields rejected (.strict schemas) & XSS URL checks', async () => {
    const extraProductField = await reqJson(
      baseUrl,
      'POST',
      '/api/products',
      {
        category_id: 1,
        brand_id: 1,
        name: 'Test Prod',
        price: 100,
        injected_admin_flag: true,
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(extraProductField.status, 400);

    const xssImageUrl = await reqJson(
      baseUrl,
      'POST',
      '/api/products',
      {
        category_id: 1,
        brand_id: 1,
        name: 'XSS Prod',
        image_url: 'javascript:alert(document.cookie)',
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(xssImageUrl.status, 400);

    const extraPayField = await reqJson(
      baseUrl,
      'POST',
      '/api/sales/1/payments',
      { amount: 10, method: 'cash', bypass_balance: true },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(extraPayField.status, 400);
  });

  test('6. Retailer IDOR isolation & Driver delivery isolation', async () => {
    const { rows: [saleRow] } = await query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, amount_paid, payment_status, status, delivery_type, is_online)
       VALUES ($1, $2, 100, 0, 100, 0, 'unpaid', 'pending', 'owner_delivery', true)
       RETURNING sale_id`,
      [retailerACreds.retailer_id, retailerACreds.user_id]
    );
    createdSales.push(saleRow.sale_id);

    const idorOrder = await reqJson(
      baseUrl,
      'GET',
      `/api/online/orders/${saleRow.sale_id}`,
      null,
      { Authorization: `Bearer ${retailerBToken}` }
    );
    assert.ok(idorOrder.status === 403 || idorOrder.status === 404);

    const driverDetail = await reqJson(
      baseUrl,
      'GET',
      `/api/online/deliveries/order/${saleRow.sale_id}`,
      null,
      { Authorization: `Bearer ${driverToken}` }
    );
    assert.equal(driverDetail.status, 403);
  });

  test('7. Inactive user deactivation revokes existing token, logs audit, and blocks login', async () => {
    const deactivateRes = await reqJson(
      baseUrl,
      'PUT',
      `/api/auth/users/${targetStaffId}`,
      { is_active: false },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(deactivateRes.status, 200);
    assert.equal(deactivateRes.body.data.is_active, false);

    const staleTokenCheck = await reqJson(baseUrl, 'GET', '/api/auth/me', null, {
      Authorization: `Bearer ${staffToken}`,
    });
    assert.equal(staleTokenCheck.status, 401);

    const blockedLogin = await reqJson(baseUrl, 'POST', '/api/auth/login', {
      email: staffCreds.email,
      password: staffCreds.password,
    });
    assert.equal(blockedLogin.status, 401);

    const { rows: auditRows } = await query(
      `SELECT action FROM audit_log WHERE entity = 'users' AND entity_id = $1 AND action = 'DEACTIVATE_USER'`,
      [targetStaffId]
    );
    assert.ok(auditRows.length >= 1, 'Expected DEACTIVATE_USER audit entry');
  });

  test('8. Duplicate case-insensitive email rejected with 409 EMAIL_CONFLICT', async () => {
    const dupRes = await reqJson(
      baseUrl,
      'POST',
      '/api/auth/users',
      {
        username: `dup_${Date.now()}`,
        email: `  ${managerCreds.email.toUpperCase()}  `,
        full_name: 'Duplicate Email User',
        role: 'staff',
        generate_temporary_password: true,
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.code, 'EMAIL_CONFLICT');
  });

  test('9. CSV formula injection prevention', () => {
    assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
    assert.equal(escapeCsvCell('+1+1'), "'+1+1");
    assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
    assert.equal(escapeCsvCell('  =1+1'), "'  =1+1");
    assert.equal(escapeCsvCell('-1+2'), "'-1+2");
    assert.equal(escapeCsvCell('\t=2+2'), "'\t=2+2");
    assert.equal(escapeCsvCell(-250.5), '-250.5');
    assert.equal(escapeCsvCell('-125.00'), '-125.00');
  });

  test('10. Upload security utility validates magic bytes, size, path traversal & safe URLs', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
    const ok = validateUploadedFile({ buffer: validPng, declaredMime: 'image/png', originalName: 'receipt.png' });
    assert.equal(ok.valid, true);
    assert.ok(ok.storedName.endsWith('.png'));

    const spoofedJpg = validateUploadedFile({
      buffer: Buffer.from('<?php echo "shell"; ?>'),
      declaredMime: 'image/jpeg',
      originalName: 'shell.jpg',
    });
    assert.equal(spoofedJpg.valid, false);
    assert.equal(spoofedJpg.code, 'CONTENT_MISMATCH');

    const oversized = validateUploadedFile({
      buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 1, 0xff),
      declaredMime: 'image/jpeg',
      originalName: 'huge.jpg',
    });
    assert.equal(oversized.valid, false);
    assert.equal(oversized.code, 'FILE_TOO_LARGE');

    assert.throws(() => resolveSafeUploadPath('C:\\tmp\\wube-uploads', '../../server.js'));
    assert.equal(validateSafeExternalUrl('javascript:alert(1)').valid, false);
    assert.equal(validateSafeExternalUrl('https://user:pass@example.com/a.png').valid, false);
    assert.equal(validateSafeExternalUrl('https://drive.google.com/uc?id=123').valid, true);
  });

  test('11. Financial tampering & duplicate/overpayment protections', async () => {
    if (!sampleProduct) return;

    const customPriceStaff = await reqJson(
      baseUrl,
      'POST',
      '/api/sales/quick',
      {
        category: sampleProduct.category_name,
        brand: sampleProduct.brand_name,
        product: sampleProduct.product_name,
        size: sampleProduct.size || null,
        quantity_crate: 1,
        price: Number(sampleProduct.unit_price) + 123,
        customer_name: 'Tamper Check',
        customer_phone: '0911223344',
        amount_paid: 100,
      },
      { Authorization: `Bearer ${managerToken}` }
    );
    assert.equal(customPriceStaff.status, 403);

    const driftCheckout = await reqJson(
      baseUrl,
      'POST',
      '/api/sales/checkout',
      {
        retailer_id: retailerACreds.retailer_id,
        items: [{ product_id: sampleProduct.product_id, quantity: 1 }],
        delivery_type: 'pickup',
        payment_amount: 1,
        payment_method: 'cash',
        shown_total: 0.01,
      },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.ok(driftCheckout.status === 409 || driftCheckout.status === 422);

    // Paid order must reject duplicate/excess payment
    const { rows: [paidSale] } = await query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, amount_paid, payment_status, status, delivery_type)
       VALUES ($1, $2, 500, 0, 500, 500, 'paid', 'completed', 'pickup')
       RETURNING sale_id`,
      [retailerACreds.retailer_id, adminCreds.user_id]
    );
    createdSales.push(paidSale.sale_id);

    const dupPay = await reqJson(
      baseUrl,
      'POST',
      `/api/sales/${paidSale.sale_id}/payments`,
      { amount: 50, method: 'cash' },
      { Authorization: `Bearer ${adminToken}` }
    );
    assert.equal(dupPay.status, 422);
  });
});
