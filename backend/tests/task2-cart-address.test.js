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

describe('Task 2: Cart Variant Switching, Stock Validation & Structured Delivery Address', () => {
  let server;
  let baseUrl;
  const cleanup = { userIds: [], retailerIds: [], productIds: [], batchIds: [], purchaseItemIds: [], purchaseIds: [], supplierIds: [], saleIds: [], rateIds: [] };
  let retailerToken;
  let waterSmallId;
  let waterMediumId;
  const testZone = 'TEST_ZONE_TASK2';

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'task2-cart-address.test.js' });

    const uniq = Date.now();
    // Create test retailer user + retailer
    const uRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Task2 Retailer', 'retailer', true)
       RETURNING user_id, role`,
      [`t2_ret_${uniq}`, `t2_ret_${uniq}@test.local`]
    );
    cleanup.userIds.push(uRes.rows[0].user_id);
    retailerToken = signToken(uRes.rows[0]);

    const rRes = await query(
      `INSERT INTO retailers (user_id, business_name, phone, zone, address, is_active, is_approved)
       VALUES ($1, 'Task2 Mini Market', $2, $3, 'Bole Test', true, true)
       RETURNING retailer_id`,
      [uRes.rows[0].user_id, `096${String(uniq).slice(-7)}`, testZone]
    );
    cleanup.retailerIds.push(rRes.rows[0].retailer_id);

    // Create two Water size variants (0.25L & 0.5L) with batches
    const p1 = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, size, sizes, price, unit_price, active, is_active)
       VALUES (1, 1, 'Water', 'Ambo', 'Task2 Spring Water', '0.25L', ARRAY['0.25L'], 120.00, 120.00, true, true)
       RETURNING product_id`
    );
    waterSmallId = p1.rows[0].product_id;
    cleanup.productIds.push(waterSmallId);

    const p2 = await query(
      `INSERT INTO products (category_id, brand_id, category, brand, name, size, sizes, price, unit_price, active, is_active)
       VALUES (1, 1, 'Water', 'Ambo', 'Task2 Spring Water', '0.5L', ARRAY['0.5L'], 180.00, 180.00, true, true)
       RETURNING product_id`
    );
    waterMediumId = p2.rows[0].product_id;
    cleanup.productIds.push(waterMediumId);

    const supRes = await query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      [`Task2 Sup ${uniq}`, `097${String(uniq).slice(-7)}`]
    );
    cleanup.supplierIds.push(supRes.rows[0].supplier_id);

    const purRes = await query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost)
       VALUES ($1, $2, 1350.00) RETURNING purchase_id`,
      [supRes.rows[0].supplier_id, uRes.rows[0].user_id]
    );
    cleanup.purchaseIds.push(purRes.rows[0].purchase_id);

    const pi1 = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit)
       VALUES ($1, $2, 10, 80.00, CURRENT_DATE + 180, 'Dozen') RETURNING item_id`,
      [purRes.rows[0].purchase_id, waterSmallId]
    );
    cleanup.purchaseItemIds.push(pi1.rows[0].item_id);

    const pi2 = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit)
       VALUES ($1, $2, 5, 110.00, CURRENT_DATE + 180, 'Dozen') RETURNING item_id`,
      [purRes.rows[0].purchase_id, waterMediumId]
    );
    cleanup.purchaseItemIds.push(pi2.rows[0].item_id);

    const b1 = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
       VALUES ($1, $2, 10, 10, 80.00, CURRENT_DATE + 180, 'Dozen') RETURNING batch_id`,
      [pi1.rows[0].item_id, waterSmallId]
    );
    cleanup.batchIds.push(b1.rows[0].batch_id);

    const b2 = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
       VALUES ($1, $2, 5, 5, 110.00, CURRENT_DATE + 180, 'Dozen') RETURNING batch_id`,
      [pi2.rows[0].item_id, waterMediumId]
    );
    cleanup.batchIds.push(b2.rows[0].batch_id);

    const rateRes = await query(
      `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_unit, fee_per_crate)
       VALUES (1, $1, 50.00, 10.00, 10.00) RETURNING rate_id`,
      [testZone]
    );
    cleanup.rateIds.push(rateRes.rows[0].rate_id);

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const sid of cleanup.saleIds) {
      await query('DELETE FROM stock_reservations WHERE sale_id = $1', [sid]);
      await query('DELETE FROM sale_items WHERE sale_id = $1', [sid]);
      await query('DELETE FROM deliveries WHERE sale_id = $1', [sid]);
      await query('DELETE FROM sales WHERE sale_id = $1', [sid]);
    }
    for (const rid of cleanup.rateIds) {
      await query('DELETE FROM delivery_rates WHERE rate_id = $1', [rid]);
    }
    for (const rId of cleanup.retailerIds) {
      await query('DELETE FROM carts WHERE retailer_id = $1', [rId]);
      await query('UPDATE retailers SET is_active = false WHERE retailer_id = $1', [rId]);
    }
    for (const bid of cleanup.batchIds) {
      await query('UPDATE stock_batches SET quantity_on_hand = 0 WHERE batch_id = $1', [bid]);
    }
    for (const pid of cleanup.productIds) {
      await query('UPDATE products SET active = false, is_active = false WHERE product_id = $1', [pid]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('Cart exposes Water size variants, switches 0.25L -> 0.5L, and rejects negative/excess qty', async () => {
    // Add 0.25L Water
    const addRes = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ product_id: waterSmallId, quantity: 2 }),
    });
    assert.equal(addRes.status, 200);

    // Get cart and verify variants list contains both 0.25L and 0.5L
    const cart1 = await fetch(`${baseUrl}/api/online/cart`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    }).then((r) => r.json());
    assert.equal(cart1.success, true);
    assert.equal(cart1.data.length, 1);
    assert.equal(cart1.data[0].size, '0.25L');
    assert.equal(cart1.data[0].variants.length, 2);

    // Switch size 0.25L -> 0.5L
    const switchRes = await fetch(`${baseUrl}/api/online/cart/${waterSmallId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ new_product_id: waterMediumId, quantity: 2 }),
    });
    assert.equal(switchRes.status, 200);

    const cart2 = await fetch(`${baseUrl}/api/online/cart`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    }).then((r) => r.json());
    assert.equal(cart2.data.length, 1);
    assert.equal(cart2.data[0].product_id, waterMediumId);
    assert.equal(cart2.data[0].size, '0.5L');
    assert.equal(cart2.data[0].quantity, 2);

    // Reject negative quantity
    const negRes = await fetch(`${baseUrl}/api/online/cart/${waterMediumId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ quantity: -1 }),
    });
    assert.equal(negRes.status, 400);

    // Reject unavailable quantity (> 5 in stock)
    const overRes = await fetch(`${baseUrl}/api/online/cart/${waterMediumId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ quantity: 99 }),
    });
    assert.equal(overRes.status, 422);
  });

  test('Checkout validates delivery address & persists structured address + optional coordinates; Pickup is free', async () => {
    // D3: Initial owner_delivery order without address is permitted cleanly (deferred until pre-dispatch)
    const deferredDeliv = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterMediumId, quantity: 1 }],
        delivery_type: 'owner_delivery',
        delivery_zone: testZone,
        customer_name: 'Task2 Customer',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(deferredDeliv.status, 201);
    const deferredJson = await deferredDeliv.json();
    cleanup.saleIds.push(deferredJson.data.sale_id);
    assert.equal(deferredJson.data.delivery_details_confirmed, false);
    assert.equal(deferredJson.data.delivery_address, null);

    // Valid delivery with structured address + GPS coords
    const goodDeliv = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterMediumId, quantity: 2 }],
        delivery_type: 'owner_delivery',
        delivery_zone: testZone,
        delivery_subcity: 'Bole',
        delivery_kebele: '03',
        delivery_house_no: 'B-12',
        delivery_landmark: 'Near Atlas Hotel',
        delivery_lat: 9.005401,
        delivery_lng: 38.763611,
        customer_name: 'Task2 Customer',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(goodDeliv.status, 201);
    const delivJson = await goodDeliv.json();
    cleanup.saleIds.push(delivJson.data.sale_id);
    assert.equal(delivJson.data.delivery_subcity, 'Bole');
    assert.equal(delivJson.data.delivery_kebele, '03');
    assert.equal(delivJson.data.delivery_house_no, 'B-12');
    assert.equal(delivJson.data.delivery_landmark, 'Near Atlas Hotel');
    assert.equal(Number(delivJson.data.delivery_lat), 9.005401);
    assert.equal(Number(delivJson.data.delivery_lng), 38.763611);
    assert.equal(Number(delivJson.data.delivery_fee), 70); // 50 + 2*10

    // Pickup order requires no address and has 0 delivery fee
    const pickupRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterSmallId, quantity: 1 }],
        delivery_type: 'pickup',
        customer_name: 'Task2 Pickup',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(pickupRes.status, 201);
    const pickupJson = await pickupRes.json();
    cleanup.saleIds.push(pickupJson.data.sale_id);
    assert.equal(Number(pickupJson.data.delivery_fee), 0);
    assert.equal(pickupJson.data.delivery_address, null);
    assert.equal(pickupJson.data.delivery_lat, null);
  });
});
