'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

function signToken(user) {
  return jwt.sign(
    { userId: user.user_id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

describe('Phase 1: Supplier Phone Workflow, Duplicate Product Guard & Purchase Unit Enforcement', () => {
  let server;
  let baseUrl;
  let adminToken;
  const cleanup = { userIds: [], supplierIds: [], productIds: [], purchaseIds: [] };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'phase1-purchase-supplier.test.js' });

    const uniq = Date.now();
    const uRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Phase1 Admin', 'admin', true) RETURNING user_id, role`,
      [`p1_adm_${uniq}`, `p1_adm_${uniq}@test.local`]
    );
    cleanup.userIds.push(uRes.rows[0].user_id);
    adminToken = signToken(uRes.rows[0]);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const pid of cleanup.purchaseIds) {
      await fetch(`${baseUrl}/api/purchases/${pid}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Phase 1 test cleanup' }),
      }).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const prodId of cleanup.productIds) {
      await query('UPDATE products SET active = false, is_active = false WHERE product_id = $1', [prodId]);
    }
    for (const supId of cleanup.supplierIds) {
      await query('UPDATE suppliers SET is_active = false WHERE supplier_id = $1', [supId]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('Supplier can be created with phone only, normalized, searched by partial phone, and reused on duplicate phone', async () => {
    const suffix = String(Date.now()).slice(-7);
    const phoneLocal = `091${suffix}`;
    const phoneIntl = `+25191${suffix}`;

    // 1. Create with phone only (no name) using +251 format -> normalized to 091...
    const c1 = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ phone: phoneIntl }),
    });
    assert.equal(c1.status, 201);
    const j1 = await c1.json();
    cleanup.supplierIds.push(j1.data.supplier_id);
    assert.equal(j1.data.phone, phoneLocal);
    assert.equal(j1.data.name, phoneLocal);

    // 2. Partial phone search finds it
    const sRes = await fetch(`${baseUrl}/api/suppliers?q=${encodeURIComponent(suffix.slice(-4))}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(sRes.success, true);
    assert.ok(sRes.data.some((s) => s.supplier_id === j1.data.supplier_id));

    // 3. Creating again with 091... reuses the same supplier_id
    const c2 = await fetch(`${baseUrl}/api/suppliers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ phone: phoneLocal, name: 'Duplicate Attempt' }),
    });
    const j2 = await c2.json();
    assert.equal(j2.success, true);
    assert.equal(j2.data.supplier_id, j1.data.supplier_id);
    assert.equal(j2.data.reused, true);
  });

  test('Duplicate product is blocked and purchase enforces category unit + creates stock batches & movements', async () => {
    const uniq = Date.now();
    // Brand 18 = One (category 1 = Water)
    const prodRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 1,
        brand_id: 18,
        name: `Test One Water ${uniq}`,
        size: '2L',
        container: 'pet',
      }),
    });
    assert.equal(prodRes.status, 201);
    const prodJson = await prodRes.json();
    const waterProdId = prodJson.data.product_id;
    cleanup.productIds.push(waterProdId);

    // Duplicate same category, brand, name, size -> 409
    const dupRes = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category_id: 1,
        brand_id: 18,
        name: `Test One Water ${uniq}`,
        size: '2L',
      }),
    });
    assert.equal(dupRes.status, 409);

    const supId = cleanup.supplierIds[0];

    // Water purchased by Crate must fail (422)
    const badUnitRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [
          {
            product_id: waterProdId,
            quantity: 10,
            purchase_unit: 'Crate',
            unit_cost: 150,
            expiry_date: '2027-12-31',
          },
        ],
        amount_paid: 0,
      }),
    });
    assert.equal(badUnitRes.status, 422);

    // Water purchased by Dozen succeeds and creates stock_batches + stock_movements
    const goodPurRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [
          {
            product_id: waterProdId,
            quantity: 10,
            purchase_unit: 'Dozen',
            unit_cost: 150,
            expiry_date: '2027-12-31',
          },
        ],
        amount_paid: 500,
        payment_method: 'cash',
      }),
    });
    assert.equal(goodPurRes.status, 201);
    const purJson = await goodPurRes.json();
    const purchaseId = purJson.data.purchase_id;
    cleanup.purchaseIds.push(purchaseId);

    assert.equal(Number(purJson.data.total_cost), 1500);
    assert.equal(Number(purJson.data.amount_paid), 500);
    assert.equal(purJson.data.payment_status, 'partial');

    const { rows: batches } = await query(
      `SELECT sb.quantity_on_hand, sb.stock_unit
       FROM stock_batches sb
       JOIN purchase_items pi ON pi.item_id = sb.purchase_item_id
       WHERE pi.purchase_id = $1`,
      [purchaseId]
    );
    assert.equal(batches.length, 1);
    assert.equal(Number(batches[0].quantity_on_hand), 10);
    assert.equal(batches[0].stock_unit, 'Dozen');

    const { rows: moves } = await query(
      `SELECT movement_type, quantity, unit
       FROM stock_movements
       WHERE reference_type = 'purchase' AND reference_id = $1`,
      [purchaseId]
    );
    assert.equal(moves.length, 1);
    assert.equal(moves[0].movement_type, 'purchase');
    assert.equal(Number(moves[0].quantity), 10);
    assert.equal(moves[0].unit, 'Dozen');
  });

  test('Auto-resolves missing Water/Juice variants without manual catalogue step and settles Full/Half/Credit accurately', async () => {
    const supId = cleanup.supplierIds[0];

    // Check if Water -> Dega -> 1L already exists before test
    const beforeDega1L = await query(
      `SELECT product_id FROM products WHERE category_id = 1 AND brand_id = 17 AND size = '1L' AND is_active = true AND active = true`
    );

    // Purchase Water -> Dega -> 1L (product_id omitted -> auto-resolve/create) with Full Cash (100%)
    const resFull = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [
          {
            category: 'Water',
            brand: 'Dega',
            size: '1L',
            quantity: 5,
            purchase_unit: 'Dozen',
            unit_cost: 210.5,
            expiry_date: '2027-12-31',
          },
        ],
        amount_paid: 1052.5,
        payment_method: 'cash',
      }),
    });
    assert.equal(resFull.status, 201);
    const fullJson = await resFull.json();
    cleanup.purchaseIds.push(fullJson.data.purchase_id);
    assert.equal(Number(fullJson.data.total_cost), 1052.5);
    assert.equal(Number(fullJson.data.amount_paid), 1052.5);
    assert.equal(fullJson.data.payment_status, 'paid');

    const afterDega1L = await query(
      `SELECT product_id, name, size, category, brand FROM products WHERE category_id = 1 AND brand_id = 17 AND size = '1L' AND is_active = true AND active = true`
    );
    assert.equal(afterDega1L.rows.length, 1);
    const resolvedDega1LId = afterDega1L.rows[0].product_id;
    if (beforeDega1L.rows.length === 0) {
      cleanup.productIds.push(resolvedDega1LId);
    }

    // Second purchase of Water -> Dega -> 1L must REUSE same product_id (no duplicate!)
    // Also test Half Payment (50%) on Juice -> Alang -> 0.5L + Soft Drinks -> Pepsi (id=5)
    const beforeAlang05 = await query(
      `SELECT product_id FROM products WHERE category_id = 13 AND brand_id = 22 AND size = '0.5L' AND is_active = true AND active = true`
    );

    const resHalf = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [
          {
            category: 'Water',
            brand: 'Dega',
            size: '1L',
            quantity: 2,
            purchase_unit: 'Dozen',
            unit_cost: 200,
            expiry_date: '2027-12-31',
          },
          {
            category: 'Juice',
            brand: 'Alang',
            size: '0.5L',
            quantity: 4,
            purchase_unit: 'Dozen',
            unit_cost: 250,
            expiry_date: '2027-12-31',
          },
          {
            product_id: 5,
            quantity: 10,
            purchase_unit: 'Crate',
            unit_cost: 40,
            expiry_date: '2027-12-31',
          },
        ],
        amount_paid: 900, // 50% of (400 + 1000 + 400 = 1800)
        payment_method: 'bank',
        payment_reference: 'TRX-HALF-1',
      }),
    });
    assert.equal(resHalf.status, 201);
    const halfJson = await resHalf.json();
    cleanup.purchaseIds.push(halfJson.data.purchase_id);
    assert.equal(Number(halfJson.data.total_cost), 1800);
    assert.equal(Number(halfJson.data.amount_paid), 900);
    assert.equal(halfJson.data.payment_status, 'partial');

    const afterDega1LAgain = await query(
      `SELECT product_id FROM products WHERE category_id = 1 AND brand_id = 17 AND size = '1L' AND is_active = true AND active = true`
    );
    assert.equal(afterDega1LAgain.rows.length, 1);
    assert.equal(afterDega1LAgain.rows[0].product_id, resolvedDega1LId);

    const afterAlang05 = await query(
      `SELECT product_id FROM products WHERE category_id = 13 AND brand_id = 22 AND size = '0.5L' AND is_active = true AND active = true`
    );
    assert.equal(afterAlang05.rows.length, Math.max(1, beforeAlang05.rows.length));
    if (beforeAlang05.rows.length === 0) {
      cleanup.productIds.push(afterAlang05.rows[0].product_id);
    }

    // Water -> One -> 2L (0 rows initially -> auto-creates 1)
    const beforeOne2L = await query(
      `SELECT product_id FROM products WHERE category_id = 1 AND brand_id = 18 AND size = '2L' AND is_active = true AND active = true`
    );
    const resOne2L = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [
          { category: 'Water', brand: 'One', size: '2L', quantity: 3, purchase_unit: 'Dozen', unit_cost: 190, expiry_date: '2027-12-31' },
        ],
        amount_paid: 0,
      }),
    });
    assert.equal(resOne2L.status, 201);
    const one2LJson = await resOne2L.json();
    cleanup.purchaseIds.push(one2LJson.data.purchase_id);
    const afterOne2L = await query(
      `SELECT product_id FROM products WHERE category_id = 1 AND brand_id = 18 AND size = '2L' AND is_active = true AND active = true`
    );
    assert.equal(afterOne2L.rows.length, Math.max(1, beforeOne2L.rows.length));
    if (beforeOne2L.rows.length === 0) {
      cleanup.productIds.push(afterOne2L.rows[0].product_id);
    }

    // Full Credit (0%) + reject negative / over-payment
    const resNeg = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [{ product_id: 5, quantity: 1, purchase_unit: 'Crate', unit_cost: 40, expiry_date: '2027-12-31' }],
        amount_paid: -10,
      }),
    });
    assert.equal(resNeg.status, 400);

    const resOver = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [{ product_id: 5, quantity: 1, purchase_unit: 'Crate', unit_cost: 40, expiry_date: '2027-12-31' }],
        amount_paid: 100,
      }),
    });
    assert.equal(resOver.status, 422);

    const resCredit = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supId,
        items: [{ product_id: 5, quantity: 2, purchase_unit: 'Crate', unit_cost: 40, expiry_date: '2027-12-31' }],
        amount_paid: 0,
      }),
    });
    assert.equal(resCredit.status, 201);
    const creditJson = await resCredit.json();
    cleanup.purchaseIds.push(creditJson.data.purchase_id);
    assert.equal(Number(creditJson.data.total_cost), 80);
    assert.equal(Number(creditJson.data.amount_paid), 0);
    assert.equal(creditJson.data.payment_status, 'unpaid');
  });
});
