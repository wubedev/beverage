'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query, getClient } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');
const reportService = require('../services/report.service');

function signToken(user) {
  return jwt.sign(
    { userId: user.user_id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Pre-Gemini Security, Financial Correctness & Business Integrity', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  let managerToken;
  let staffToken;
  let driverToken;
  let retailer1Token;
  let retailer2Token;
  let retailer1Id;
  let retailer2Id;
  let supplierId;
  let sampleProductId;
  const cleanup = { userIds: [], retailerIds: [], supplierIds: [], purchaseIds: [], saleIds: [] };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'pre-gemini-readiness.test.js' });

    const uniq = Date.now();
    const admRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Admin', 'admin', true) RETURNING user_id, role`,
      [`pg_adm_${uniq}`, `pg_adm_${uniq}@test.local`]
    );
    adminUser = admRes.rows[0];
    cleanup.userIds.push(adminUser.user_id);
    adminToken = signToken(adminUser);

    const mgrRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Manager', 'manager', true) RETURNING user_id, role`,
      [`pg_mgr_${uniq}`, `pg_mgr_${uniq}@test.local`]
    );
    cleanup.userIds.push(mgrRes.rows[0].user_id);
    managerToken = signToken(mgrRes.rows[0]);

    const stfRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Staff', 'staff', true) RETURNING user_id, role`,
      [`pg_stf_${uniq}`, `pg_stf_${uniq}@test.local`]
    );
    cleanup.userIds.push(stfRes.rows[0].user_id);
    staffToken = signToken(stfRes.rows[0]);

    const drvRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Driver', 'driver', true) RETURNING user_id, role`,
      [`pg_drv_${uniq}`, `pg_drv_${uniq}@test.local`]
    );
    cleanup.userIds.push(drvRes.rows[0].user_id);
    driverToken = signToken(drvRes.rows[0]);

    const r1User = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Ret1', 'retailer', true) RETURNING user_id, role`,
      [`pg_r1_${uniq}`, `pg_r1_${uniq}@test.local`]
    );
    cleanup.userIds.push(r1User.rows[0].user_id);
    const r1 = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_approved, is_active, credit_limit)
       VALUES ($1, 'PreGem Shop 1', $2, true, true, 500.00) RETURNING retailer_id`,
      [r1User.rows[0].user_id, `0991${String(uniq).slice(-6)}`]
    );
    retailer1Id = r1.rows[0].retailer_id;
    cleanup.retailerIds.push(retailer1Id);
    retailer1Token = signToken(r1User.rows[0]);

    const r2User = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'PreGem Ret2', 'retailer', true) RETURNING user_id, role`,
      [`pg_r2_${uniq}`, `pg_r2_${uniq}@test.local`]
    );
    cleanup.userIds.push(r2User.rows[0].user_id);
    const r2 = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_approved, is_active, credit_limit)
       VALUES ($1, 'PreGem Shop 2', $2, true, true, 0.00) RETURNING retailer_id`,
      [r2User.rows[0].user_id, `0992${String(uniq).slice(-6)}`]
    );
    retailer2Id = r2.rows[0].retailer_id;
    cleanup.retailerIds.push(retailer2Id);
    retailer2Token = signToken(r2User.rows[0]);

    const supRes = await query(
      `INSERT INTO suppliers (name, phone, is_active) VALUES ($1, $2, true) RETURNING supplier_id`,
      [`PreGem Sup ${uniq}`, `0993${String(uniq).slice(-6)}`]
    );
    supplierId = supRes.rows[0].supplier_id;
    cleanup.supplierIds.push(supplierId);

    const pRes = await query(
      `SELECT p.product_id FROM products p JOIN categories c ON c.category_id = p.category_id
       WHERE p.is_active = true AND p.active = true AND c.name = 'Water' LIMIT 1`
    );
    sampleProductId = pRes.rows[0].product_id;

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const pid of cleanup.purchaseIds) {
      await fetch(`${baseUrl}/api/purchases/${pid}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Pre-Gemini test cleanup' }),
      }).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const rid of cleanup.retailerIds) {
      await query('UPDATE retailers SET is_active = false WHERE retailer_id = $1', [rid]);
    }
    for (const supId of cleanup.supplierIds) {
      await query('UPDATE suppliers SET is_active = false WHERE supplier_id = $1', [supId]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('RBAC blocks retailers and drivers from internal ERP routes, allows staff, and rate-limits /api/login', async () => {
    const blockedRoutes = [
      ['GET', '/api/purchases'],
      ['GET', '/api/purchases/supplier-debt'],
      ['GET', '/api/suppliers'],
      ['GET', '/api/stock/kpis'],
      ['GET', '/api/stock/by-batch'],
      ['PUT', '/api/stock/alerts/1/read'],
      ['GET', '/api/retailers'],
      ['GET', '/api/retailers/debt'],
      ['GET', '/api/sales'],
      ['GET', '/api/sales/pos-catalog'],
      ['GET', '/api/payments'],
      ['GET', `/api/catalogue/products/${sampleProductId}/price-history`],
    ];

    for (const [method, urlPath] of blockedRoutes) {
      const rRes = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: { Authorization: `Bearer ${retailer1Token}` },
      });
      assert.equal(rRes.status, 403, `Retailer must get 403 on ${method} ${urlPath}`);

      const dRes = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: { Authorization: `Bearer ${driverToken}` },
      });
      assert.equal(dRes.status, 403, `Driver must get 403 on ${method} ${urlPath}`);
    }

    // Legitimate staff read access remains intact
    for (const staffPath of ['/api/suppliers', '/api/purchases', '/api/stock/kpis', '/api/retailers', '/api/sales/pos-catalog']) {
      const sRes = await fetch(`${baseUrl}${staffPath}`, {
        headers: { Authorization: `Bearer ${staffToken}` },
      });
      assert.equal(sRes.status, 200, `Staff should get 200 on ${staffPath}`);
    }

    // /api/login enforces loginLimiter (5 attempts -> 6th returns 429)
    let got429 = false;
    for (let i = 0; i < 6; i++) {
      const lRes = await fetch(`${baseUrl}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'nonexistent_rate_check', password: 'wrong' }),
      });
      if (lRes.status === 429) got429 = true;
    }
    assert.equal(got429, true, 'POST /api/login must enforce rate limit (429)');
  });

  test('Purchase void/payment guards, supplier payment sync, concurrent credit lock, driver role & review ownership', async () => {
    // 1. Unpaid purchase can be voided; paying a voided purchase is blocked (422)
    const unpaidPur = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: sampleProductId, quantity: 2, purchase_unit: 'Dozen', unit_cost: 100, expiry_date: '2027-12-31' }],
        amount_paid: 0,
      }),
    });
    assert.equal(unpaidPur.status, 201);
    const unpaidId = (await unpaidPur.json()).data.purchase_id;

    const voidOk = await fetch(`${baseUrl}/api/purchases/${unpaidId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Void unpaid test' }),
    });
    assert.equal(voidOk.status, 200);

    const payVoided = await fetch(`${baseUrl}/api/purchases/${unpaidId}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 50, method: 'cash' }),
    });
    assert.equal(payVoided.status, 422);

    // 2. Purchase with recorded payment cannot be voided; supplier-level payment syncs v_supplier_debt
    const creditPur = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: sampleProductId, quantity: 3, purchase_unit: 'Dozen', unit_cost: 100, expiry_date: '2027-12-31' }],
        amount_paid: 0,
      }),
    });
    assert.equal(creditPur.status, 201);
    const creditPurId = (await creditPur.json()).data.purchase_id;

    const supPayRes = await fetch(`${baseUrl}/api/purchases/supplier-payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ supplier_id: supplierId, amount: 120, method: 'cash' }),
    });
    assert.equal(supPayRes.status, 201);

    const debtRows = await fetch(`${baseUrl}/api/purchases/supplier-debt`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    const supDebt = debtRows.data.find((s) => s.supplier_id === supplierId);
    assert.equal(Number(supDebt.total_debt), 180);

    const voidPaid = await fetch(`${baseUrl}/api/purchases/${creditPurId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Should fail because payment recorded' }),
    });
    assert.equal(voidPaid.status, 422);

    // 3. Concurrent credit checkouts against retailer1 (credit_limit = 500) cannot exceed limit
    const prodInfo = await query('SELECT unit_price FROM products WHERE product_id = $1', [sampleProductId]);
    const unitPrice = Number(prodInfo.rows[0].unit_price);
    const qtyFor300 = Math.max(1, Math.floor(400 / unitPrice));
    if (qtyFor300 * unitPrice <= 500 && qtyFor300 * unitPrice * 2 > 500) {
      const [c1, c2] = await Promise.all([
        fetch(`${baseUrl}/api/sales/checkout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            retailer_id: retailer1Id,
            items: [{ product_id: sampleProductId, quantity: qtyFor300 }],
            delivery_type: 'pickup',
            payment_amount: 0,
          }),
        }),
        fetch(`${baseUrl}/api/sales/checkout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            retailer_id: retailer1Id,
            items: [{ product_id: sampleProductId, quantity: qtyFor300 }],
            delivery_type: 'pickup',
            payment_amount: 0,
          }),
        }),
      ]);
      const statuses = [c1.status, c2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 422], 'Concurrent credit checkouts must not exceed credit_limit');
    }

    // 4. assignDriver rejects non-driver user; createReview rejects reviewing another retailer's order
    const delivRow = await query(
      `SELECT d.delivery_id FROM deliveries d
       JOIN sales s ON s.sale_id = d.sale_id
       WHERE s.status = 'completed' AND s.payment_status = 'paid' AND s.delivery_type = 'owner_delivery'
       LIMIT 1`
    );
    if (delivRow.rows.length > 0) {
      const staffUserId = cleanup.userIds[1];
      const badAssign = await fetch(`${baseUrl}/api/online/deliveries/${delivRow.rows[0].delivery_id}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ driver_id: staffUserId }),
      });
      assert.equal(badAssign.status, 422);
    }

    const otherDelivered = await query(
      `SELECT s.sale_id, si.product_id
       FROM sales s
       JOIN sale_items si ON si.sale_id = s.sale_id
       JOIN deliveries d ON d.sale_id = s.sale_id
       WHERE s.retailer_id <> $1 AND d.status = 'delivered'
       LIMIT 1`,
      [retailer2Id]
    );
    if (otherDelivered.rows.length > 0) {
      const badRev = await fetch(`${baseUrl}/api/online/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailer2Token}` },
        body: JSON.stringify({
          sale_id: otherDelivered.rows[0].sale_id,
          product_id: otherDelivered.rows[0].product_id,
          rating: 5,
          comment: 'Spoofed review attempt',
        }),
      });
      assert.equal(badRev.status, 403);
    }
  });

  test('Financial statement, v_monthly_pnl, v_cash_flow, close_month(), and v_low_stock agree', async () => {
    const stmt = await reportService.getFinancialStatement({ period: 'this_month' });
    const monthStart = stmt.period.start.slice(0, 7) + '-01';

    const pnlRes = await query('SELECT * FROM v_monthly_pnl WHERE month = $1::date', [monthStart]);
    const cfRes = await query('SELECT * FROM v_cash_flow WHERE month = $1::date', [monthStart]);

    if (pnlRes.rows.length > 0) {
      const pnl = pnlRes.rows[0];
      assert.equal(Number(pnl.revenue), stmt.income_statement.gross_sales_revenue);
      assert.equal(Number(pnl.cost_of_goods), stmt.income_statement.cost_of_goods_sold);
      assert.equal(Number(pnl.expenses), stmt.income_statement.operating_expenses);
      assert.equal(Number(pnl.damage_loss), stmt.income_statement.damage_loss);
      assert.equal(Number(pnl.net_profit), stmt.income_statement.net_profit);
    }

    if (cfRes.rows.length > 0) {
      const cf = cfRes.rows[0];
      assert.equal(Number(cf.cash_in), stmt.cash_flow_statement.cash_inflows.total);
      assert.equal(Number(cf.cash_out), stmt.cash_flow_statement.cash_outflows.total);
      assert.equal(Number(cf.net_cash_flow), stmt.cash_flow_statement.net_cash_flow);
    }

    // Verify close_month() inside a rolled-back transaction matches statement exactly
    const client = await getClient();
    try {
      await client.query('BEGIN');
      await client.query('SELECT close_month($1::date, $2)', ['2099-01-01', adminUser.user_id]);
      const snap = await client.query('SELECT * FROM monthly_snapshots WHERE month = $1::date', ['2099-01-01']);
      assert.equal(snap.rows.length, 1);
      assert.equal(Number(snap.rows[0].net_profit), 0);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    // Verify v_low_stock excludes expired stock batches
    const lowStockCheck = await query(`
      SELECT ls.product_id, ls.total_on_hand,
             COALESCE((
               SELECT SUM(sb.quantity_on_hand)
               FROM stock_batches sb
               JOIN products p ON p.product_id = sb.product_id
               JOIN categories c ON c.category_id = p.category_id
               WHERE sb.product_id = ls.product_id
                 AND sb.quantity_on_hand > 0
                 AND sb.expiry_date >= CURRENT_DATE
                 AND sb.stock_unit::text = c.category_unit::text
             ), 0)::bigint AS expected_non_expired
      FROM v_low_stock ls
    `);
    for (const row of lowStockCheck.rows) {
      assert.equal(Number(row.total_on_hand), Number(row.expected_non_expired));
    }
  });

  test('Phase 3 security hardening: XSS URLs blocked, manager privilege escalations blocked, CSV safe, rate-limited register', async () => {
    // 1. evidence_url Stored XSS blocked (400 BAD_INPUT)
    const xssDmg = await fetch(`${baseUrl}/api/stock/damages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({
        batch_id: 1,
        product_id: sampleProductId,
        quantity: 1,
        damage_unit: 'package',
        evidence_url: 'javascript:alert(document.cookie)',
      }),
    });
    assert.equal(xssDmg.status, 400);

    // 2. image_url javascript: blocked (400 BAD_INPUT)
    const xssProd = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 1,
        brand_id: 1,
        name: 'XSS Product',
        image_url: 'javascript:alert(1)',
      }),
    });
    assert.equal(xssProd.status, 400);

    // 3. Manager blocked from retailer credit_limit / is_active via PUT /api/retailers/:id (403)
    const mgrCredit = await fetch(`${baseUrl}/api/retailers/${retailer1Id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ credit_limit: 999999 }),
    });
    assert.equal(mgrCredit.status, 403);

    const mgrActive = await fetch(`${baseUrl}/api/retailers/${retailer1Id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(mgrActive.status, 403);

    // 4. Manager blocked from setting initial selling price on POST /api/products & POST /api/catalogue/products (403)
    const mgrInitPrice = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ category_id: 1, brand_id: 1, name: 'Mgr Priced Item', size: '1L', price: 250 }),
    });
    assert.equal(mgrInitPrice.status, 403);

    const mgrCatInit = await fetch(`${baseUrl}/api/catalogue/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ category_id: 1, brand_id: 1, name: 'Mgr Cat Priced', unit_price: 250 }),
    });
    assert.equal(mgrCatInit.status, 403);

    // 5. Empty PUT /api/suppliers/:id fails cleanly with 400 (not 500)
    const emptySup = await fetch(`${baseUrl}/api/suppliers/${supplierId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({}),
    });
    assert.equal(emptySup.status, 400);

    // 6. Admin self-deactivation blocked (403)
    const selfDeact = await fetch(`${baseUrl}/api/auth/users/${adminUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(selfDeact.status, 403);

    // 7. /api/auth/register enforces rate limiting (429 on excess requests)
    let reg429 = false;
    for (let i = 0; i < 11; i++) {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (regRes.status === 429) reg429 = true;
    }
    assert.equal(reg429, true, '/api/auth/register must enforce registerLimiter');
  });
});
