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
const reportService = require('../services/report.service');

function signToken(user) {
  return jwt.sign({ userId: user.user_id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

describe('Phase 4 Financial Hardening — Void Reversals, Quick Sales, Withdrawals & POS Zones', () => {
  let server;
  let baseUrl;
  let adminUser;
  let adminToken;
  let retailerId;
  let supplierId;
  let categoryId;
  let brandId;
  let brandName;
  let productId;
  const prodName = `Ph4Drink_${Date.now()}`;
  const uniq = Date.now();
  const cleanup = { userIds: [], retailerIds: [], supplierIds: [], productIds: [], withdrawalIds: [] };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'phase4-financial-hardening.test.js' });

    const admRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Ph4 Admin', 'admin', true) RETURNING user_id, role, full_name`,
      [`ph4_adm_${uniq}`, `ph4_adm_${uniq}@test.local`]
    );
    adminUser = admRes.rows[0];
    cleanup.userIds.push(adminUser.user_id);
    adminToken = signToken(adminUser);

    const ret = await query(
      `INSERT INTO retailers (business_name, phone, is_active, is_approved, credit_limit)
       VALUES ($1, $2, true, true, 5000.00) RETURNING retailer_id`,
      [`Ph4 Retailer ${uniq}`, `0987${String(uniq).slice(-6)}`]
    );
    retailerId = ret.rows[0].retailer_id;
    cleanup.retailerIds.push(retailerId);

    const sup = await query(
      `INSERT INTO suppliers (name, phone, is_active) VALUES ($1, $2, true) RETURNING supplier_id`,
      [`Ph4 Supplier ${uniq}`, `0986${String(uniq).slice(-6)}`]
    );
    supplierId = sup.rows[0].supplier_id;
    cleanup.supplierIds.push(supplierId);

    const { rows: [cat] } = await query(`SELECT category_id FROM categories WHERE name = 'Soft Drinks' LIMIT 1`);
    categoryId = cat.category_id;
    const { rows: [br] } = await query(`SELECT brand_id, name FROM brands WHERE category_id = $1 LIMIT 1`, [categoryId]);
    brandId = br.brand_id;
    brandName = br.name;

    const { rows: [prod] } = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, container, price, unit_price, active, is_active)
       VALUES ($1, $2, 'Soft Drinks', $3, $4, 'pet', 500.00, 500.00, true, true)
       RETURNING product_id`,
      [categoryId, brandId, brandName, prodName]
    );
    productId = prod.product_id;
    cleanup.productIds.push(productId);

    // Seed batch via purchase
    const serverTmp = http.createServer(app);
    server = serverTmp;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: productId, quantity: 20, unit_cost: 300, expiry_date: '2028-12-31', purchase_unit: 'Crate' }],
        amount_paid: 6000,
        payment_method: 'cash',
      }),
    });
    assert.equal(purRes.status, 201);
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const pid of cleanup.productIds) {
      await query('UPDATE products SET is_active = false, active = false WHERE product_id = $1', [pid]);
    }
    for (const rid of cleanup.retailerIds) {
      await query('UPDATE retailers SET is_active = false WHERE retailer_id = $1', [rid]);
    }
    for (const sid of cleanup.supplierIds) {
      await query('UPDATE suppliers SET is_active = false WHERE supplier_id = $1', [sid]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('void_sale atomically reverses payments, cancels delivery & reservation, restores stock, and updates financials', async () => {
    const beforeOv = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const { rows: [beforeCat] } = await query(`SELECT total_quantity, total_revenue FROM v_sales_by_category WHERE category_id = $1`, [categoryId]);
    const { rows: [beforeSnap] } = await query(`SELECT inventory_value, total_receivable FROM v_balance_snapshot`);

    // Create partial-paid sale via POS
    const saleRes = await fetch(`${baseUrl}/api/sales/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        retailer_id: retailerId,
        items: [{ product_id: productId, quantity: 2 }],
        delivery_type: 'pickup',
        payment_amount: 400,
        payment_method: 'bank',
        payment_reference: `REF-${uniq}`,
      }),
    });
    assert.equal(saleRes.status, 201);
    const saleJson = await saleRes.json();
    const saleId = saleJson.data.sale_id;

    // Seed a pending delivery + active reservation row to confirm void_sale cancels both cleanly
    await query(
      `INSERT INTO deliveries (sale_id, status) VALUES ($1, 'pending')`,
      [saleId]
    );
    await query(
      `INSERT INTO stock_reservations (product_id, quantity, retailer_id, sale_id, expires_at, status, unit)
       VALUES ($1, 1, $2, $3, NOW() + INTERVAL '1 hour', 'active', 'Crate')`,
      [productId, retailerId, saleId]
    );

    const { rows: [midOvCheck] } = await query(`SELECT total_quantity, total_revenue FROM v_sales_by_category WHERE category_id = $1`, [categoryId]);
    assert.equal(Number(midOvCheck.total_quantity), Number(beforeCat.total_quantity) + 2);

    // Void the sale
    const voidRes = await fetch(`${baseUrl}/api/sales/${saleId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Customer cancelled order' }),
    });
    assert.equal(voidRes.status, 200);

    // Verify sale, soft-reversed payments, cancelled delivery, cancelled reservation, restored batch stock
    const { rows: [sRow] } = await query(`SELECT status, amount_paid, payment_status FROM sales WHERE sale_id = $1`, [saleId]);
    assert.equal(sRow.status, 'voided');
    assert.equal(Number(sRow.amount_paid), 0);
    assert.equal(sRow.payment_status, 'unpaid');

    const { rows: pRows } = await query(`SELECT status, voided_by FROM payments WHERE sale_id = $1`, [saleId]);
    assert.equal(pRows.length, 1);
    assert.equal(pRows[0].status, 'reversed');
    assert.equal(pRows[0].voided_by, adminUser.user_id);

    const { rows: spRows } = await query(`SELECT status FROM sale_payments WHERE sale_id = $1`, [saleId]);
    assert.equal(spRows.length, 1);
    assert.equal(spRows[0].status, 'reversed');

    const { rows: [dRow] } = await query(`SELECT status FROM deliveries WHERE sale_id = $1`, [saleId]);
    assert.equal(dRow.status, 'cancelled');

    const { rows: [rRow] } = await query(`SELECT status FROM stock_reservations WHERE sale_id = $1`, [saleId]);
    assert.equal(rRow.status, 'cancelled');

    const { rows: [stockNow] } = await query(`SELECT SUM(quantity_on_hand)::int AS q FROM stock_batches WHERE product_id = $1`, [productId]);
    assert.equal(stockNow.q, 20);

    // Financial overview, v_sales_by_category, and v_balance_snapshot returned to exact pre-sale numbers
    const afterOv = await reportService.getOverviewAnalytics({ period: 'this_month' });
    assert.equal(afterOv.kpis.gross_sales, beforeOv.kpis.gross_sales);
    assert.equal(afterOv.kpis.cash_collected, beforeOv.kpis.cash_collected);
    assert.equal(afterOv.kpis.outstanding_credit, beforeOv.kpis.outstanding_credit);
    assert.equal(afterOv.collection_split.bank, beforeOv.collection_split.bank);

    const { rows: [afterCat] } = await query(`SELECT total_quantity, total_revenue FROM v_sales_by_category WHERE category_id = $1`, [categoryId]);
    assert.equal(Number(afterCat.total_quantity), Number(beforeCat.total_quantity));
    assert.equal(Number(afterCat.total_revenue), Number(beforeCat.total_revenue));

    const { rows: [afterSnap] } = await query(`SELECT inventory_value, total_receivable FROM v_balance_snapshot`);
    assert.equal(Number(afterSnap.inventory_value), Number(beforeSnap.inventory_value));
    assert.equal(Number(afterSnap.total_receivable), Number(beforeSnap.total_receivable));
  });

  test('void_sale blocks voiding sales with delivered deliveries', async () => {
    const saleRes = await fetch(`${baseUrl}/api/sales/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        retailer_id: retailerId,
        items: [{ product_id: productId, quantity: 1 }],
        delivery_type: 'pickup',
        payment_amount: 500,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());

    const saleId = saleRes.data.sale_id;
    await query(`INSERT INTO deliveries (sale_id, status, delivered_at) VALUES ($1, 'delivered', NOW())`, [saleId]);

    const voidRes = await fetch(`${baseUrl}/api/sales/${saleId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Should fail delivered' }),
    });
    assert.equal(voidRes.status, 422);
  });

  test('POS checkout rejects unconfigured Qebele delivery zone with 422 DELIVERY_RATE_NOT_CONFIGURED', async () => {
    const res = await fetch(`${baseUrl}/api/sales/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        retailer_id: retailerId,
        items: [{ product_id: productId, quantity: 1 }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele999Missing',
        payment_amount: 500,
        payment_method: 'cash',
      }),
    });
    assert.equal(res.status, 422);
    const json = await res.json();
    assert.equal(json.code, 'DELIVERY_RATE_NOT_CONFIGURED');
  });

  test('Quick sale deducts FEFO stock, persists payment_method & product_id, and updates v_balance_snapshot', async () => {
    const { rows: [stockBefore] } = await query(`SELECT SUM(quantity_on_hand)::int AS q FROM stock_batches WHERE product_id = $1`, [productId]);
    const beforeOv = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const { rows: [snapBefore] } = await query(`SELECT total_receivable FROM v_balance_snapshot`);

    const qRes = await fetch(`${baseUrl}/api/sales/quick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        category: 'Soft Drinks',
        brand: brandName,
        product: prodName,
        quantity_crate: 3,
        price: 500,
        customer_name: 'Ph4 Quick Shop',
        customer_phone: `0985${String(uniq).slice(-6)}`,
        retailer_id: retailerId,
        amount_paid: 1000,
        payment_method: 'bank',
        payment_reference: `QK-${uniq}`,
      }),
    });
    assert.equal(qRes.status, 201);
    const qJson = await qRes.json();
    assert.equal(qJson.data.payment_method, 'bank');
    assert.equal(qJson.data.product_id, productId);
    assert.equal(Number(qJson.data.unit_cost), 300);

    const { rows: [stockAfter] } = await query(`SELECT SUM(quantity_on_hand)::int AS q FROM stock_batches WHERE product_id = $1`, [productId]);
    assert.equal(stockAfter.q, stockBefore.q - 3);

    const afterOv = await reportService.getOverviewAnalytics({ period: 'this_month' });
    assert.equal(afterOv.collection_split.bank, Number((beforeOv.collection_split.bank + 1000).toFixed(2)));
    assert.equal(afterOv.kpis.outstanding_credit, Number((beforeOv.kpis.outstanding_credit + 500).toFixed(2)));

    const { rows: [snapAfter] } = await query(`SELECT total_receivable FROM v_balance_snapshot`);
    assert.equal(Number(snapAfter.total_receivable), Number((Number(snapBefore.total_receivable) + 500).toFixed(2)));
  });

  test('Withdrawals persist requested withdrawal_date and filter end date inclusively', async () => {
    const customDate = '2026-11-15';
    const wRes = await fetch(`${baseUrl}/api/withdrawals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 75, reason: 'Ph4 date check', withdrawal_date: customDate }),
    });
    assert.equal(wRes.status, 201);
    const wJson = await wRes.json();
    assert.ok(String(wJson.data.withdrawal_date).startsWith('2026-11-15'));

    const listRes = await fetch(`${baseUrl}/api/withdrawals?from=2026-11-15&to=2026-11-15`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(listRes.success, true);
    assert.ok(listRes.data.some((w) => w.withdrawal_id === wJson.data.withdrawal_id));
  });
});
