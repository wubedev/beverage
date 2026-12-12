'use strict';

/**
 * Isolated All-Authenticated-User Online Ordering Security & Functional Suite
 * ---------------------------------------------------------------------------
 * Tests all 5 active roles (admin, manager, staff, retailer, driver) across:
 * 1. Product browsing
 * 2. Cart management
 * 3. Order creation & delivery fee computation
 * 4. Unauthenticated blocks (401)
 * 5. Inactive user & suspended retailer blocks (401 / 403)
 * 6. Order ownership & cross-user privacy (404 / 403)
 * 7. Tampering prevention (strict Zod, server-side price/total, Chapa amount verification)
 * 8. Stock availability validation (422 INSUFFICIENT_STOCK)
 * 9. Category selling-unit & variant rules (Soft Drinks=Crate no size; Water/Juice=Dozen size required)
 * 10. Chapa payment initialization & verification (zero fake retailer accounts created)
 *
 * Runs 100% isolated against an in-memory store & mocked DB hooks; zero writes to wube_db or wube_db_test.
 */

const path = require('path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-all-user-ordering-secret-2026';
process.env.CHAPA_MODE = 'test';
process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-isolated-mock-key-000000';
process.env.CHAPA_API_VERSION = 'v2';
process.env.FRONTEND_ORIGIN = 'http://localhost:5174';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const dbConfig = require('../conf/db.config');
const AppError = require('../utils/AppError');
const stockAvailability = require('../services/stockAvailability.service');
const chapaService = require('../services/chapa.service');
const app = require('../server');

function createOrderingMockStore() {
  const store = {
    nextCartId: 1,
    nextCartItemId: 1,
    nextSaleId: 1000,
    nextSaleItemId: 1,
    nextChapaId: 1,
    nextDeliveryId: 1,
    nextReservationId: 1,
    users: [],
    retailers: [],
    products: [],
    deliveryRates: [],
    carts: [],
    cartItems: [],
    sales: [],
    saleItems: [],
    reservations: [],
    chapaTxns: [],
    deliveries: [],
    payments: [],
    salePayments: [],
    customerUpdates: [],
    auditLog: [],
  };

  function handleQuery(sql, params = []) {
    const q = String(sql).replace(/\s+/g, ' ').trim();

    if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(q)) {
      return { rows: [], rowCount: 0 };
    }

    // auth.middleware user lookup
    if (q.includes('FROM users WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const u = store.users.find((x) => x.user_id === uid);
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith('SELECT user_id, role, is_active, full_name FROM users WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const u = store.users.find((x) => x.user_id === uid);
      return { rows: u ? [{ ...u }] : [], rowCount: u ? 1 : 0 };
    }
    if (q.startsWith('SELECT retailer_id, is_active FROM retailers WHERE user_id = $1')) {
      const uid = Number(params[0]);
      const r = store.retailers.find((x) => x.user_id === uid);
      return { rows: r ? [{ retailer_id: r.retailer_id, is_active: r.is_active }] : [], rowCount: r ? 1 : 0 };
    }
    if (q.startsWith('SELECT retailer_id, business_name, is_active, is_approved FROM retailers WHERE retailer_id = $1')) {
      const rid = Number(params[0]);
      const r = store.retailers.find((x) => x.retailer_id === rid);
      return { rows: r ? [{ ...r }] : [], rowCount: r ? 1 : 0 };
    }

    // Public products browsing (/api/products)
    if (q.includes('FROM products p') && q.includes('WHERE 1=1')) {
      return { rows: store.products.map((p) => ({ ...p })), rowCount: store.products.length };
    }

    // Schema column flags for resilient delivery_rates & 043 cart/order queries
    if (q.includes("column_name = 'stock_deducted_at'") || q.includes("column_name = 'is_confirmed'")) {
      return { rows: [], rowCount: 0 };
    }
    if (q.includes('FROM information_schema.columns')) {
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
    if (q.includes('FROM information_schema.tables')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('INSERT INTO deliveries')) {
      return { rows: [], rowCount: 1 };
    }

    // Checkout delivery rates (/api/online/delivery-rates)
    if (q.includes('FROM delivery_rates dr JOIN categories c ON c.category_id = dr.category_id')) {
      return { rows: store.deliveryRates.filter((r) => r.is_active), rowCount: store.deliveryRates.length };
    }
    if (q.includes('FROM delivery_rates WHERE category_id = $1')) {
      const [catId, zone] = params;
      const found = store.deliveryRates.find(
        (r) => r.category_id === Number(catId) && r.zone.toLowerCase() === String(zone).trim().toLowerCase()
      );
      return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
    }

    // Carts lookup & creation
    if (q.startsWith('SELECT * FROM carts WHERE user_id = $1 OR retailer_id = $2')) {
      const [uid, rid] = params;
      const found = store.carts.find((c) => c.user_id === Number(uid) || c.retailer_id === Number(rid));
      return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT * FROM carts WHERE user_id = $1')) {
      const found = store.carts.find((c) => c.user_id === Number(params[0]));
      return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT * FROM carts WHERE retailer_id = $1')) {
      const found = store.carts.find((c) => c.retailer_id === Number(params[0]));
      return { rows: found ? [{ ...found }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('SELECT cart_id FROM carts WHERE')) {
      const ids = [];
      for (const c of store.carts) {
        if (params.includes(c.user_id) || params.includes(c.retailer_id)) ids.push({ cart_id: c.cart_id });
      }
      return { rows: ids, rowCount: ids.length };
    }
    if (q.startsWith('INSERT INTO carts')) {
      let rid = null;
      let uid = null;
      if (q.includes('VALUES (NULL, $1)')) {
        uid = Number(params[0]);
      } else if (params.length === 2) {
        rid = Number(params[0]);
        uid = Number(params[1]);
      } else {
        rid = Number(params[0]);
      }
      const created = { cart_id: store.nextCartId++, retailer_id: rid, user_id: uid };
      store.carts.push(created);
      return { rows: [{ ...created }], rowCount: 1 };
    }

    // Product catalog single check for cart add
    if (q.includes('FROM v_pos_catalog vc WHERE vc.product_id = $1')) {
      const prod = store.products.find((p) => p.product_id === Number(params[0]) && p.is_active && p.active);
      return { rows: prod ? [{ ...prod }] : [], rowCount: prod ? 1 : 0 };
    }

    // Cart items CRUD
    if (q.startsWith('SELECT quantity FROM cart_items WHERE cart_id = $1 AND product_id = $2')) {
      const found = store.cartItems.find(
        (ci) => ci.cart_id === Number(params[0]) && ci.product_id === Number(params[1])
      );
      return { rows: found ? [{ quantity: found.quantity }] : [], rowCount: found ? 1 : 0 };
    }
    if (q.startsWith('INSERT INTO cart_items')) {
      const [cartId, productId, qty, unit] = params;
      let existing = store.cartItems.find((ci) => ci.cart_id === Number(cartId) && ci.product_id === Number(productId));
      if (existing) {
        existing.quantity += Number(qty);
        if (unit) existing.unit = unit;
      } else {
        existing = {
          cart_item_id: store.nextCartItemId++,
          cart_id: Number(cartId),
          product_id: Number(productId),
          quantity: Number(qty),
          unit: unit || 'Crate',
        };
        store.cartItems.push(existing);
      }
      return { rows: [{ ...existing }], rowCount: 1 };
    }
    if (q.includes('FROM cart_items ci JOIN products p')) {
      const cartId = Number(params[0]);
      const items = store.cartItems
        .filter((ci) => ci.cart_id === cartId)
        .map((ci) => {
          const p = store.products.find((pr) => pr.product_id === ci.product_id);
          return {
            cart_item_id: ci.cart_item_id,
            product_id: ci.product_id,
            quantity: ci.quantity,
            product_name: p.product_name,
            size: p.size,
            container: p.container || null,
            unit_price: p.unit_price,
            category_id: p.category_id,
            brand_id: p.brand_id,
            image_url: null,
            is_active: p.is_active,
            active: p.active,
            brand_name: p.brand_name,
            category_name: p.category_name,
            unit: p.unit,
            requires_size: p.category_name !== 'Soft Drinks',
            allowed_sizes: p.category_name === 'Soft Drinks' ? [] : ['0.25L', '0.5L', '1L', '2L'],
            available: p.available,
          };
        });
      return { rows: items, rowCount: items.length };
    }
    if (q.includes('WHERE p.is_active = true AND p.active = true') && q.includes('c.requires_size = true')) {
      return {
        rows: store.products.filter((p) => p.category_name !== 'Soft Drinks' && p.size),
        rowCount: 1,
      };
    }
    if (q.startsWith('DELETE FROM cart_items WHERE cart_id = ANY($1::int[])')) {
      const [cids, pids] = params;
      store.cartItems = store.cartItems.filter(
        (ci) => !(cids.includes(ci.cart_id) && pids.includes(ci.product_id))
      );
      return { rows: [], rowCount: 1 };
    }

    // Client order key idempotency lookup
    if (q.startsWith('SELECT sale_id FROM sales WHERE client_order_key = $1')) {
      const key = params[0];
      const uid = params.find((x, i) => i > 0 && store.users.some((u) => u.user_id === Number(x)));
      const found = store.sales.find((s) => s.client_order_key === key && s.customer_user_id === Number(uid));
      return { rows: found ? [{ sale_id: found.sale_id }] : [], rowCount: found ? 1 : 0 };
    }

    // Insert sale
    if (q.startsWith('INSERT INTO sales')) {
      const [
        retailer_id,
        customer_user_id,
        sold_by,
        subtotal,
        delivery_fee,
        delivery_rate_applied,
        total,
        delivery_type,
        transport_option,
        delivery_zone,
        delivery_address,
        delivery_subcity,
        delivery_kebele,
        delivery_house_no,
        delivery_landmark,
        delivery_lat,
        delivery_lng,
        customer_name,
        customer_phone,
        client_order_key,
        notes,
      ] = params;
      const created = {
        sale_id: store.nextSaleId++,
        retailer_id,
        customer_user_id,
        sold_by,
        subtotal,
        delivery_fee,
        delivery_rate_applied,
        total,
        delivery_type,
        transport_option,
        delivery_zone,
        delivery_address,
        delivery_subcity,
        delivery_kebele,
        delivery_house_no,
        delivery_landmark,
        delivery_lat,
        delivery_lng,
        customer_name,
        customer_phone,
        is_online: true,
        client_order_key,
        status: 'pending',
        payment_status: 'unpaid',
        amount_paid: '0.00',
        notes,
        created_at: new Date().toISOString(),
      };
      store.sales.push(created);
      return { rows: [{ sale_id: created.sale_id }], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO sale_items')) {
      const [sale_id, product_id, quantity, unit_price, line_total, sale_unit] = params;
      store.saleItems.push({
        item_id: store.nextSaleItemId++,
        sale_id,
        product_id,
        quantity,
        unit_price,
        line_total,
        sale_unit,
      });
      return { rows: [], rowCount: 1 };
    }

    if (q.startsWith('INSERT INTO stock_reservations')) {
      const [product_id, quantity, retailer_id, user_id, sale_id, unit] = params;
      store.reservations.push({
        reservation_id: store.nextReservationId++,
        product_id,
        quantity,
        retailer_id,
        user_id,
        sale_id,
        unit,
        status: 'active',
        expires_at: new Date(Date.now() + 30 * 60 * 1000),
      });
      return { rows: [], rowCount: 1 };
    }

    // Order select (list and single)
    if (q.includes('SELECT s.sale_id, s.retailer_id, s.customer_user_id') && q.includes('FROM sales s')) {
      const attachItems = (s) => ({
        ...s,
        items: store.saleItems.filter((si) => si.sale_id === s.sale_id),
        customer_requests: [],
        customer_updates: store.customerUpdates.filter((u) => u.sale_id === s.sale_id),
      });

      if (q.includes('WHERE s.sale_id = $1 AND')) {
        const sid = Number(params[0]);
        const rest = params.slice(1);
        const found = store.sales.find(
          (s) =>
            s.sale_id === sid &&
            (rest.includes(s.customer_user_id) || (s.retailer_id && rest.includes(s.retailer_id)))
        );
        return { rows: found ? [attachItems(found)] : [], rowCount: found ? 1 : 0 };
      }

      const list = store.sales
        .filter((s) => params.includes(s.customer_user_id) || (s.retailer_id && params.includes(s.retailer_id)))
        .map(attachItems);
      return { rows: list, rowCount: list.length };
    }

    // Chapa initialize sale lock query
    if (q.includes('FROM sales s LEFT JOIN retailers r ON r.retailer_id = s.retailer_id') && q.includes('WHERE s.sale_id = $1 FOR UPDATE')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (!s) return { rows: [], rowCount: 0 };
      const r = store.retailers.find((x) => x.retailer_id === s.retailer_id);
      const cu = store.users.find((x) => x.user_id === (s.customer_user_id || s.sold_by));
      return {
        rows: [
          {
            ...s,
            business_name: r?.business_name || null,
            retailer_phone: r?.phone || null,
            customer_account_name: cu?.full_name || null,
            customer_account_email: cu?.email || null,
          },
        ],
        rowCount: 1,
      };
    }

    if (q.startsWith('SELECT reservation_id, expires_at FROM stock_reservations')) {
      const active = store.reservations.filter((r) => r.sale_id === Number(params[0]) && r.status === 'active');
      return { rows: active, rowCount: active.length };
    }

    if (q.startsWith('SELECT * FROM chapa_transactions WHERE sale_id = $1')) {
      return { rows: [], rowCount: 0 };
    }

    if (q.startsWith('INSERT INTO chapa_transactions')) {
      const [sale_id, tx_ref, amount, idempotency_key] = params;
      const txn = {
        chapa_id: store.nextChapaId++,
        sale_id,
        tx_ref,
        amount,
        currency: 'ETB',
        status: 'pending',
        idempotency_key,
        verification_count: 0,
      };
      store.chapaTxns.push(txn);
      return { rows: [{ ...txn }], rowCount: 1 };
    }

    if (q.startsWith('UPDATE chapa_transactions SET checkout_url')) {
      const [chapaId, checkout_url, chapa_reference] = params;
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(chapaId));
      if (t) {
        t.checkout_url = checkout_url;
        t.chapa_reference = chapa_reference;
      }
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }

    if (q.includes('FROM chapa_transactions ct JOIN sales s ON s.sale_id = ct.sale_id')) {
      const ref = params[0];
      const t = store.chapaTxns.find((x) => x.tx_ref === ref || x.chapa_reference === ref);
      if (!t) return { rows: [], rowCount: 0 };
      const s = store.sales.find((x) => x.sale_id === t.sale_id);
      return {
        rows: [
          {
            ...t,
            retailer_id: s.retailer_id,
            customer_user_id: s.customer_user_id,
            sale_total: s.total,
            sale_status: s.status,
            sale_payment_status: s.payment_status,
            delivery_type: s.delivery_type,
          },
        ],
        rowCount: 1,
      };
    }

    if (q.startsWith('SELECT * FROM chapa_transactions WHERE chapa_id = $1 FOR UPDATE')) {
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(params[0]));
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }
    if (q.startsWith('SELECT * FROM sales WHERE sale_id = $1 FOR UPDATE') || q.startsWith('SELECT sale_id, status FROM sales WHERE sale_id = $1 FOR UPDATE')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      return { rows: s ? [{ ...s }] : [], rowCount: s ? 1 : 0 };
    }
    if (q.includes("column_name = 'stock_deducted_at'") || q.includes("column_name = 'is_confirmed'")) {
      return { rows: [], rowCount: 0 };
    }
    if (q.includes('FROM sale_allocations sa')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('SELECT product_id, quantity FROM sale_items WHERE sale_id = $1')) {
      return { rows: store.saleItems.filter((i) => i.sale_id === Number(params[0])), rowCount: 1 };
    }
    if (q.startsWith("UPDATE stock_reservations SET expires_at = GREATEST") || q.startsWith("UPDATE stock_reservations SET is_confirmed = true")) {
      store.reservations.filter((r) => r.sale_id === Number(params[0]) && r.status === 'active').forEach((r) => {
        r.is_confirmed = true;
      });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE stock_reservations SET status = 'used'")) {
      store.reservations.filter((r) => r.sale_id === Number(params[0])).forEach((r) => { r.status = 'used'; });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('SELECT complete_sale($1)')) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) s.status = 'completed';
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('SELECT 1 FROM payments WHERE reference = $1')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('INSERT INTO payments')) {
      store.payments.push(params);
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('SELECT 1 FROM sale_payments WHERE sale_id = $1')) {
      return { rows: [], rowCount: 0 };
    }
    if (q.startsWith('INSERT INTO sale_payments')) {
      store.salePayments.push(params);
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE sales SET amount_paid = total, payment_status = 'paid'")) {
      const s = store.sales.find((x) => x.sale_id === Number(params[0]));
      if (s) {
        s.payment_status = 'paid';
        s.amount_paid = s.total;
      }
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith('INSERT INTO deliveries')) {
      store.deliveries.push({ delivery_id: store.nextDeliveryId++, sale_id: params[0], status: 'pending' });
      return { rows: [], rowCount: 1 };
    }
    if (q.startsWith("UPDATE chapa_transactions SET status = 'success'")) {
      const t = store.chapaTxns.find((x) => x.chapa_id === Number(params[0]));
      if (t) {
        t.status = 'success';
        t.fulfillment_completed_at = new Date();
      }
      return { rows: t ? [{ ...t }] : [], rowCount: t ? 1 : 0 };
    }

    // Audit & customer updates
    if (q.startsWith('INSERT INTO audit_log') || q.startsWith('INSERT INTO order_customer_updates') || q.startsWith('UPDATE chapa_transactions SET fulfillment_attempted_at')) {
      return { rows: [], rowCount: 1 };
    }

    throw new Error(`Unexpected SQL in all-user ordering mock store: ${q}`);
  }

  return { store, handleQuery };
}

describe('Wube Beverage — All-Authenticated-User Online Ordering Suite (Isolated)', () => {
  let server;
  let baseUrl;
  let mockStore;
  let queryMock;
  let clientMock;
  let stockLockMock;
  let expireMock;
  let tokens;

  function sign(user) {
    return jwt.sign(
      { userId: user.user_id, role: user.role, tv: 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
  }

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    const created = createOrderingMockStore();
    mockStore = created.store;

    mockStore.users = [
      { user_id: 1, username: 'admin1', email: 'admin@wube.com', full_name: 'Owner Admin', role: 'admin', is_active: true, token_version: 1 },
      { user_id: 2, username: 'mgr1', email: 'mgr@wube.com', full_name: 'Ops Manager', role: 'manager', is_active: true, token_version: 1 },
      { user_id: 3, username: 'stf1', email: 'staff@wube.com', full_name: 'Counter Staff', role: 'staff', is_active: true, token_version: 1 },
      { user_id: 4, username: 'ret1', email: 'ret@wube.com', full_name: 'Abyssinia Shop', role: 'retailer', is_active: true, token_version: 1 },
      { user_id: 5, username: 'drv1', email: 'driver@wube.com', full_name: 'Seid Driver', role: 'driver', is_active: true, token_version: 1 },
      { user_id: 6, username: 'inactive1', email: 'inactive@wube.com', full_name: 'Disabled Staff', role: 'staff', is_active: false, token_version: 1 },
      { user_id: 7, username: 'suspret', email: 'susp@wube.com', full_name: 'Suspended Shop', role: 'retailer', is_active: true, token_version: 1 },
    ];
    mockStore.retailers = [
      { retailer_id: 20, user_id: 4, business_name: 'Abyssinia Shop', phone: '0911223344', is_active: true, is_approved: true },
      { retailer_id: 21, user_id: 7, business_name: 'Suspended Shop', phone: '0911223399', is_active: false, is_approved: true },
    ];
    mockStore.products = [
      { product_id: 101, name: 'Coca-Cola', product_name: 'Coca-Cola', category_id: 1, category_name: 'Soft Drinks', unit: 'Crate', brand_id: 1, brand_name: 'Coca-Cola', size: null, unit_price: '480.00', available: 25, is_active: true, active: true, in_stock: true, availability_status: 'In Stock' },
      { product_id: 102, name: 'Dega Water', product_name: 'Dega Water', category_id: 2, category_name: 'Water', unit: 'Dozen', brand_id: 2, brand_name: 'Dega', size: '0.5L', unit_price: '180.00', available: 4, is_active: true, active: true, in_stock: true, availability_status: 'In Stock' },
      { product_id: 103, name: 'Broken Water No Size', product_name: 'Broken Water No Size', category_id: 2, category_name: 'Water', unit: 'Dozen', brand_id: 2, brand_name: 'Dega', size: null, unit_price: '180.00', available: 10, is_active: true, active: true, in_stock: true, availability_status: 'In Stock' },
    ];
    mockStore.deliveryRates = [
      { rate_id: 1, category_id: 1, category_name: 'Soft Drinks', zone: 'Qebele 02', fee_per_order: '20.00', fee_per_unit: '15.00', fee_per_crate: '15.00', is_active: true },
      { rate_id: 2, category_id: 2, category_name: 'Water', zone: 'Qebele 02', fee_per_order: '20.00', fee_per_unit: '10.00', fee_per_crate: '10.00', is_active: true },
    ];

    tokens = {
      admin: sign(mockStore.users[0]),
      manager: sign(mockStore.users[1]),
      staff: sign(mockStore.users[2]),
      retailer: sign(mockStore.users[3]),
      driver: sign(mockStore.users[4]),
      inactive: sign(mockStore.users[5]),
      suspendedRetailer: sign(mockStore.users[6]),
    };

    queryMock?.mock.restore();
    clientMock?.mock.restore();
    stockLockMock?.mock.restore();
    expireMock?.mock.restore();

    queryMock = mock.method(dbConfig, 'query', async (sql, params) => created.handleQuery(sql, params));
    clientMock = mock.method(dbConfig, 'getClient', async () => ({
      query: async (sql, params) => created.handleQuery(sql, params),
      release: () => {},
    }));
    expireMock = mock.method(stockAvailability, 'expireStaleReservations', async () => ({
      expiredReservationsCount: 0,
      voidedSalesCount: 0,
    }));
    stockLockMock = mock.method(stockAvailability, 'lockAndCheckAvailability', async (_client, items) => {
      const map = new Map();
      for (const it of items) {
        const prod = mockStore.products.find((p) => p.product_id === Number(it.product_id));
        if (!prod || !prod.is_active || !prod.active) {
          throw new AppError(404, 'NOT_FOUND', 'Product not found or inactive');
        }
        if (Number(it.quantity) > Number(prod.available)) {
          throw new AppError(422, 'INSUFFICIENT_STOCK', `Requested quantity exceeds available stock (${prod.available})`);
        }
        map.set(prod.product_id, { ...prod, available_qty: prod.available });
      }
      return map;
    });
  });

  after(async () => {
    queryMock?.mock.restore();
    clientMock?.mock.restore();
    stockLockMock?.mock.restore();
    expireMock?.mock.restore();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
    await dbConfig.pool.end().catch(() => {});
  });

  test('1. All 5 active roles can browse products, add to cart, get checkout rates, place online order, and isolate privacy (zero fake retailers)', async () => {
    const initialRetailerCount = mockStore.retailers.length;
    const placedOrders = {};

    for (const [role, token] of Object.entries({
      admin: tokens.admin,
      manager: tokens.manager,
      staff: tokens.staff,
      retailer: tokens.retailer,
      driver: tokens.driver,
    })) {
      // Browse storefront products
      const browseRes = await fetch(`${baseUrl}/api/products?activeOnly=true`);
      assert.equal(browseRes.status, 200);

      // Load checkout delivery rates
      const ratesRes = await fetch(`${baseUrl}/api/online/delivery-rates`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(ratesRes.status, 200, `${role} must load /online/delivery-rates`);

      // Add Crate of Soft Drinks to cart
      const addRes = await fetch(`${baseUrl}/api/online/cart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ product_id: 101, quantity: 2 }),
      });
      assert.equal(addRes.status, 200, `${role} must be able to add to cart`);

      // Place order (delivery to Qebele 02: subtotal = 2*480 = 960, delivery = 20 + 2*15 = 50, total = 1010)
      const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          items: [{ product_id: 101, quantity: 2 }],
          delivery_type: 'owner_delivery',
          transport_option: 'company_vehicle',
          delivery_zone: 'Qebele 02',
          delivery_subcity: 'Bole',
          delivery_landmark: 'Near Hub',
          customer_name: `${role} Buyer`,
          customer_phone: '+251911556677',
          payment_method: 'chapa',
        }),
      });
      assert.equal(orderRes.status, 201, `${role} must be allowed to place online order`);
      const orderJson = await orderRes.json();
      assert.equal(Number(orderJson.data.subtotal), 960);
      assert.equal(Number(orderJson.data.delivery_fee), 50);
      assert.equal(Number(orderJson.data.total), 1010);
      placedOrders[role] = orderJson.data.sale_id;
    }

    // Zero fake retailer records created for admin/manager/staff/driver
    assert.equal(mockStore.retailers.length, initialRetailerCount);

    // Cross-user privacy: staff cannot read driver's order, driver cannot read retailer's order, retailer cannot read admin's order
    const staffReadDriver = await fetch(`${baseUrl}/api/online/orders/${placedOrders.driver}`, {
      headers: { Authorization: `Bearer ${tokens.staff}` },
    });
    assert.equal(staffReadDriver.status, 404);

    const driverReadRetailer = await fetch(`${baseUrl}/api/online/orders/${placedOrders.retailer}`, {
      headers: { Authorization: `Bearer ${tokens.driver}` },
    });
    assert.equal(driverReadRetailer.status, 404);

    const retReadAdmin = await fetch(`${baseUrl}/api/online/orders/${placedOrders.admin}`, {
      headers: { Authorization: `Bearer ${tokens.retailer}` },
    });
    assert.equal(retReadAdmin.status, 404);
  });

  test('2. Unauthenticated, inactive user, and suspended retailer accounts are blocked', async () => {
    const unauthCart = await fetch(`${baseUrl}/api/online/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_id: 101, quantity: 1 }),
    });
    assert.equal(unauthCart.status, 401);

    const unauthOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ product_id: 101, quantity: 1 }],
        customer_name: 'Anon',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(unauthOrder.status, 401);

    const inactiveOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.inactive}` },
      body: JSON.stringify({
        items: [{ product_id: 101, quantity: 1 }],
        customer_name: 'Disabled',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(inactiveOrder.status, 401);

    const suspendedOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.suspendedRetailer}` },
      body: JSON.stringify({
        items: [{ product_id: 101, quantity: 1 }],
        customer_name: 'Susp',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(suspendedOrder.status, 403);
  });

  test('3. Enforces selling units, stock limits, price tampering rejection, and Chapa payment lifecycle for non-retailers', async () => {
    // Reject untrusted price / payment_status / role fields via .strict()
    const tamperFields = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.driver}` },
      body: JSON.stringify({
        items: [{ product_id: 101, quantity: 1 }],
        customer_name: 'Driver',
        customer_phone: '0911223344',
        payment_status: 'paid',
        total: 1,
      }),
    });
    assert.equal(tamperFields.status, 400);

    // Reject Water missing size (Dozen size rule)
    const missingSize = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.staff}` },
      body: JSON.stringify({
        items: [{ product_id: 103, quantity: 1 }],
        customer_name: 'Staff',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(missingSize.status, 422);

    // Reject exceeding available stock (Dega Water available = 4 Dozen)
    const overStock = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.manager}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 10 }],
        customer_name: 'Manager',
        customer_phone: '0911223344',
      }),
    });
    assert.equal(overStock.status, 422);

    // Place valid pickup order as Driver (1 Dozen Dega Water = 180.00 ETB) and verify Chapa init + fulfillment
    const driverOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.driver}` },
      body: JSON.stringify({
        items: [{ product_id: 102, quantity: 2, expected_size: '0.5L' }],
        delivery_type: 'pickup',
        transport_option: 'own_transport',
        customer_name: 'Seid Driver',
        customer_phone: '0911223344',
        shown_total: 360,
      }),
    });
    assert.equal(driverOrder.status, 201);
    const { data: orderData } = await driverOrder.json();
    assert.equal(Number(orderData.total), 360);
    assert.equal(orderData.retailer_id, null);
    assert.equal(orderData.customer_user_id, 5);

    // Cross-user cannot initialize Chapa on Driver's order (403)
    const staffInitDriver = await fetch(`${baseUrl}/api/chapa/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.staff}` },
      body: JSON.stringify({ sale_id: orderData.sale_id }),
    });
    assert.equal(staffInitDriver.status, 403);

    // Driver initializes & verifies Chapa on their own order cleanly
    const mockFetch = async (url) => {
      if (String(url).includes('/v2/payments/hosted')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: 'success',
            data: { checkout_url: 'https://checkout.chapa.co/mock/drv1', reference: 'CHAPA_DRV1' },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'success',
          data: {
            status: 'SUCCESS',
            currency: 'ETB',
            amount: 36000,
            merchant_reference: mockStore.chapaTxns[0].tx_ref,
            chapa_reference: 'CHAPA_DRV1',
          },
        }),
      };
    };

    const initOut = await chapaService.initializePayment(
      orderData.sale_id,
      { user_id: 5, role: 'driver', retailer_id: null, full_name: 'Seid Driver', email: 'driver@wube.com' },
      {},
      { fetchImpl: mockFetch }
    );
    assert.ok(initOut.checkout_url.includes('checkout.chapa.co'));

    const verifyOut = await chapaService.verifyPayment(
      initOut.merchant_reference,
      { user_id: 5, role: 'driver', retailer_id: null },
      { fetchImpl: mockFetch }
    );
    assert.equal(verifyOut.fulfilled, true);
    assert.equal(mockStore.payments.length, 1);
    const verifiedSale = mockStore.sales.find((s) => s.sale_id === orderData.sale_id);
    assert.equal(verifiedSale.payment_status, 'paid');
    assert.equal(verifiedSale.status, 'pending'); // Physical stock deduction happens at Dispatch, not payment verification
  });
});
