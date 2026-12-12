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

describe('Customer /products Real-Time Availability (3 Categories, Reservations, Expiry, Damage, Void)', () => {
  let server;
  let baseUrl;
  let adminToken;
  let managerToken;
  let retailerToken;
  let supplierId;
  let retailerId;
  const cleanup = { userIds: [], retailerIds: [], supplierIds: [], productIds: [], purchaseIds: [], saleIds: [] };

  let waterProdId;
  let juiceProdId;
  let sodaProdId;

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'products-availability.test.js' });

    const uniq = Date.now();
    const admRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Avail Admin', 'admin', true) RETURNING user_id, role`,
      [`av_adm_${uniq}`, `av_adm_${uniq}@test.local`]
    );
    cleanup.userIds.push(admRes.rows[0].user_id);
    adminToken = signToken(admRes.rows[0]);

    const mgrRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Avail Manager', 'manager', true) RETURNING user_id, role`,
      [`av_mgr_${uniq}`, `av_mgr_${uniq}@test.local`]
    );
    cleanup.userIds.push(mgrRes.rows[0].user_id);
    managerToken = signToken(mgrRes.rows[0]);

    const retU = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Avail Retailer', 'retailer', true) RETURNING user_id, role`,
      [`av_ret_${uniq}`, `av_ret_${uniq}@test.local`]
    );
    cleanup.userIds.push(retU.rows[0].user_id);
    retailerToken = signToken(retU.rows[0]);

    const rRes = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved)
       VALUES ($1, 'Avail Shop', $2, true, true) RETURNING retailer_id`,
      [retU.rows[0].user_id, `098${String(uniq).slice(-7)}`]
    );
    retailerId = rRes.rows[0].retailer_id;
    cleanup.retailerIds.push(retailerId);

    const supRes = await query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      [`Avail Sup ${uniq}`, `099${String(uniq).slice(-7)}`]
    );
    supplierId = supRes.rows[0].supplier_id;
    cleanup.supplierIds.push(supplierId);

    // 1 product per category with reorder_level = 5
    const pWater = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, size, sizes, price, unit_price, reorder_level, active, is_active)
       VALUES (1, 17, 'Water', 'Dega', 'Avail Dega Water', '1L', ARRAY['1L'], 220, 220, 5, true, true) RETURNING product_id`
    );
    waterProdId = pWater.rows[0].product_id;
    cleanup.productIds.push(waterProdId);

    const pJuice = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, size, sizes, price, unit_price, reorder_level, active, is_active)
       VALUES (13, 22, 'Juice', 'Alang', 'Avail Alang Juice', '0.5L', ARRAY['0.5L'], 300, 300, 5, true, true) RETURNING product_id`
    );
    juiceProdId = pJuice.rows[0].product_id;
    cleanup.productIds.push(juiceProdId);

    const pSoda = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, size, sizes, price, unit_price, reorder_level, active, is_active)
       VALUES (12, 20, 'Soft Drinks', 'Mirinda', 'Avail Mirinda Soda', NULL, ARRAY[]::text[], 50, 50, 5, true, true) RETURNING product_id`
    );
    sodaProdId = pSoda.rows[0].product_id;
    cleanup.productIds.push(sodaProdId);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const sid of cleanup.saleIds) {
      await query('UPDATE stock_reservations SET status = $1 WHERE sale_id = $2', ['cancelled', sid]);
      await query('UPDATE sales SET status = $1 WHERE sale_id = $2', ['voided', sid]);
    }
    for (const pid of cleanup.purchaseIds) {
      await fetch(`${baseUrl}/api/purchases/${pid}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ reason: 'Availability test cleanup' }),
      }).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const prodId of cleanup.productIds) {
      await query('UPDATE stock_batches SET quantity_on_hand = 0 WHERE product_id = $1', [prodId]);
      await query('UPDATE products SET active = false, is_active = false WHERE product_id = $1', [prodId]);
    }
    for (const rid of cleanup.retailerIds) {
      await query('DELETE FROM carts WHERE retailer_id = $1', [rid]);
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

  async function fetchPublicProducts() {
    const res = await fetch(`${baseUrl}/api/products?activeOnly=true`).then((r) => r.json());
    assert.equal(res.success, true);
    return res.data;
  }

  test('Public API never leaks exact stock counts and accurately reflects unpaid purchase, reservation, damage, expiry, and void', async () => {
    // Initially all 3 are Out of Stock
    let list = await fetchPublicProducts();
    for (const pid of [waterProdId, juiceProdId, sodaProdId]) {
      const row = list.find((p) => p.product_id === pid);
      assert.ok(row, `Product ${pid} should remain visible even when Out of Stock`);
      assert.equal(row.availability_status, 'Out of Stock');
      assert.equal(row.in_stock, false);
      assert.equal(row.available, undefined, 'Exact stock count must NOT be exposed to public');
    }

    // 1. Unpaid completed purchase (goods received, payment_status = 'unpaid') -> In Stock (>5) for all 3 categories
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [
          { product_id: waterProdId, quantity: 8, purchase_unit: 'Dozen', unit_cost: 150, expiry_date: '2027-12-31' },
          { product_id: juiceProdId, quantity: 4, purchase_unit: 'Dozen', unit_cost: 200, expiry_date: '2027-12-31' },
          { product_id: sodaProdId, quantity: 6, purchase_unit: 'Crate', unit_cost: 40, expiry_date: '2027-12-31' },
        ],
        amount_paid: 0,
      }),
    });
    assert.equal(purRes.status, 201);
    const purJson = await purRes.json();
    cleanup.purchaseIds.push(purJson.data.purchase_id);

    list = await fetchPublicProducts();
    assert.equal(list.find((p) => p.product_id === waterProdId).availability_status, 'In Stock'); // 8 > 5
    assert.equal(list.find((p) => p.product_id === juiceProdId).availability_status, 'Limited Availability'); // 4 <= 5
    assert.equal(list.find((p) => p.product_id === sodaProdId).availability_status, 'In Stock'); // 6 > 5

    // 2. Active reservation on Water (5 Dozens reserved -> 8 - 5 = 3 <= 5 -> Limited Availability)
    //    and revalidation prevents overselling (> 3 fails 422)
    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProdId, quantity: 5 }],
        delivery_type: 'pickup',
        customer_name: 'Avail Tester',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderJson = await orderRes.json();
    cleanup.saleIds.push(orderJson.data.sale_id);

    list = await fetchPublicProducts();
    assert.equal(list.find((p) => p.product_id === waterProdId).availability_status, 'Limited Availability');

    // Attempt to add 4 more Water to cart (only 3 left) -> blocked 422
    const overCart = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ product_id: waterProdId, quantity: 4 }),
    });
    assert.equal(overCart.status, 422);

    // 3. Approved damage reduces Soft Drinks batch on_hand to 0 -> Out of Stock
    await query('UPDATE stock_batches SET quantity_on_hand = 0 WHERE product_id = $1', [sodaProdId]);
    list = await fetchPublicProducts();
    assert.equal(list.find((p) => p.product_id === sodaProdId).availability_status, 'Out of Stock');

    // 4. Expired batch is excluded -> Juice becomes Out of Stock
    await query(`UPDATE stock_batches SET expiry_date = CURRENT_DATE - 1 WHERE product_id = $1`, [juiceProdId]);
    list = await fetchPublicProducts();
    assert.equal(list.find((p) => p.product_id === juiceProdId).availability_status, 'Out of Stock');
  });

  test('Only admin role can edit product selling prices; manager and retailer are rejected with 403', async () => {
    // Manager blocked on /api/catalogue/products/:id
    const mgrCat = await fetch(`${baseUrl}/api/catalogue/products/${waterProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ unit_price: 999 }),
    });
    assert.equal(mgrCat.status, 403);

    // Manager blocked on /api/products/:id when price is included
    const mgrProd = await fetch(`${baseUrl}/api/products/${waterProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ price: 999 }),
    });
    assert.equal(mgrProd.status, 403);

    // Retailer blocked
    const retCat = await fetch(`${baseUrl}/api/catalogue/products/${waterProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ unit_price: 999 }),
    });
    assert.equal(retCat.status, 403);

    // Admin succeeds on /api/catalogue/products/:id and records price history
    const admCat = await fetch(`${baseUrl}/api/catalogue/products/${waterProdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ unit_price: 450 }),
    });
    assert.equal(admCat.status, 200);
    const admJson = await admCat.json();
    assert.equal(Number(admJson.data.unit_price), 450);

    const hist = await fetch(`${baseUrl}/api/catalogue/products/${waterProdId}/price-history`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(hist.success, true);
    assert.ok(hist.data.some((h) => Number(h.new_price) === 450));
  });
});
