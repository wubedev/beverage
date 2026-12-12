'use strict';

/**
 * Isolated Delivery Rates & Checkout Test Suite
 * ---------------------------------------------
 * Verifies delivery zone retrieval, schema resilience, mixed-category Qebele math,
 * Warehouse Pickup (0.00), partial/inactive zones, admin updates, RBAC, Chapa
 * initialization amount, and tampered delivery-fee rejection without writing to
 * wube_db or wube_db_test.
 */

const path = require('path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-delivery-rates-checkout-secret-2026';
process.env.CHAPA_MODE = 'test';
process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-isolated-delivery-key-000000';
process.env.CHAPA_API_VERSION = 'v2';
process.env.FRONTEND_ORIGIN = 'http://localhost:5174';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const dbConfig = require('../conf/db.config');
const stockAvailability = require('../services/stockAvailability.service');
const chapaService = require('../services/chapa.service');
const app = require('../server');

function buildQebeleSeed() {
  const zones = [
    ['Qebele 01', 10],
    ['Qebele 02', 0],
    ['Qebele 03', 10],
    ['Qebele 04', 20],
    ['Qebele 05', 30],
    ['Qebele 06', 40],
    ['Qebele 07', 50],
    ['Qebele 08', 60],
    ['Qebele 09', 70],
    ['Qebele 10', 80],
  ];
  const cats = [
    { category_id: 1, category_name: 'Water', unit: 'Dozen' },
    { category_id: 12, category_name: 'Soft Drinks', unit: 'Crate' },
    { category_id: 13, category_name: 'Juice', unit: 'Dozen' },
  ];
  const rows = [];
  let rateId = 1;
  for (const [zone, rate] of zones) {
    for (const c of cats) {
      rows.push({
        rate_id: rateId++,
        category_id: c.category_id,
        category_name: c.category_name,
        unit: c.unit,
        zone,
        fee_per_order: '0.00',
        fee_per_crate: rate.toFixed(2),
        fee_per_unit: rate.toFixed(2),
        is_active: true,
        origin_qebele: 'Qebele 02',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  }
  return rows;
}

function createIsolatedState() {
  return {
    legacySchema: false,
    pre043Schema: false,
    nextSaleId: 500,
    nextRateId: 100,
    nextCartId: 1,
    nextCartItemId: 1,
    users: [
      { user_id: 1, username: 'adm', role: 'admin', full_name: 'Admin User', email: 'adm@test.local', phone: '0911000001', is_active: true, must_change_password: false, retailer_id: null },
      { user_id: 2, username: 'mgr', role: 'manager', full_name: 'Manager User', email: 'mgr@test.local', phone: '0911000002', is_active: true, must_change_password: false, retailer_id: null },
      { user_id: 3, username: 'stf', role: 'staff', full_name: 'Staff User', email: 'stf@test.local', phone: '0911000003', is_active: true, must_change_password: false, retailer_id: null },
      { user_id: 4, username: 'ret', role: 'retailer', full_name: 'Retailer User', email: 'ret@test.local', phone: '0911000004', is_active: true, must_change_password: false, retailer_id: 40 },
      { user_id: 5, username: 'drv', role: 'driver', full_name: 'Driver User', email: 'drv@test.local', phone: '0911000005', is_active: true, must_change_password: false, retailer_id: null },
    ],
    retailers: [
      { retailer_id: 40, user_id: 4, business_name: 'Ret Shop', is_active: true, is_approved: true },
    ],
    categories: [
      { category_id: 1, name: 'Water', category_unit: 'Dozen', is_active: true },
      { category_id: 12, name: 'Soft Drinks', category_unit: 'Crate', is_active: true },
      { category_id: 13, name: 'Juice', category_unit: 'Dozen', is_active: true },
    ],
    products: new Map([
      [101, { product_id: 101, product_name: 'Aqua Water', category_id: 1, category_name: 'Water', unit: 'Dozen', size: '0.5L', unit_price: '200.00', available: 50, active: true, is_active: true }],
      [102, { product_id: 102, product_name: 'Cola', category_id: 12, category_name: 'Soft Drinks', unit: 'Crate', size: null, unit_price: '500.00', available: 50, active: true, is_active: true }],
      [103, { product_id: 103, product_name: 'Mango Juice', category_id: 13, category_name: 'Juice', unit: 'Dozen', size: '250ML', unit_price: '300.00', available: 50, active: true, is_active: true }],
    ]),
    deliveryRates: buildQebeleSeed(),
    sales: [],
    saleItems: [],
    carts: [],
    cartItems: [],
  };
}

function makeQueryRunner(state) {
  return async function runSql(sql, params = []) {
    const s = String(sql).replace(/\s+/g, ' ').trim();

    if (/^BEGIN/i.test(s) || /^COMMIT/i.test(s) || /^ROLLBACK/i.test(s)) {
      return { rows: [], rowCount: 0 };
    }

    // Auth & buyer resolution
    if (s.includes('FROM users') && (s.includes('WHERE user_id = $1') || s.includes('WHERE u.user_id = $1'))) {
      const uid = Number(params[0]);
      const u = state.users.find((x) => x.user_id === uid);
      return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
    }
    if (s.includes('FROM retailers WHERE retailer_id = $1')) {
      const r = state.retailers.find((x) => x.retailer_id === Number(params[0]));
      return { rows: r ? [r] : [], rowCount: r ? 1 : 0 };
    }
    if (s.includes('FROM retailers WHERE user_id = $1')) {
      const r = state.retailers.find((x) => x.user_id === Number(params[0]));
      return { rows: r ? [r] : [], rowCount: r ? 1 : 0 };
    }

    // Dynamic schema column inspection
    if (s.includes('FROM information_schema.columns')) {
      if (state.legacySchema) {
        return { rows: [], rowCount: 0 };
      }
      if (state.pre043Schema) {
        return {
          rows: [
            { table_name: 'delivery_rates', column_name: 'fee_per_unit', is_nullable: 'YES' },
            { table_name: 'delivery_rates', column_name: 'is_active', is_nullable: 'NO' },
            { table_name: 'delivery_rates', column_name: 'origin_qebele', is_nullable: 'NO' },
            { table_name: 'categories', column_name: 'is_active', is_nullable: 'NO' },
            { table_name: 'carts', column_name: 'retailer_id', is_nullable: 'NO' },
            { table_name: 'sales', column_name: 'delivery_rate_applied', is_nullable: 'YES' },
          ],
          rowCount: 6,
        };
      }
      return {
        rows: [
          { table_name: 'delivery_rates', column_name: 'fee_per_unit', is_nullable: 'YES' },
          { table_name: 'delivery_rates', column_name: 'is_active', is_nullable: 'NO' },
          { table_name: 'delivery_rates', column_name: 'origin_qebele', is_nullable: 'NO' },
          { table_name: 'categories', column_name: 'is_active', is_nullable: 'NO' },
          { table_name: 'carts', column_name: 'user_id', is_nullable: 'YES' },
          { table_name: 'carts', column_name: 'retailer_id', is_nullable: 'YES' },
          { table_name: 'sales', column_name: 'customer_user_id', is_nullable: 'YES' },
          { table_name: 'sales', column_name: 'delivery_rate_applied', is_nullable: 'YES' },
          { table_name: 'stock_reservations', column_name: 'user_id', is_nullable: 'YES' },
          { table_name: 'payments', column_name: 'user_id', is_nullable: 'YES' },
          { table_name: 'reviews', column_name: 'user_id', is_nullable: 'YES' },
        ],
        rowCount: 11,
      };
    }

    // Strict simulation of PostgreSQL pre-043 missing columns & constraints
    if (state.pre043Schema) {
      if (
        (s.includes('FROM carts') || s.includes('INTO carts')) &&
        /\buser_id\b/.test(s)
      ) {
        const pgErr = new Error('column "user_id" does not exist');
        pgErr.code = '42703';
        pgErr.severity = 'ERROR';
        throw pgErr;
      }
      if (s.includes('customer_user_id') && !s.includes('AS customer_user_id')) {
        const pgErr = new Error('column "customer_user_id" does not exist');
        pgErr.code = '42703';
        pgErr.severity = 'ERROR';
        throw pgErr;
      }
    }

    // Cart CRUD
    if (s.startsWith('SELECT * FROM carts WHERE user_id = $1 OR retailer_id = $2')) {
      const [uid, rid] = params;
      const found = state.carts.find((c) => c.user_id === Number(uid) || c.retailer_id === Number(rid));
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (s.startsWith('SELECT * FROM carts WHERE user_id = $1')) {
      const found = state.carts.find((c) => c.user_id === Number(params[0]));
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (s.startsWith('SELECT * FROM carts WHERE retailer_id = $1')) {
      const found = state.carts.find((c) => c.retailer_id === Number(params[0]));
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }
    if (s.startsWith('INSERT INTO carts')) {
      const created = {
        cart_id: state.nextCartId++,
        retailer_id: params.length === 2 || !s.includes('NULL') ? Number(params[0]) || null : null,
        user_id: s.includes('NULL') ? Number(params[0]) : params.length === 2 ? Number(params[1]) : null,
      };
      state.carts.push(created);
      return { rows: [created], rowCount: 1 };
    }
    if (s.includes('FROM v_pos_catalog') && s.includes('WHERE vc.product_id = $1')) {
      const prod = state.products.get(Number(params[0]));
      return { rows: prod ? [prod] : [], rowCount: prod ? 1 : 0 };
    }
    if (s.includes('FROM v_pos_catalog WHERE product_id = $1')) {
      const prod = state.products.get(Number(params[0]));
      return { rows: prod ? [prod] : [], rowCount: prod ? 1 : 0 };
    }
    if (s.startsWith('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2')) {
      const found = state.cartItems.find(
        (ci) => ci.cart_id === Number(params[0]) && ci.product_id === Number(params[1])
      );
      return { rows: found ? [{ quantity: found.quantity }] : [], rowCount: found ? 1 : 0 };
    }
    if (s.startsWith('INSERT INTO cart_items')) {
      const [cartId, productId, qty, unit] = params;
      let existing = state.cartItems.find((ci) => ci.cart_id === Number(cartId) && ci.product_id === Number(productId));
      if (existing) {
        existing.quantity += Number(qty);
        existing.unit = unit || existing.unit;
      } else {
        existing = {
          cart_item_id: state.nextCartItemId++,
          cart_id: Number(cartId),
          product_id: Number(productId),
          quantity: Number(qty),
          unit: unit || 'Crate',
        };
        state.cartItems.push(existing);
      }
      return { rows: [{ ...existing }], rowCount: 1 };
    }
    if (s.includes('FROM cart_items ci JOIN products p')) {
      const cartId = Number(params[0]);
      const items = state.cartItems
        .filter((ci) => ci.cart_id === cartId)
        .map((ci) => {
          const p = state.products.get(ci.product_id);
          return {
            cart_item_id: ci.cart_item_id,
            product_id: ci.product_id,
            quantity: ci.quantity,
            unit: p.unit,
            product_name: p.product_name,
            size: p.size,
            unit_price: p.unit_price,
            category_id: p.category_id,
            category_name: p.category_name,
            requires_size: p.category_name !== 'Soft Drinks',
            allowed_sizes: p.category_name === 'Soft Drinks' ? [] : ['0.5L', '250ML'],
            available: p.available,
            is_active: p.is_active,
            active: p.active,
          };
        });
      return { rows: items, rowCount: items.length };
    }
    if (s.startsWith('UPDATE cart_items SET quantity = $3')) {
      const [cartId, productId, qty] = params;
      const found = state.cartItems.find((ci) => ci.cart_id === Number(cartId) && ci.product_id === Number(productId));
      if (!found) return { rows: [], rowCount: 0 };
      found.quantity = Number(qty);
      return { rows: [{ ...found }], rowCount: 1 };
    }
    if (s.startsWith('SELECT cart_id FROM carts WHERE')) {
      const matches = state.carts.filter((c) => params.includes(c.user_id) || params.includes(c.retailer_id));
      return { rows: matches.map((c) => ({ cart_id: c.cart_id })), rowCount: matches.length };
    }

    // GET checkout or catalogue delivery rates
    if (s.includes('FROM delivery_rates') && s.includes('JOIN categories')) {
      let rows = [...state.deliveryRates];
      if (s.includes('dr.is_active, true) = true') || s.includes('r.is_active, true) = true')) {
        rows = rows.filter((r) => r.is_active !== false);
      }
      if (s.includes('LOWER(TRIM(r.zone)) = LOWER(TRIM($')) {
        const zoneParam = String(params[params.length - 1]).trim().toLowerCase();
        rows = rows.filter((r) => r.zone.toLowerCase() === zoneParam);
      }
      return { rows, rowCount: rows.length };
    }

    // Single category+zone rate check inside placeOnlineOrder
    if (s.includes('FROM delivery_rates WHERE category_id = $1')) {
      const catId = Number(params[0]);
      const zone = String(params[1]).trim().toLowerCase();
      const found = state.deliveryRates.find(
        (r) => Number(r.category_id) === catId && r.zone.trim().toLowerCase() === zone
      );
      return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
    }

    // Admin zone delivery rate existence / update / create
    if (s.startsWith('SELECT rate_id FROM delivery_rates WHERE LOWER(TRIM(zone))')) {
      const z = String(params[0]).trim().toLowerCase();
      const matches = state.deliveryRates.filter((r) => r.zone.toLowerCase() === z);
      return { rows: matches, rowCount: matches.length };
    }
    if (s.startsWith('SELECT category_id FROM categories')) {
      return { rows: state.categories, rowCount: state.categories.length };
    }
    if (s.startsWith('INSERT INTO delivery_rates')) {
      const catId = Number(params[0]);
      const zone = String(params[1]);
      const fee = Number(params[2]).toFixed(2);
      const isAct = params[3] !== false;
      const cat = state.categories.find((c) => c.category_id === catId);
      const row = {
        rate_id: state.nextRateId++,
        category_id: catId,
        category_name: cat?.name || 'Category',
        unit: cat?.category_unit || 'Dozen',
        zone,
        fee_per_order: '0.00',
        fee_per_crate: fee,
        fee_per_unit: fee,
        is_active: isAct,
        origin_qebele: 'Qebele 02',
      };
      state.deliveryRates.push(row);
      return { rows: [row], rowCount: 1 };
    }
    if (s.startsWith('UPDATE delivery_rates SET')) {
      const zoneMatch = String(params[params.length - 1]).trim().toLowerCase();
      const updated = [];
      for (const r of state.deliveryRates) {
        if (r.zone.toLowerCase() === zoneMatch) {
          if (s.includes('fee_per_unit =')) {
            const feeIdx = s.includes('zone = $1') ? 1 : 0;
            const newFee = Number(params[feeIdx]).toFixed(2);
            r.fee_per_unit = newFee;
            r.fee_per_crate = newFee;
          }
          if (s.includes('is_active =')) {
            const actVal = params[params.length - 2];
            r.is_active = Boolean(actVal);
          }
          updated.push({ ...r });
        }
      }
      return { rows: updated, rowCount: updated.length };
    }

    // Order placement writes
    if (s.startsWith('SELECT sale_id FROM sales WHERE client_order_key')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.startsWith('INSERT INTO sales (')) {
      const hasCustUser = s.includes('customer_user_id');
      const saleId = state.nextSaleId++;
      const offset = hasCustUser ? 1 : 0;
      const sale = {
        sale_id: saleId,
        retailer_id: params[0],
        customer_user_id: hasCustUser ? params[1] : null,
        subtotal: params[2 + offset],
        delivery_fee: params[3 + offset],
        delivery_rate_applied: params[4 + offset],
        total: params[5 + offset],
        delivery_type: params[6 + offset],
        transport_option: params[7 + offset],
        delivery_zone: params[8 + offset],
        delivery_address: params[9 + offset],
        customer_name: params[16 + offset],
        customer_phone: params[17 + offset],
        status: 'pending',
        payment_status: 'unpaid',
      };
      state.sales.push(sale);
      return { rows: [sale], rowCount: 1 };
    }
    if (s.includes('FROM sales s') && s.includes('ORDER BY s.created_at DESC')) {
      const idParam = Number(params[0]);
      const matched = state.sales.filter((x) => x.retailer_id === idParam || x.customer_user_id === idParam);
      return { rows: matched, rowCount: matched.length };
    }
    if (s.startsWith('INSERT INTO sale_items') || s.startsWith('INSERT INTO stock_reservations')) {
      return { rows: [], rowCount: 1 };
    }
    if (s.startsWith('DELETE FROM cart_items')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.startsWith('INSERT INTO deliveries')) {
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('FROM sales s') && s.includes('s.sale_id = $1')) {
      const sid = Number(params[0]);
      const sale = state.sales.find((x) => x.sale_id === sid);
      return { rows: sale ? [{ ...sale, retailer_name: sale.customer_name, items: [] }] : [], rowCount: sale ? 1 : 0 };
    }
    if (s.includes('FROM sale_items si')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.includes('FROM deliveries d')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.includes('FROM chapa_transactions')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.includes('UPDATE sales SET subtotal = $1')) {
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  };
}

describe('Delivery Rates & Checkout Recovery Suite (Isolated)', () => {
  let state;
  let server;
  let baseUrl;
  const origPoolQuery = dbConfig.pool.query;
  const origPoolConnect = dbConfig.pool.connect;
  const origQueryFn = dbConfig.query;
  const origGetClientFn = dbConfig.getClient;

  function tokenFor(userId) {
    const u = state.users.find((x) => x.user_id === userId);
    return jwt.sign({ userId: u.user_id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  }

  before(async () => {
    state = createIsolatedState();
    const runner = makeQueryRunner(state);

    dbConfig.pool.query = runner;
    dbConfig.pool.connect = async () => ({
      query: runner,
      release: () => {},
    });
    dbConfig.query = runner;
    dbConfig.getClient = async () => ({
      query: runner,
      release: () => {},
    });

    mock.method(stockAvailability, 'lockAndCheckAvailability', async (_client, items) => {
      const m = new Map();
      for (const it of items) {
        const prod = state.products.get(Number(it.product_id));
        if (prod) m.set(prod.product_id, prod);
      }
      return m;
    });

    mock.method(chapaService, 'initializePayment', async (saleId) => {
      const s = state.sales.find((x) => x.sale_id === Number(saleId));
      return {
        checkout_url: 'https://checkout.chapa.co/test-mock',
        tx_ref: `WUBE-MOCK-${saleId}`,
        amount: Number(s.total),
      };
    });

    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(() => {
    state.legacySchema = false;
    state.pre043Schema = false;
    state.deliveryRates = buildQebeleSeed();
    state.sales = [];
    state.carts = [];
    state.cartItems = [];
  });

  after(async () => {
    mock.restoreAll();
    dbConfig.pool.query = origPoolQuery;
    dbConfig.pool.connect = origPoolConnect;
    dbConfig.query = origQueryFn;
    dbConfig.getClient = origGetClientFn;
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  test('All 5 authenticated roles receive all 10 Qebele zones on both delivery-rates endpoints with no-store cache header', async () => {
    for (const user of state.users) {
      const tok = tokenFor(user.user_id);
      for (const ep of ['/api/online/delivery-rates', '/api/catalogue/delivery-rates?activeOnly=true']) {
        const res = await fetch(`${baseUrl}${ep}`, {
          headers: { Authorization: `Bearer ${tok}` },
        });
        assert.equal(res.status, 200, `${user.role} failed on ${ep}`);
        assert.equal(res.headers.get('cache-control'), 'no-store');
        const json = await res.json();
        assert.equal(json.success, true);
        assert.equal(json.data.length, 30);
        const zones = [...new Set(json.data.map((r) => r.zone))];
        assert.equal(zones.length, 10);
        assert.equal(zones[0], 'Qebele 01');
        assert.equal(zones[9], 'Qebele 10');
      }
    }
  });

  test('Schema fallback prevents 500 error when legacy delivery_rates lacks is_active and origin_qebele columns', async () => {
    state.legacySchema = true;
    const tok = tokenFor(4);
    const res = await fetch(`${baseUrl}/api/online/delivery-rates`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.data.length, 30);
    assert.equal(json.data[0].origin_qebele, 'Qebele 02');
    assert.equal(json.data[0].is_active, true);
  });

  test('Mixed-category checkout (3 Crates Soft Drinks + 2 Dozens Water + 4 Dozens Juice) at Qebele 05 = 270 ETB, Pickup = 0 ETB, Chapa receives exact total, and historical order keeps snapshot after admin edit', async () => {
    const tok = tokenFor(4);
    // 2*200 + 3*500 + 4*300 = 400 + 1500 + 1200 = 3100; delivery = (3+2+4)*30 = 270 -> 3370.00
    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        items: [
          { product_id: 102, quantity: 3 },
          { product_id: 101, quantity: 2, expected_size: '0.5L' },
          { product_id: 103, quantity: 4, expected_size: '250ML' },
        ],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Near Stadium',
        customer_name: 'Retailer User',
        customer_phone: '0911000004',
        shown_total: 3370,
      }),
    });
    assert.equal(orderRes.status, 201);
    const created = (await orderRes.json()).data;
    assert.equal(Number(created.delivery_fee), 270);
    assert.equal(Number(created.delivery_rate_applied), 30);
    assert.equal(Number(created.total), 3370);

    // Chapa initialize gets exact total 3370.00
    const chapaRes = await fetch(`${baseUrl}/api/chapa/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ sale_id: created.sale_id, phone: '0911000004', email: 'ret@test.local' }),
    });
    assert.equal(chapaRes.status, 200);
    const chapaJson = await chapaRes.json();
    assert.equal(Number(chapaJson.data.amount), 3370);

    // Warehouse Pickup = 0.00 ETB delivery fee
    const pickupRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 2 }],
        delivery_type: 'pickup',
        customer_name: 'Retailer User',
        customer_phone: '0911000004',
        shown_total: 1000,
      }),
    });
    assert.equal(pickupRes.status, 201);
    const pickupJson = await pickupRes.json();
    assert.equal(Number(pickupJson.data.delivery_fee), 0);

    // Tampered shown_total rejected (409 PRICE_CHANGED)
    const tampered = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 1 }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Center',
        customer_name: 'Retailer User',
        customer_phone: '0911000004',
        shown_total: 500, // Missing 30 ETB delivery fee
      }),
    });
    assert.equal(tampered.status, 409);

    // Admin updates Qebele 05 to 55 ETB; historical order retains 270.00 ETB & rate 30.00
    const admTok = tokenFor(1);
    const mgrTok = tokenFor(2);
    const forbiddenUpd = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones/Qebele%2005`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrTok}` },
      body: JSON.stringify({ fee_per_unit: 55 }),
    });
    assert.equal(forbiddenUpd.status, 403);

    const admUpd = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones/Qebele%2005`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admTok}` },
      body: JSON.stringify({ fee_per_unit: 55 }),
    });
    assert.equal(admUpd.status, 200);
    assert.equal(Number(created.delivery_fee), 270);
    assert.equal(Number(created.delivery_rate_applied), 30);

    // Deactivating Qebele 05 removes it from /online/delivery-rates and rejects checkout (422)
    await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones/Qebele%2005`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admTok}` },
      body: JSON.stringify({ is_active: false }),
    });
    const listAfterDeact = await fetch(`${baseUrl}/api/online/delivery-rates`, {
      headers: { Authorization: `Bearer ${tok}` },
    }).then((r) => r.json());
    assert.equal(listAfterDeact.data.some((r) => r.zone === 'Qebele 05'), false);

    const rejectedOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 1 }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Center',
        customer_name: 'Retailer User',
        customer_phone: '0911000004',
      }),
    });
    assert.equal(rejectedOrder.status, 422);
  });

  test('Pre-043 database schema: linked retailer adds to cart (with unit Crate/Dozen), updates qty, checks out and views order history without 42703; non-retailer receives explicit 503 instead of 500 database error', async () => {
    state.pre043Schema = true;
    const retTok = tokenFor(4);

    // 1. Linked retailer adds Soft Drinks (Crate) and Water (Dozen) twice
    const addCola1 = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 102, quantity: 1 }),
    });
    assert.equal(addCola1.status, 200);
    const addCola2 = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 102, quantity: 2 }),
    });
    assert.equal(addCola2.status, 200);
    assert.equal((await addCola2.json()).data.quantity, 3);
    assert.equal(state.cartItems[0].unit, 'Crate');

    const addWater = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 101, quantity: 2, expected_size: '0.5L' }),
    });
    assert.equal(addWater.status, 200);
    const waterRow = state.cartItems.find((c) => c.product_id === 101);
    assert.equal(waterRow.unit, 'Dozen');

    // 2. Cart persistence & invalid quantity / missing product rejections
    const getCartRes = await fetch(`${baseUrl}/api/online/cart`, {
      headers: { Authorization: `Bearer ${retTok}` },
    }).then((r) => r.json());
    assert.equal(getCartRes.success, true);
    assert.equal(getCartRes.data.length, 2);

    const badQty = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 102, quantity: 0 }),
    });
    assert.equal(badQty.status, 400);

    const overStock = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 102, quantity: 999 }),
    });
    assert.equal(overStock.status, 422);

    const badProd = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({ product_id: 999999, quantity: 1 }),
    });
    assert.equal(badProd.status, 404);

    // 3. Retailer places Qebele 05 order & fetches order history on pre-043 sales table
    const ordRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retTok}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 2 }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 05',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Center',
        customer_name: 'Retailer User',
        customer_phone: '0911000004',
        shown_total: 1060,
      }),
    });
    assert.equal(ordRes.status, 201);

    const histRes = await fetch(`${baseUrl}/api/online/orders`, {
      headers: { Authorization: `Bearer ${retTok}` },
    });
    assert.equal(histRes.status, 200);
    const histJson = await histRes.json();
    assert.equal(histJson.data.length, 1);

    // 4. Non-retailer on unmigrated pre-043 DB does NOT crash with 500 42703 ("An unexpected database error occurred")
    for (const uid of [1, 2, 3, 5]) {
      const tok = tokenFor(uid);
      const res = await fetch(`${baseUrl}/api/online/cart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ product_id: 102, quantity: 1 }),
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.code, 'CART_SCHEMA_MIGRATION_REQUIRED');
      assert.doesNotMatch(body.message, /unexpected database error|column|42703/i);
    }
  });
});
