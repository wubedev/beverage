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

describe('Qebele-Based Delivery Rates & Selected-Item Cart Checkout', () => {
  let server;
  let baseUrl;
  let adminToken;
  let managerToken;
  let retailerToken;
  let retailerId;
  let softDrinkProd;
  let waterProd;
  let juiceProd;
  let qebele05OrderId = null;
  let origQebele05 = [];
  const cleanup = { userIds: [], retailerIds: [], saleIds: [], productIds: [], batchIds: [], brandIds: [], supplierIds: [] };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'qebele-delivery-cart.test.js' });

    const uniq = Date.now();
    const admRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Qeb Admin', 'admin', true) RETURNING user_id, role`,
      [`qeb_adm_${uniq}`, `qeb_adm_${uniq}@test.local`]
    );
    cleanup.userIds.push(admRes.rows[0].user_id);
    adminToken = signToken(admRes.rows[0]);

    const mgrRes = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Qeb Mgr', 'manager', true) RETURNING user_id, role`,
      [`qeb_mgr_${uniq}`, `qeb_mgr_${uniq}@test.local`]
    );
    cleanup.userIds.push(mgrRes.rows[0].user_id);
    managerToken = signToken(mgrRes.rows[0]);

    const retUser = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Qeb Ret', 'retailer', true) RETURNING user_id, role`,
      [`qeb_ret_${uniq}`, `qeb_ret_${uniq}@test.local`]
    );
    cleanup.userIds.push(retUser.rows[0].user_id);
    const retRow = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_approved, is_active, credit_limit)
       VALUES ($1, 'Qebele Test Shop', $2, true, true, 0) RETURNING retailer_id`,
      [retUser.rows[0].user_id, `0971${String(uniq).slice(-6)}`]
    );
    retailerId = retRow.rows[0].retailer_id;
    cleanup.retailerIds.push(retailerId);
    retailerToken = signToken(retUser.rows[0]);

    // Pick 1 active stocked product from each category (or provision ephemeral test stock if missing on clean prod baseline)
    const getStocked = async (catName) => {
      const r = await query(
        `SELECT vc.product_id, vc.product_name, vc.size, vc.unit_price, vc.available
         FROM v_pos_catalog vc
         WHERE vc.category_name = $1 AND vc.available >= 10 AND vc.unit_price > 0
         LIMIT 1`,
        [catName]
      );
      if (r.rows.length > 0) return r.rows[0];

      const { rows: [cat] } = await query(`SELECT category_id, category_unit FROM categories WHERE name = $1 LIMIT 1`, [catName]);
      assert.ok(cat, `Category ${catName} must exist`);
      let { rows: [brand] } = await query(`SELECT brand_id FROM brands WHERE category_id = $1 LIMIT 1`, [cat.category_id]);
      if (!brand) {
        const bRes = await query(`INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`, [`QebBrand_${catName}_${uniq}`, cat.category_id]);
        brand = bRes.rows[0];
        cleanup.brandIds.push(brand.brand_id);
      }
      const pRes = await query(
        `INSERT INTO products (name, category_id, brand_id, size, container, unit_price, is_active, active)
         VALUES ($1, $2, $3, $4, 'pet', 240.00, true, true) RETURNING product_id, name AS product_name, size, unit_price`,
        [`QebTest_${catName}_${uniq}`, cat.category_id, brand.brand_id, catName === 'Soft Drinks' ? null : '1L']
      );
      const prod = pRes.rows[0];
      cleanup.productIds.push(prod.product_id);

      const supDigit = catName === 'Water' ? '2' : catName === 'Juice' ? '3' : '4';
      const sRes = await query(`INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`, [`QebSup_${catName}_${uniq}`, `097${supDigit}${String(uniq).slice(-6)}`]);
      cleanup.supplierIds.push(sRes.rows[0].supplier_id);
      const purRes = await query(`INSERT INTO purchases (supplier_id, purchased_by, total_cost) VALUES ($1, $2, 3000) RETURNING purchase_id`, [sRes.rows[0].supplier_id, admRes.rows[0].user_id]);
      const piRes = await query(`INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit) VALUES ($1, $2, 20, 150.00, CURRENT_DATE + INTERVAL '90 days', $3) RETURNING item_id`, [purRes.rows[0].purchase_id, prod.product_id, cat.category_unit]);
      const bRes2 = await query(`INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit) VALUES ($1, $2, 20, 20, 150.00, CURRENT_DATE + INTERVAL '90 days', $3) RETURNING batch_id`, [piRes.rows[0].item_id, prod.product_id, cat.category_unit]);
      cleanup.batchIds.push(bRes2.rows[0].batch_id);
      return { ...prod, available: 20 };
    };
    softDrinkProd = await getStocked('Soft Drinks');
    waterProd = await getStocked('Water');
    juiceProd = await getStocked('Juice');

    const q05Snap = await query(
      `SELECT rate_id, fee_per_unit, fee_per_crate, is_active FROM delivery_rates WHERE zone = 'Qebele 05'`
    );
    origQebele05 = q05Snap.rows;

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    for (const sid of cleanup.saleIds) {
      await query(`UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1 AND status = 'active'`, [sid]).catch(() => {});
      await query(`UPDATE sales SET status = 'voided' WHERE sale_id = $1 AND status = 'pending'`, [sid]).catch(() => {});
    }
    await query(`DELETE FROM delivery_rates WHERE zone LIKE 'QebeleTest_%'`).catch(() => {});
    for (const r of origQebele05) {
      await query(
        `UPDATE delivery_rates SET is_active = $1, fee_per_unit = $2, fee_per_crate = $3 WHERE rate_id = $4`,
        [r.is_active, r.fee_per_unit, r.fee_per_crate, r.rate_id]
      ).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    if (cleanup.batchIds.length > 0) {
      await query(`UPDATE stock_batches SET quantity_on_hand = 0 WHERE batch_id = ANY($1::int[])`, [cleanup.batchIds]).catch(() => {});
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
    for (const rid of cleanup.retailerIds) {
      await query('UPDATE retailers SET is_active = false WHERE retailer_id = $1', [rid]);
    }
    for (const uid of cleanup.userIds) {
      await query('UPDATE users SET is_active = false WHERE user_id = $1', [uid]);
    }
    await pool.end();
  });

  test('Qebele 01..10 rates, mixed Soft Drinks/Water/Juice calculation (270 ETB at Qebele 05), Pickup free & Chapa amount', async () => {
    // Verify Qebele 01, 02, 03, 05, 10 exist from migration 035
    const ratesRes = await fetch(`${baseUrl}/api/catalogue/delivery-rates?activeOnly=true`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    }).then((r) => r.json());
    const rateByZone = new Map();
    for (const r of ratesRes.data) {
      if (!rateByZone.has(r.zone)) rateByZone.set(r.zone, Number(r.fee_per_unit));
    }
    assert.equal(rateByZone.get('Qebele 01'), 10);
    assert.equal(rateByZone.get('Qebele 02'), 0);
    assert.equal(rateByZone.get('Qebele 03'), 10);
    assert.equal(rateByZone.get('Qebele 05'), 30);
    assert.equal(rateByZone.get('Qebele 10'), 80);

    // Mixed order: 3 crates Soft Drinks + 2 dozens Water + 4 dozens Juice at Qebele 05 (30 ETB/unit) = 270.00 ETB
    const expectedSubtotal =
      Number(softDrinkProd.unit_price) * 3 +
      Number(waterProd.unit_price) * 2 +
      Number(juiceProd.unit_price) * 4;
    const expectedDelivery = (3 + 2 + 4) * 30;
    assert.equal(expectedDelivery, 270);
    const expectedTotal = Number((expectedSubtotal + expectedDelivery).toFixed(2));

    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [
          { product_id: softDrinkProd.product_id, quantity: 3 },
          { product_id: waterProd.product_id, quantity: 2, expected_size: waterProd.size },
          { product_id: juiceProd.product_id, quantity: 4, expected_size: juiceProd.size },
        ],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_kebele: '05',
        delivery_landmark: 'Near Main Road',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
        shown_total: expectedTotal,
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderJson = await orderRes.json();
    qebele05OrderId = orderJson.data.sale_id;
    cleanup.saleIds.push(qebele05OrderId);
    assert.equal(Number(orderJson.data.delivery_fee), 270);
    assert.equal(Number(orderJson.data.delivery_rate_applied), 30);
    assert.equal(Number(orderJson.data.total), expectedTotal);

    // Quantity change updates delivery fee: 4 + 2 + 4 = 10 units at Qebele 10 (80 ETB/unit) = 800 ETB
    const order10Res = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [
          { product_id: softDrinkProd.product_id, quantity: 4 },
          { product_id: waterProd.product_id, quantity: 2, expected_size: waterProd.size },
          { product_id: juiceProd.product_id, quantity: 4, expected_size: juiceProd.size },
        ],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 10',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Station',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(order10Res.status, 201);
    const order10Json = await order10Res.json();
    cleanup.saleIds.push(order10Json.data.sale_id);
    assert.equal(Number(order10Json.data.delivery_fee), 800);
    assert.equal(Number(order10Json.data.delivery_rate_applied), 80);

    // Qebele 02 is Free (0.00 ETB)
    const order02Res = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 2, expected_size: waterProd.size }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 02',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Near Warehouse',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(order02Res.status, 201);
    const order02Json = await order02Res.json();
    cleanup.saleIds.push(order02Json.data.sale_id);
    assert.equal(Number(order02Json.data.delivery_fee), 0);

    // Warehouse Pickup is Free (0.00 ETB)
    const pickupRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 1, expected_size: waterProd.size }],
        delivery_type: 'pickup',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(pickupRes.status, 201);
    const pickupJson = await pickupRes.json();
    cleanup.saleIds.push(pickupJson.data.sale_id);
    assert.equal(Number(pickupJson.data.delivery_fee), 0);

    // Chapa initialization receives exact final backend total (subtotal + delivery_fee)
    if (process.env.CHAPA_SECRET_KEY) {
      const chapaInit = await fetch(`${baseUrl}/api/chapa/initialize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
        body: JSON.stringify({ sale_id: orderJson.data.sale_id, phone: '0911223344', email: 'qeb@gmail.com' }),
      });
      const chapaJson = await chapaInit.json();
      if (chapaInit.status === 200) {
        assert.equal(Number(chapaJson.data.amount), expectedTotal);
      }
    }
  });

  test('Selected cart item checkout preserves unselected items, rejects tampered total/unconfigured/inactive zones, preserves historical rates & RBAC', async () => {
    // 1. Add 2 items to cart, checkout ONLY 1 -> unselected item stays in cart
    await fetch(`${baseUrl}/api/online/cart`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${retailerToken}` },
    });
    await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ product_id: waterProd.product_id, quantity: 2 }),
    });
    await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ product_id: juiceProd.product_id, quantity: 1 }),
    });

    const partialOrderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 2, expected_size: waterProd.size }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 01',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Square',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(partialOrderRes.status, 201);
    const partialOrder = (await partialOrderRes.json()).data;
    cleanup.saleIds.push(partialOrder.sale_id);
    assert.equal(Number(partialOrder.delivery_fee), 20); // 2 * 10 ETB

    const remainingCart = await fetch(`${baseUrl}/api/online/cart`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    }).then((r) => r.json());
    assert.equal(remainingCart.data.length, 1);
    assert.equal(remainingCart.data[0].product_id, juiceProd.product_id);

    // 2. Frontend cannot manipulate delivery fee (tampered shown_total -> 409 PRICE_CHANGED)
    const tamperedRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 2, expected_size: waterProd.size }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Square',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
        shown_total: Number(waterProd.unit_price) * 2, // Missing 60 ETB delivery fee
      }),
    });
    assert.equal(tamperedRes.status, 409);

    // 3. Unconfigured zone is rejected (422)
    const unconfRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 1, expected_size: waterProd.size }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 99',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Square',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(unconfRes.status, 422);

    // 4. Unauthorized users cannot modify delivery rates (403); Admin prevents duplicate zone (409)
    const unauthCreate = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ zone: 'QebeleTest_1', fee_per_unit: 99 }),
    });
    assert.equal(unauthCreate.status, 403);

    const mgrCreate = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ zone: 'QebeleTest_1', fee_per_unit: 99 }),
    });
    assert.equal(mgrCreate.status, 403);

    const dupZone = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ zone: 'Qebele 05', fee_per_unit: 30 }),
    });
    assert.equal(dupZone.status, 409);

    // 5. Deactivating Qebele 05 blocks new delivery orders (422), while historical Qebele 05 order keeps 270.00 ETB & rate 30.00
    const deactRes = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones/${encodeURIComponent('Qebele 05')}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ fee_per_unit: 45, is_active: false }),
    });
    assert.equal(deactRes.status, 200);

    const inactiveOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: waterProd.product_id, quantity: 1, expected_size: waterProd.size }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Square',
        customer_name: 'Qebele Test Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    });
    assert.equal(inactiveOrder.status, 422);

    // Historical Qebele 05 order from first test still has delivery_fee = 270 and delivery_rate_applied = 30
    assert.ok(qebele05OrderId, 'Expected Qebele 05 historical order from test 1');
    const histOrder = await query(
      `SELECT delivery_fee, delivery_rate_applied FROM sales WHERE sale_id = $1`,
      [qebele05OrderId]
    );
    assert.equal(Number(histOrder.rows[0].delivery_fee), 270);
    assert.equal(Number(histOrder.rows[0].delivery_rate_applied), 30);
  });
});
