'use strict';

const path = require('path');
const crypto = require('crypto');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');
const assistantService = require('../services/assistant.service');

describe('Wube Beverage — Phase 2 Login, RBAC, Driver Scoping, Manager Cash Isolation & Password Lifecycle', () => {
  let server;
  let baseUrl;

  let adminUser;
  let managerUser;
  let staffUser;
  let retailerAUser;
  let retailerBUser;
  let suspendedRetailerUser;

  let adminToken;
  let managerToken;
  let staffToken;
  let retailerAToken;
  let retailerBToken;
  let suspendedRetailerToken;

  let supplierId;
  let productId;
  let productUnitPrice = 420.0;
  let purchaseId;
  let batchId;
  let pendingDamageId;
  let expenseId;
  let cashOnlyRetailerId;
  let qebeleZone;
  let orderBId;
  let seidDriverRow;
  let biniyamDriverRow;
  let seidToken;
  let biniyamToken;

  let origDriversSnapshot = [];
  const cleanup = {
    userIds: [],
    ephemeralDriverUserIds: [],
    retailerIds: [],
    saleIds: [],
    purchaseIds: [],
    damageIds: [],
    expenseIds: [],
    productIds: [],
    brandIds: [],
    supplierIds: [],
  };

  function signUserToken(u, opts = {}) {
    return jwt.sign(
      { userId: u.user_id, role: u.role, tv: u.token_version ?? 1, ...opts },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
  }

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'phase2-login-role-security.test.js' });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const ts = Date.now();
    const passHash = await bcrypt.hash(`Sec_${crypto.randomBytes(8).toString('hex')}!9`, 10);

    const createTempUser = async (fullName, email, role) => {
      const { rows } = await query(
        `INSERT INTO users (username, full_name, email, password, role, is_active, must_change_password, token_version)
         VALUES ($1, $2, $3, $4, $5, true, false, 1)
         RETURNING user_id, username, full_name, email, role, token_version`,
        [email, fullName, email, passHash, role]
      );
      cleanup.userIds.push(rows[0].user_id);
      return rows[0];
    };

    adminUser = await createTempUser('P2 Admin', `p2_admin_${ts}@wube.test`, 'admin');
    managerUser = await createTempUser('P2 Manager', `p2_mgr_${ts}@wube.test`, 'manager');
    staffUser = await createTempUser('P2 Staff', `p2_staff_${ts}@wube.test`, 'staff');
    retailerAUser = await createTempUser('P2 Retailer A', `p2_reta_${ts}@wube.test`, 'retailer');
    retailerBUser = await createTempUser('P2 Retailer B', `p2_retb_${ts}@wube.test`, 'retailer');
    suspendedRetailerUser = await createTempUser('P2 Suspended Ret', `p2_retsusp_${ts}@wube.test`, 'retailer');

    const { rows: [retA] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Adama St 1', 'Qebele 01', 80000, true, true)
       RETURNING retailer_id`,
      [retailerAUser.user_id, `P2 Shop A ${ts}`, `0951${String(ts).slice(-6)}`]
    );
    cleanup.retailerIds.push(retA.retailer_id);

    const { rows: [retB] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Adama St 2', 'Qebele 01', 80000, true, true)
       RETURNING retailer_id`,
      [retailerBUser.user_id, `P2 Shop B ${ts}`, `0952${String(ts).slice(-6)}`]
    );
    cleanup.retailerIds.push(retB.retailer_id);

    const { rows: [retSusp] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Adama St 3', 'Qebele 01', 0, false, false)
       RETURNING retailer_id`,
      [suspendedRetailerUser.user_id, `P2 Shop Susp ${ts}`, `0953${String(ts).slice(-6)}`]
    );
    cleanup.retailerIds.push(retSusp.retailer_id);

    const { rows: [retCashOnly] } = await query(
      `INSERT INTO retailers (business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, 'Adama Cash Only', 'Qebele 01', 0, true, false)
       RETURNING retailer_id`,
      [`P2 Cash Only ${ts}`, `0954${String(ts).slice(-6)}`]
    );
    cashOnlyRetailerId = retCashOnly.retailer_id;
    cleanup.retailerIds.push(cashOnlyRetailerId);

    adminToken = signUserToken(adminUser);
    managerToken = signUserToken(managerUser);
    staffToken = signUserToken(staffUser);
    retailerAToken = signUserToken(retailerAUser);
    retailerBToken = signUserToken(retailerBUser);
    suspendedRetailerToken = signUserToken(suspendedRetailerUser);

    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone, address, is_active)
       VALUES ($1, $2, 'Supply Ln', true) RETURNING supplier_id`,
      [`P2 Supplier ${ts}`, `0955${String(ts).slice(-6)}`]
    );
    supplierId = sup.supplier_id;
    cleanup.supplierIds.push(supplierId);

    const { rows: [cat] } = await query(
      `SELECT category_id FROM categories WHERE LOWER(name) = 'soft drinks' LIMIT 1`
    );
    const { rows: [brand] } = await query(
      `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`,
      [`P2Brand_${ts}`, cat.category_id]
    );
    cleanup.brandIds.push(brand.brand_id);

    const { rows: [prod] } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, reorder_level, is_active, active)
       VALUES ($1, $2, $3, NULL, $4, 5, true, true) RETURNING product_id`,
      [`P2 Cola ${ts}`, cat.category_id, brand.brand_id, productUnitPrice]
    );
    productId = prod.product_id;
    cleanup.productIds.push(productId);

    const { rows: zoneRows } = await query(
      `SELECT zone FROM delivery_rates WHERE is_active = true AND category_id = $1 ORDER BY zone LIMIT 1`,
      [cat.category_id]
    );
    qebeleZone = zoneRows[0]?.zone || 'Qebele 01';

    // Seed stock purchase via Admin API
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: productId, quantity: 60, unit_cost: 280, purchase_unit: 'Crate', expiry_date: '2029-12-31' }],
        amount_paid: 16800,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(purRes.success, true, JSON.stringify(purRes));
    purchaseId = purRes.data.purchase_id;
    cleanup.purchaseIds.push(purchaseId);

    const { rows: [batch] } = await query(
      `SELECT batch_id FROM stock_batches WHERE product_id = $1 AND quantity_on_hand > 0 ORDER BY batch_id DESC LIMIT 1`,
      [productId]
    );
    batchId = batch.batch_id;

    // Seed an expense for void test
    const expRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        description: `P2 Expense ${ts}`,
        amount: 250,
        category: 'Office & Admin',
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(expRes.success, true, JSON.stringify(expRes));
    expenseId = expRes.data.expense_id;
    cleanup.expenseIds.push(expenseId);

    // Snapshot existing company drivers before provisioning test driver logins
    const { rows: drvRows } = await query(
      `SELECT cd.company_driver_id, cd.full_name, cd.user_id, u.email, u.password, u.is_active,
              u.must_change_password, u.password_changed_at, u.token_version
       FROM company_drivers cd
       LEFT JOIN users u ON u.user_id = cd.user_id
       ORDER BY cd.company_driver_id`
    );
    origDriversSnapshot = drvRows;
    seidDriverRow = drvRows.find((d) => d.full_name === 'Seid');
    biniyamDriverRow = drvRows.find((d) => d.full_name === 'Biniyam');
    assert.ok(seidDriverRow && biniyamDriverRow, 'Expected official drivers Seid & Biniyam');
  });

  after(async () => {
    try {
      const ts = Date.now();
      for (const drv of origDriversSnapshot) {
        await query(
          `UPDATE company_drivers SET user_id = $1 WHERE company_driver_id = $2`,
          [drv.user_id, drv.company_driver_id]
        ).catch(() => {});
        if (drv.user_id) {
          await query(
            `UPDATE users
             SET email = $2, password = $3, is_active = $4,
                 must_change_password = $5, password_changed_at = $6, token_version = $7
             WHERE user_id = $1`,
            [
              drv.user_id,
              drv.email,
              drv.password,
              drv.is_active,
              drv.must_change_password,
              drv.password_changed_at,
              drv.token_version,
            ]
          ).catch(() => {});
        }
      }

      for (const uid of cleanup.ephemeralDriverUserIds) {
        if (!origDriversSnapshot.some((d) => d.user_id === uid)) {
          await query(
            `UPDATE users SET username = $1, email = $2, is_active = false WHERE user_id = $3`,
            [`p2_drv_cleanup_${uid}_${ts}`, `p2_drv_cleanup_${uid}_${ts}@wube.test`, uid]
          ).catch(() => {});
        }
      }

      if (cleanup.expenseIds.length > 0) {
        await query(`UPDATE expenses SET status = 'voided' WHERE expense_id = ANY($1::int[])`, [cleanup.expenseIds]).catch(() => {});
      }
      if (cleanup.damageIds.length > 0) {
        await query(`DELETE FROM damaged_stock WHERE damage_id = ANY($1::int[])`, [cleanup.damageIds]).catch(() => {});
      }
      if (cleanup.saleIds.length > 0) {
        await query(`DELETE FROM chapa_transactions WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
        await query(`DELETE FROM order_customer_updates WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
        await query(`UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = ANY($1::int[]) AND status = 'active'`, [cleanup.saleIds]).catch(() => {});
        await query(`UPDATE sales SET status = 'voided' WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
      }
      if (cleanup.purchaseIds.length > 0) {
        await query(`UPDATE purchases SET status = 'voided' WHERE purchase_id = ANY($1::int[])`, [cleanup.purchaseIds]).catch(() => {});
      }
      if (cleanup.productIds.length > 0) {
        await query(`UPDATE products SET is_active = false, active = false WHERE product_id = ANY($1::int[])`, [cleanup.productIds]).catch(() => {});
      }
      if (cleanup.brandIds.length > 0) {
        await query(`UPDATE brands SET is_active = false WHERE brand_id = ANY($1::int[])`, [cleanup.brandIds]).catch(() => {});
      }
      if (cleanup.supplierIds.length > 0) {
        await query(`UPDATE suppliers SET is_active = false WHERE supplier_id = ANY($1::int[])`, [cleanup.supplierIds]).catch(() => {});
      }
      if (cleanup.retailerIds.length > 0) {
        await query(`DELETE FROM carts WHERE retailer_id = ANY($1::int[])`, [cleanup.retailerIds]).catch(() => {});
        await query(`UPDATE retailers SET is_active = false WHERE retailer_id = ANY($1::int[])`, [cleanup.retailerIds]).catch(() => {});
      }
      if (cleanup.userIds.length > 0) {
        await query(
          `UPDATE users SET is_active = false, username = CONCAT('p2_arch_', user_id, '_', $2), email = CONCAT('p2_arch_', user_id, '_', $2, '@wube.test')
           WHERE user_id = ANY($1::int[])`,
          [cleanup.userIds, String(ts)]
        ).catch(() => {});
      }
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  });

  test('1. Unauthenticated requests receive 401 across protected endpoints', async () => {
    const protectedEndpoints = [
      ['GET', '/api/auth/me'],
      ['GET', '/api/auth/users'],
      ['POST', '/api/auth/change-password'],
      ['GET', '/api/reports/overview'],
      ['GET', '/api/reports/cash-flow'],
      ['GET', '/api/reports/balance'],
      ['GET', '/api/expenses'],
      ['GET', '/api/withdrawals'],
      ['GET', '/api/purchases'],
      ['GET', '/api/sales'],
      ['GET', '/api/stock/kpis'],
      ['GET', '/api/retailers/summary'],
      ['GET', '/api/online/deliveries'],
      ['POST', '/api/assistant/chat'],
      ['POST', '/api/assistant/run'],
      ['GET', '/api/chapa/verify/nonexistent-tx-ref'],
    ];

    for (const [method, endpoint] of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method !== 'GET' ? { body: JSON.stringify({}) } : {}),
      });
      assert.equal(res.status, 401, `${method} ${endpoint} should require auth (401)`);
    }
  });

  test('2. Manager permissions: retains P&L/operations, blocked from user management & owner cash across REST and Gemini AI', async () => {
    // Manager allowed operational/financial endpoints
    const okRes = await Promise.all([
      fetch(`${baseUrl}/api/reports/overview`, { headers: { Authorization: `Bearer ${managerToken}` } }),
      fetch(`${baseUrl}/api/reports/financial-statement`, { headers: { Authorization: `Bearer ${managerToken}` } }),
      fetch(`${baseUrl}/api/reports/dashboard`, { headers: { Authorization: `Bearer ${managerToken}` } }),
      fetch(`${baseUrl}/api/reports/snapshots`, { headers: { Authorization: `Bearer ${managerToken}` } }),
    ]);
    for (const r of okRes) assert.equal(r.status, 200);

    const overviewJson = await okRes[0].json();
    const financialJson = await okRes[1].json();
    const dashJson = await okRes[2].json();
    const snapJson = await okRes[3].json();

    assert.equal('available_cash' in overviewJson.data.kpis, false, 'Manager overview KPIs must omit available_cash');
    assert.equal('owner_withdrawals' in overviewJson.data.kpis, false, 'Manager overview KPIs must omit owner_withdrawals');
    assert.ok('net_profit' in overviewJson.data.kpis);
    assert.ok('operating_expenses' in overviewJson.data.kpis);

    assert.equal('cash_flow_statement' in financialJson.data, false, 'Manager financial statement must omit cash_flow_statement');
    assert.equal('available_cash' in (financialJson.data.balance_sheet || {}), false, 'Manager balance_sheet must omit available_cash');
    assert.equal('available_cash' in dashJson.data, false, 'Manager dashboard-kpis must omit available_cash');
    if (Array.isArray(snapJson.data) && snapJson.data.length > 0) {
      assert.equal('cash_flow' in snapJson.data[0], false, 'Manager monthly snapshots must omit cash_flow');
      assert.equal('cash_in' in snapJson.data[0], false);
      assert.equal('cash_out' in snapJson.data[0], false);
    }

    // Strict 403 denials for Manager
    const mgrForbidden = [
      ['GET', '/api/auth/users'],
      ['POST', '/api/auth/users', { username: 'nope', email: 'nope@wube.test', full_name: 'Nope', role: 'staff' }],
      ['GET', '/api/withdrawals'],
      ['POST', '/api/withdrawals', { amount: 100, notes: 'x' }],
      ['POST', `/api/expenses/${expenseId}/void`, { reason: 'manager attempt' }],
      ['GET', '/api/reports/cash-flow'],
      ['GET', '/api/reports/balance'],
      ['POST', '/api/reports/close-month', { month: '2026-12-01' }],
      ['GET', '/api/reports/export/cash-flow'],
      ['POST', `/api/retailers/${cashOnlyRetailerId}/approve`, { is_approved: true, credit_limit: 1000 }],
      ['PATCH', `/api/retailers/${cashOnlyRetailerId}/toggle-status`],
    ];
    for (const [method, url, body] of mgrForbidden) {
      const r = await fetch(`${baseUrl}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(r.status, 403, `Manager should get 403 on ${method} ${url}`);
    }

    // Manager cannot authorize credit on cash-only retailer even if authorize_credit: true
    const { rows: [pInfo] } = await query(
      `SELECT p.name, c.name AS cat_name, b.name AS brand_name
       FROM products p JOIN categories c ON c.category_id = p.category_id LEFT JOIN brands b ON b.brand_id = p.brand_id
       WHERE p.product_id = $1`,
      [productId]
    );
    const mgrCreditBypass = await fetch(`${baseUrl}/api/sales/quick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        category: pInfo.cat_name,
        brand: pInfo.brand_name,
        product: pInfo.name,
        quantity_crate: 1,
        price: productUnitPrice,
        customer_name: 'Cash Only',
        customer_phone: '0900112233',
        retailer_id: cashOnlyRetailerId,
        amount_paid: 0,
        payment_method: 'cash',
        authorize_credit: true,
      }),
    });
    assert.equal(mgrCreditBypass.status, 403);

    // Gemini AI parity for Manager
    const mgrToolsRes = await fetch(`${baseUrl}/api/assistant/tools`, {
      headers: { Authorization: `Bearer ${managerToken}` },
    }).then((r) => r.json());
    const mgrToolNames = (mgrToolsRes.data?.tools || []).map((t) => t.name);
    for (const restrictedTool of ['get_cash_flow', 'get_business_balance', 'get_owner_withdrawals']) {
      assert.equal(mgrToolNames.includes(restrictedTool), false, `Manager tools must exclude ${restrictedTool}`);
      const runRestricted = await fetch(`${baseUrl}/api/assistant/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
        body: JSON.stringify({ tool: restrictedTool, params: {} }),
      });
      assert.equal(runRestricted.status, 403);
    }

    const mgrOverviewTool = await assistantService.runTool(
      'get_business_overview',
      { period: 'this_month' },
      { user_id: managerUser.user_id, role: 'manager' }
    );
    assert.equal('available_cash' in mgrOverviewTool.kpis, false);
    assert.equal('owner_withdrawals' in mgrOverviewTool.kpis, false);

    const adminOverviewTool = await assistantService.runTool(
      'get_business_overview',
      { period: 'this_month' },
      { user_id: adminUser.user_id, role: 'admin' }
    );
    assert.equal('available_cash' in adminOverviewTool.kpis, true);
    assert.equal('owner_withdrawals' in adminOverviewTool.kpis, true);
  });

  test('3. Staff permissions: preserves allowed operational reads/intake, redacts financial costs, blocks quick-sale custom price tampering', async () => {
    // Allowed operational reads remain HTTP 200
    for (const url of [
      '/api/suppliers',
      '/api/purchases',
      '/api/stock/kpis',
      '/api/stock/by-batch',
      '/api/stock/damages/summary',
      '/api/stock/damages',
      '/api/retailers',
      '/api/sales/pos-catalog',
    ]) {
      const r = await fetch(`${baseUrl}${url}`, { headers: { Authorization: `Bearer ${staffToken}` } });
      assert.equal(r.status, 200, `Staff operational endpoint ${url} must remain 200`);
    }

    // Verify redaction on Staff purchase & stock responses
    const staffPurList = await fetch(`${baseUrl}/api/purchases`, { headers: { Authorization: `Bearer ${staffToken}` } }).then((r) => r.json());
    const purRow = staffPurList.data.find((p) => p.purchase_id === purchaseId);
    assert.ok(purRow);
    for (const k of ['total_cost', 'amount_paid', 'balance', 'payment_status', 'payments']) {
      assert.equal(k in purRow, false, `Staff GET /purchases must omit ${k}`);
    }
    if (Array.isArray(purRow.items) && purRow.items.length > 0) {
      assert.equal('unit_cost' in purRow.items[0], false);
      assert.equal('line_total' in purRow.items[0], false);
    }

    const staffStockKpis = await fetch(`${baseUrl}/api/stock/kpis`, { headers: { Authorization: `Bearer ${staffToken}` } }).then((r) => r.json());
    assert.equal('total_inventory_value' in staffStockKpis.data, false);
    assert.equal('sellable_inventory_value' in staffStockKpis.data, false);

    const staffBatches = await fetch(`${baseUrl}/api/stock/by-batch`, { headers: { Authorization: `Bearer ${staffToken}` } }).then((r) => r.json());
    const bRow = staffBatches.data.find((b) => b.batch_id === batchId);
    assert.ok(bRow);
    assert.equal('unit_cost' in bRow, false);
    assert.equal('batch_value' in bRow, false);

    // Staff cannot enter purchase with amount_paid > 0 (403)
    const staffPaidPur = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: productId, quantity: 2, unit_cost: 280, purchase_unit: 'Crate', expiry_date: '2029-12-31' }],
        amount_paid: 100,
        payment_method: 'cash',
      }),
    });
    assert.equal(staffPaidPur.status, 403);

    // Staff CAN enter purchase with amount_paid = 0, and response redacts costs
    const staffUnpaidPur = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: productId, quantity: 2, unit_cost: 280, purchase_unit: 'Crate', expiry_date: '2029-12-31' }],
        amount_paid: 0,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(staffUnpaidPur.success, true, JSON.stringify(staffUnpaidPur));
    cleanup.purchaseIds.push(staffUnpaidPur.data.purchase_id);
    assert.equal('total_cost' in staffUnpaidPur.data, false);

    // Staff CAN report damaged stock, CANNOT approve/reject
    const dmgRes = await fetch(`${baseUrl}/api/stock/damages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({
        batch_id: batchId,
        product_id: productId,
        quantity: 1,
        reason: 'Broken',
      }),
    }).then((r) => r.json());
    assert.equal(dmgRes.success, true, JSON.stringify(dmgRes));
    pendingDamageId = dmgRes.data.damage_id;
    cleanup.damageIds.push(pendingDamageId);
    assert.equal('unit_cost' in dmgRes.data, false);
    assert.equal('damage_value' in dmgRes.data, false);

    // Staff strict 403 endpoints
    const staffForbidden = [
      ['GET', '/api/auth/users'],
      ['GET', '/api/reports/overview'],
      ['GET', '/api/reports/financial-statement'],
      ['GET', '/api/reports/cash-flow'],
      ['GET', '/api/reports/balance'],
      ['GET', '/api/reports/dashboard'],
      ['GET', '/api/reports/snapshots'],
      ['GET', '/api/expenses'],
      ['POST', '/api/expenses', { description: 'x', amount: 10, category: 'Office & Admin' }],
      ['GET', '/api/withdrawals'],
      ['POST', '/api/products', { name: 'x', category_id: 1, price: 100 }],
      ['PUT', `/api/products/${productId}`, { price: 1 }],
      ['DELETE', `/api/products/${productId}`],
      ['POST', '/api/suppliers', { name: 'Bad', phone: '0999888777' }],
      ['PUT', `/api/suppliers/${supplierId}`, { name: 'Hijack' }],
      ['GET', `/api/suppliers/${supplierId}/analytics`],
      ['GET', '/api/purchases/balance'],
      ['GET', '/api/purchases/supplier-debt'],
      ['GET', '/api/purchases/supplier-payments/list'],
      ['POST', '/api/purchases/supplier-payments', { supplier_id: supplierId, amount: 10, method: 'cash' }],
      ['POST', `/api/purchases/${purchaseId}/payments`, { amount: 10, method: 'cash' }],
      ['POST', `/api/purchases/${purchaseId}/void`, { reason: 'staff' }],
      ['GET', '/api/sales/balance'],
      ['POST', `/api/stock/damages/${pendingDamageId}/approve`],
      ['POST', `/api/stock/damages/${pendingDamageId}/reject`],
      ['GET', '/api/retailers/summary'],
      ['GET', '/api/retailers/debt'],
      ['GET', '/api/retailers/payment-overview'],
      ['GET', `/api/retailers/${cashOnlyRetailerId}/analytics`],
      ['PUT', `/api/retailers/${cashOnlyRetailerId}`, { business_name: 'Hacked' }],
      ['POST', `/api/retailers/${cashOnlyRetailerId}/approve`, { is_approved: true, credit_limit: 500 }],
      ['PATCH', `/api/retailers/${cashOnlyRetailerId}/toggle-status`],
    ];
    for (const [method, url, body] of staffForbidden) {
      const r = await fetch(`${baseUrl}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      assert.equal(r.status, 403, `Staff must receive 403 on ${method} ${url}`);
    }

    // Staff cannot override selling price via quick-sale API
    const { rows: [prodMeta] } = await query(
      `SELECT p.name, c.name AS cat_name, b.name AS brand_name, p.unit_price
       FROM products p JOIN categories c ON c.category_id = p.category_id LEFT JOIN brands b ON b.brand_id = p.brand_id
       WHERE p.product_id = $1`,
      [productId]
    );
    const tamperedQuickSale = await fetch(`${baseUrl}/api/sales/quick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({
        category: prodMeta.cat_name,
        brand: prodMeta.brand_name,
        product: prodMeta.name,
        quantity_crate: 1,
        price: 5.0,
        customer_name: 'Quick Cust',
        customer_phone: '0911223300',
        amount_paid: 5.0,
        payment_method: 'cash',
      }),
    });
    assert.equal(tamperedQuickSale.status, 403, 'Staff quick-sale price tampering must return 403');

    // Gemini AI restrictions for Staff
    for (const restrictedTool of ['get_business_overview', 'get_expense_breakdown', 'get_supplier_balances', 'get_monthly_profitability', 'get_purchase_summary', 'get_cash_flow']) {
      const r = await fetch(`${baseUrl}/api/assistant/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
        body: JSON.stringify({ tool: restrictedTool, params: {} }),
      });
      assert.equal(r.status, 403, `Staff must be blocked from AI tool ${restrictedTool}`);
    }
  });

  test('4. Password lifecycle: CSPRNG creation, forced rotation on first login, token_version revocation, admin reset & self-deactivation protection', async () => {
    // Self-deactivation guard for Admin
    const selfDeact = await fetch(`${baseUrl}/api/auth/users/${adminUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(selfDeact.status, 403);

    // Admin creates temporary staff user via CSPRNG generator
    const tempEmail = `p2_temp_staff_${Date.now()}@wube.test`;
    const tempUsername = `p2_temp_${Date.now()}`;
    const createRes = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        username: tempUsername,
        email: tempEmail,
        full_name: 'Temp Lifecycle User',
        role: 'staff',
        generate_temporary_password: true,
      }),
    }).then((r) => r.json());
    assert.equal(createRes.success, true, JSON.stringify(createRes));
    assert.ok(createRes.temporary_password && createRes.temporary_password.length >= 12);
    assert.equal('password' in createRes.data, false);
    assert.equal(createRes.data.must_change_password, true);
    cleanup.userIds.push(createRes.data.user_id);

    // Login with generated temporary password
    const tempLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: tempUsername, password: createRes.temporary_password }),
    }).then((r) => r.json());
    assert.equal(tempLogin.success, true);
    assert.equal(tempLogin.data.user.must_change_password, true);
    const oldTempToken = tempLogin.data.token;

    // Operational API is blocked until password change completes, while /auth/me succeeds
    const blockedOp = await fetch(`${baseUrl}/api/stock/kpis`, {
      headers: { Authorization: `Bearer ${oldTempToken}` },
    });
    assert.equal(blockedOp.status, 403);
    assert.equal((await blockedOp.json()).code, 'PASSWORD_CHANGE_REQUIRED');

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${oldTempToken}` },
    });
    assert.equal(meRes.status, 200);

    // Reject weak / same / wrong current password on change-password
    const wrongCurrent = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldTempToken}` },
      body: JSON.stringify({ current_password: 'WrongPassword1!', new_password: 'StrongPassword99!' }),
    });
    assert.equal(wrongCurrent.status, 401);

    const samePass = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldTempToken}` },
      body: JSON.stringify({ current_password: createRes.temporary_password, new_password: createRes.temporary_password }),
    });
    assert.equal(samePass.status, 400);

    // Valid password change issues new token and revokes oldTempToken immediately
    const rotatedPass = `Rotated_${crypto.randomBytes(6).toString('hex')}!9`;
    const chRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${oldTempToken}` },
      body: JSON.stringify({ current_password: createRes.temporary_password, new_password: rotatedPass }),
    }).then((r) => r.json());
    assert.equal(chRes.success, true, JSON.stringify(chRes));
    assert.equal(chRes.data.user.must_change_password, false);
    const newActiveToken = chRes.data.token;

    const revokedOldRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${oldTempToken}` },
    });
    assert.equal(revokedOldRes.status, 401, 'Old JWT must be revoked after password change');

    const newActiveOp = await fetch(`${baseUrl}/api/stock/kpis`, {
      headers: { Authorization: `Bearer ${newActiveToken}` },
    });
    assert.equal(newActiveOp.status, 200);

    // Admin password reset revokes newActiveToken and forces change again
    const resetRes = await fetch(`${baseUrl}/api/auth/users/${createRes.data.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ generate_temporary_password: true }),
    }).then((r) => r.json());
    assert.equal(resetRes.success, true);
    assert.ok(resetRes.temporary_password);
    assert.equal(resetRes.data.must_change_password, true);

    const revokedAfterAdminReset = await fetch(`${baseUrl}/api/stock/kpis`, {
      headers: { Authorization: `Bearer ${newActiveToken}` },
    });
    assert.equal(revokedAfterAdminReset.status, 401, 'Active token must be revoked after Admin password reset');
  });

  test('5. Driver isolation, catalog/financial restrictions, suspended retailer enforcement & cross-retailer ownership checks', async () => {
    // Suspended retailer login / API blocked (403)
    const suspMe = await fetch(`${baseUrl}/api/online/orders`, {
      headers: { Authorization: `Bearer ${suspendedRetailerToken}` },
    });
    assert.equal(suspMe.status, 403);

    // Provision temporary Seid & Biniyam logins for isolation checks
    const seidTemp = `SeidP2_${crypto.randomBytes(6).toString('hex')}!9`;
    const binTemp = `BinP2_${crypto.randomBytes(6).toString('hex')}!9`;
    const seidEmail = `p2.seid.${Date.now()}@wube.test`;
    const binEmail = `p2.bin.${Date.now()}@wube.test`;

    const provS = await fetch(`${baseUrl}/api/online/drivers/${seidDriverRow.company_driver_id}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: seidEmail, password: seidTemp }),
    }).then((r) => r.json());
    assert.equal(provS.success, true);
    cleanup.ephemeralDriverUserIds.push(provS.data.user_id);

    const provB = await fetch(`${baseUrl}/api/online/drivers/${biniyamDriverRow.company_driver_id}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: binEmail, password: binTemp }),
    }).then((r) => r.json());
    assert.equal(provB.success, true);
    cleanup.ephemeralDriverUserIds.push(provB.data.user_id);

    // Login & rotate passwords
    const lS = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: seidEmail, password: seidTemp }),
    }).then((r) => r.json());
    const rS = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${lS.data.token}` },
      body: JSON.stringify({ current_password: seidTemp, new_password: `New_${seidTemp}` }),
    }).then((r) => r.json());
    seidToken = rS.data.token;

    const lB = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: binEmail, password: binTemp }),
    }).then((r) => r.json());
    const rB = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${lB.data.token}` },
      body: JSON.stringify({ current_password: binTemp, new_password: `New_${binTemp}` }),
    }).then((r) => r.json());
    biniyamToken = rB.data.token;

    // Place paid owner_delivery order as Retailer A and assign exclusively to Biniyam
    const ordRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerAToken}` },
      body: JSON.stringify({
        items: [{ product_id: productId, quantity: 2 }],
        delivery_type: 'owner_delivery',
        transport_option: 'company_vehicle',
        delivery_zone: qebeleZone,
        delivery_subcity: 'Bole',
        delivery_landmark: 'Central Square',
        delivery_address: 'Bole, Central Square',
        customer_name: 'Retailer A Buyer',
        customer_phone: '0951000011',
        payment_method: 'chapa',
        client_order_key: crypto.randomUUID(),
      }),
    }).then((r) => r.json());
    assert.equal(ordRes.success, true, JSON.stringify(ordRes));
    orderBId = ordRes.data.sale_id;
    cleanup.saleIds.push(orderBId);

    // Cross-retailer ownership checks (Retailer B cannot read, cancel, init, or verify Retailer A's order)
    const fakeTxRef = `WUBE-P2-${orderBId}-${crypto.randomUUID().slice(0, 8)}`;
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, amount, currency, status, idempotency_key)
       VALUES ($1, $2, $3, 'ETB', 'pending', $4)`,
      [orderBId, fakeTxRef, Number(ordRes.data.total || productUnitPrice), crypto.randomUUID()]
    );

    const crossDetail = await fetch(`${baseUrl}/api/online/orders/${orderBId}`, {
      headers: { Authorization: `Bearer ${retailerBToken}` },
    });
    assert.equal(crossDetail.status, 404);

    const crossCancel = await fetch(`${baseUrl}/api/online/orders/${orderBId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerBToken}` },
    });
    assert.ok([403, 404].includes(crossCancel.status));

    const crossInit = await fetch(`${baseUrl}/api/chapa/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerBToken}` },
      body: JSON.stringify({ sale_id: orderBId }),
    });
    assert.equal(crossInit.status, 403);

    const crossVerify = await fetch(`${baseUrl}/api/chapa/verify/${encodeURIComponent(fakeTxRef)}`, {
      headers: { Authorization: `Bearer ${retailerBToken}` },
    });
    assert.equal(crossVerify.status, 403);

    // D4: Driver assignment is allowed on paid order BEFORE stock leaves warehouse
    await query(
      `UPDATE stock_reservations SET is_confirmed = true, expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [orderBId]
    );
    await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [orderBId]);

    const assignRes = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: biniyamDriverRow.company_driver_id, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(assignRes.success, true);

    // Seid is denied access to Biniyam's order across list/detail/status/delivered
    const seidOrders = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${seidToken}` },
    }).then((r) => r.json());
    assert.equal(seidOrders.data.items.some((x) => x.sale_id === orderBId), false);

    const seidDetail = await fetch(`${baseUrl}/api/online/deliveries/order/${orderBId}`, {
      headers: { Authorization: `Bearer ${seidToken}` },
    });
    assert.equal(seidDetail.status, 403);

    const seidStatus = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${seidToken}` },
      body: JSON.stringify({ status: 'out_for_delivery', by_sale: true }),
    });
    assert.equal(seidStatus.status, 403);

    const seidDelivered = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/delivered`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${seidToken}` },
    });
    assert.ok([403, 404].includes(seidDelivered.status));

    // Driver allowed to browse online ordering catalog & delivery rates, blocked from admin/financial routes
    for (const allowedUrl of ['/api/online/catalog', '/api/catalogue/delivery-rates']) {
      const okRes = await fetch(`${baseUrl}${allowedUrl}`, {
        headers: { Authorization: `Bearer ${biniyamToken}` },
      });
      assert.equal(okRes.status, 200, `Driver must get 200 on ${allowedUrl} for authenticated ordering`);
    }
    for (const [method, url] of [
      ['GET', '/api/catalogue/products'],
      ['GET', `/api/catalogue/products/${productId}`],
      ['GET', '/api/reports/overview'],
      ['GET', '/api/payments'],
      ['GET', '/api/sales'],
      ['GET', '/api/expenses'],
      ['GET', '/api/withdrawals'],
      ['GET', '/api/auth/users'],
    ]) {
      const r = await fetch(`${baseUrl}${url}`, {
        method,
        headers: { Authorization: `Bearer ${biniyamToken}` },
      });
      assert.equal(r.status, 403, `Driver must get 403 on ${method} ${url}`);
    }

    // Driver cannot pass raw status 'cancelled' (403); Admin raw 'cancelled' rejected via 422 workflow guard
    const rawCancelDrv = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${biniyamToken}` },
      body: JSON.stringify({ status: 'cancelled', by_sale: true }),
    });
    assert.equal(rawCancelDrv.status, 403);

    const rawCancelAdmin = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'cancelled', by_sale: true }),
    });
    assert.equal(rawCancelAdmin.status, 422);

    // Biniyam gets ONLY non-financial delivery data on detail & mutations
    const binDetail = await fetch(`${baseUrl}/api/online/deliveries/order/${orderBId}`, {
      headers: { Authorization: `Bearer ${biniyamToken}` },
    }).then((r) => r.json());
    assert.equal(binDetail.success, true);
    assert.equal(binDetail.data.is_dispatch_eligible, true);
    for (const hiddenKey of [
      'subtotal',
      'delivery_fee',
      'total',
      'payment_status',
      'amount_paid',
      'refund_status',
      'refund_amount',
      'chapa_attempts',
      'pending_customer_requests',
      'awaiting_payment',
      'pending_requests_count',
    ]) {
      assert.equal(hiddenKey in binDetail.data, false, `Driver detail must omit ${hiddenKey}`);
    }
    if (Array.isArray(binDetail.data.items) && binDetail.data.items.length > 0) {
      assert.equal('unit_price' in binDetail.data.items[0], false);
      assert.equal('line_total' in binDetail.data.items[0], false);
    }

    const binOut = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${biniyamToken}` },
      body: JSON.stringify({ status: 'out_for_delivery', note: 'On route', by_sale: true }),
    }).then((r) => r.json());
    assert.equal(binOut.success, true);
    assert.equal(binOut.data.status, 'out_for_delivery');

    // D4: Reassigning driver after stock has left warehouse (out_for_delivery) must fail 409 DRIVER_ASSIGNMENT_LOCKED
    const lockedAssign = await fetch(`${baseUrl}/api/online/deliveries/${orderBId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seidDriverRow.company_driver_id, by_sale: true }),
    });
    assert.equal(lockedAssign.status, 409);
  });
});
