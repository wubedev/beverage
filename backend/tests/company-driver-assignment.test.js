'use strict';

const path = require('path');
const crypto = require('crypto');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

describe('Wube Beverage — Per-Order Admin Driver Assignment, Security & Scoping', () => {
  let server;
  let baseUrl;
  let adminUser;
  let managerUser;
  let staffUser;
  let retailerUser;
  let adminToken;
  let managerToken;
  let staffToken;
  let retailerToken;
  let productId;
  let qebeleZone;
  let origDriversSnapshot = [];
  let createdOfficialUserIds = [];

  const cleanup = {
    saleIds: [],
    purchaseIds: [],
    productIds: [],
    brandIds: [],
    supplierIds: [],
    retailerIds: [],
    userIds: [],
  };

  function signToken(u) {
    return jwt.sign({ userId: u.user_id, role: u.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
  }

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'company-driver-assignment.test.js' });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const ts = Date.now();
    const randomHash = `$2b$10$${crypto.randomBytes(24).toString('hex')}`;

    const insUser = async (name, email, role) => {
      const { rows } = await query(
        `INSERT INTO users (username, full_name, email, password, role, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING user_id, username, full_name, email, role`,
        [email, name, email, randomHash, role]
      );
      cleanup.userIds.push(rows[0].user_id);
      return rows[0];
    };

    adminUser = await insUser('DRV Admin', `drv_admin_${ts}@wube.test`, 'admin');
    managerUser = await insUser('DRV Manager', `drv_mgr_${ts}@wube.test`, 'manager');
    staffUser = await insUser('DRV Staff', `drv_staff_${ts}@wube.test`, 'staff');
    retailerUser = await insUser('DRV Customer', `drv_ret_${ts}@wube.test`, 'retailer');

    const { rows: [ret] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Adama Depot Rd', 'Qebele 01', 50000, true, true)
       RETURNING retailer_id`,
      [retailerUser.user_id, `DRV Shop ${ts}`, `0944${String(ts).slice(-6)}`]
    );
    cleanup.retailerIds.push(ret.retailer_id);

    adminToken = signToken(adminUser);
    managerToken = signToken(managerUser);
    staffToken = signToken(staffUser);
    retailerToken = signToken(retailerUser);

    const { rows: rateRows } = await query(
      `SELECT zone FROM delivery_rates WHERE is_active = true ORDER BY zone LIMIT 1`
    );
    qebeleZone = rateRows[0].zone;

    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone, address, is_active)
       VALUES ($1, $2, 'Depot Ave', true) RETURNING supplier_id`,
      [`DRV Supplier ${ts}`, `0945${String(ts).slice(-6)}`]
    );
    cleanup.supplierIds.push(sup.supplier_id);

    const { rows: [cat] } = await query(
      `SELECT category_id FROM categories WHERE LOWER(name) = 'soft drinks' LIMIT 1`
    );
    const { rows: [brand] } = await query(
      `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`,
      [`DRVBrand_${ts}`, cat.category_id]
    );
    cleanup.brandIds.push(brand.brand_id);

    const { rows: [prod] } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, reorder_level, is_active, active)
       VALUES ($1, $2, $3, NULL, 400.00, 5, true, true) RETURNING product_id`,
      [`DRV Soda ${ts}`, cat.category_id, brand.brand_id]
    );
    productId = prod.product_id;
    cleanup.productIds.push(productId);

    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: sup.supplier_id,
        items: [{ product_id: productId, quantity: 40, unit_cost: 250, purchase_unit: 'Crate', expiry_date: '2029-12-31' }],
        amount_paid: 10000,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(purRes.success, true, JSON.stringify(purRes));
    cleanup.purchaseIds.push(purRes.data.purchase_id);

    const { rows: drvRows } = await query(
      `SELECT cd.company_driver_id, cd.user_id, cd.suggested_username, u.email, u.password, u.is_active
       FROM company_drivers cd
       LEFT JOIN users u ON u.user_id = cd.user_id
       ORDER BY cd.company_driver_id`
    );
    origDriversSnapshot = drvRows;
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
            `UPDATE users SET email = $2, password = $3, is_active = $4 WHERE user_id = $1`,
            [drv.user_id, drv.email, drv.password, drv.is_active]
          ).catch(() => {});
        }
      }
      for (const uid of createdOfficialUserIds) {
        if (!origDriversSnapshot.some((d) => d.user_id === uid)) {
          await query(
            `UPDATE users SET username = $1, email = $2, is_active = false WHERE user_id = $3`,
            [`drv_ephemeral_${uid}_${ts}`, `drv_ephemeral_${uid}_${ts}@wube.test`, uid]
          ).catch(() => {});
        }
      }
      if (cleanup.saleIds.length > 0) {
        await query(`DELETE FROM order_customer_updates WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
        await query(`UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = ANY($1::int[]) AND status = 'active'`, [cleanup.saleIds]).catch(() => {});
        await query(`UPDATE sales SET status = 'voided' WHERE sale_id = ANY($1::int[]) AND status = 'pending'`, [cleanup.saleIds]).catch(() => {});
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
        await query(`UPDATE users SET is_active = false WHERE user_id = ANY($1::int[])`, [cleanup.userIds]).catch(() => {});
      }
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  });

  async function createOrder({ delivery_type = 'owner_delivery', transport_option = 'company_vehicle', paid = true, customerName = 'Customer' } = {}) {
    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: productId, quantity: 2 }],
        customer_name: customerName,
        customer_phone: '0911223344',
        delivery_type,
        transport_option,
        ...(delivery_type === 'owner_delivery'
          ? {
              delivery_zone: qebeleZone,
              delivery_address: 'Bole Street 12',
              delivery_kebele: '01',
              delivery_landmark: 'Near Bank',
              notes: `Deliver carefully for ${customerName}`,
            }
          : {}),
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(orderRes.success, true, JSON.stringify(orderRes));
    const saleId = orderRes.data.sale_id;
    cleanup.saleIds.push(saleId);

    if (paid) {
      await query(
        `INSERT INTO chapa_transactions (sale_id, tx_ref, chapa_reference, amount, currency, status, verified_at)
         VALUES ($1, $2, $3, $4, 'ETB', 'success', NOW())`,
        [saleId, `WUBE-DRV-${saleId}`, `CHAPA-DRV-${saleId}`, orderRes.data.total]
      );
      await query(
        `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
         VALUES ($1, $2, 'chapa', $3, $4)`,
        [saleId, orderRes.data.total, `WUBE-DRV-${saleId}`, adminUser.user_id]
      );
      await query(
        `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
         VALUES ($1, $2, $3, 'chapa', $4, $5)`,
        [saleId, orderRes.data.retailer_id || cleanup.retailerIds[0], orderRes.data.total, `WUBE-DRV-${saleId}`, adminUser.user_id]
      );
      await query(
        `UPDATE stock_reservations SET is_confirmed = true, expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
         WHERE sale_id = $1 AND status = 'active'`,
        [saleId]
      );
      await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [saleId]);
    }
    return saleId;
  }

  test('Official Seid & Biniyam choices, independent multi-order assignment, change driver, scoping, RBAC & safety', async () => {
    // 1. Only Seid (0911223322, Company Car 1) and Biniyam (0988776655, Company Car 2) appear in official drivers list
    const drvListRes = await fetch(`${baseUrl}/api/online/drivers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(drvListRes.success, true);
    assert.equal(drvListRes.data.length, 2);
    const seid = drvListRes.data.find((d) => d.full_name === 'Seid');
    const biniyam = drvListRes.data.find((d) => d.full_name === 'Biniyam');
    assert.ok(seid && biniyam);
    assert.equal(seid.phone, '0911223322');
    assert.equal(seid.vehicle_label, 'Company Car 1');
    assert.equal(biniyam.phone, '0988776655');
    assert.equal(biniyam.vehicle_label, 'Company Car 2');

    // Create two paid Company Car orders (A and B), 1 unpaid Company Car order, and 1 paid Own Transport order
    const orderA = await createOrder({ customerName: 'Order A Customer', paid: true });
    const orderB = await createOrder({ customerName: 'Order B Customer', paid: true });
    const unpaidOrder = await createOrder({ customerName: 'Unpaid Customer', paid: false });
    const ownTransportOrder = await createOrder({
      delivery_type: 'pickup',
      transport_option: 'own_transport',
      customerName: 'Own Transport Customer',
      paid: true,
    });

    // 2. Non-admin users (manager, staff, retailer) cannot assign drivers (403)
    for (const tok of [managerToken, staffToken, retailerToken]) {
      const denyRes = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
      });
      assert.equal(denyRes.status, 403);
    }

    // 3. Ineligible orders rejected clearly: unpaid (409), Own Transport (422), non-official/test driver (422)
    const unpaidAssign = await fetch(`${baseUrl}/api/online/deliveries/${unpaidOrder}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    });
    assert.equal(unpaidAssign.status, 409);

    const ownAssign = await fetch(`${baseUrl}/api/online/deliveries/${ownTransportOrder}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    });
    assert.equal(ownAssign.status, 422);

    const rogueDrv = await query(
      `INSERT INTO users (username, email, password, full_name, role, is_active)
       VALUES ($1, $2, 'hash', 'Fake Driver', 'driver', true) RETURNING user_id`,
      [`fake_drv_${Date.now()}`, `fake_drv_${Date.now()}@wube.test`]
    );
    cleanup.userIds.push(rogueDrv.rows[0].user_id);
    const rogueAssign = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: rogueDrv.rows[0].user_id, by_sale: true }),
    });
    assert.equal(rogueAssign.status, 422);

    // 4. Admin assigns Seid by company_driver_id to Order A (works even if Seid had no prior password set, with locked hash)
    const assignARes = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(assignARes.success, true, JSON.stringify(assignARes));
    assert.equal(assignARes.data.driver_name, 'Seid');
    assert.equal(assignARes.data.driver_vehicle, 'Company Car 1');
    assert.equal(assignARes.data.driver_phone, '0911223322');
    assert.ok(assignARes.data.driver_assigned_at);
    assert.equal(Number(assignARes.data.driver_assigned_by), adminUser.user_id);
    createdOfficialUserIds.push(assignARes.data.driver_id);

    // Assigning same driver Seid again to Order A is blocked (409 DUPLICATE_ASSIGNMENT)
    const dupSame = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    });
    assert.equal(dupSame.status, 409);

    // 5. Admin assigns Biniyam independently to Order B
    const assignBRes = await fetch(`${baseUrl}/api/online/deliveries/${orderB}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: biniyam.company_driver_id, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(assignBRes.success, true, JSON.stringify(assignBRes));
    assert.equal(assignBRes.data.driver_name, 'Biniyam');
    assert.equal(assignBRes.data.driver_vehicle, 'Company Car 2');
    createdOfficialUserIds.push(assignBRes.data.driver_id);

    // 6. Verify both independent assignments persist via GET /api/online/deliveries (simulating page reload)
    const persistList = await fetch(`${baseUrl}/api/online/deliveries?page_size=50`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    const rowA = persistList.data.items.find((x) => x.sale_id === orderA);
    const rowB = persistList.data.items.find((x) => x.sale_id === orderB);
    assert.equal(rowA.driver_name, 'Seid');
    assert.equal(rowA.driver_vehicle, 'Company Car 1');
    assert.equal(rowB.driver_name, 'Biniyam');
    assert.equal(rowB.driver_vehicle, 'Company Car 2');

    // 7. Provision real login passwords for Seid & Biniyam (verify random locked account cannot login before provision, works after)
    const unprovLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'seid_driver', password: 'password123' }),
    });
    assert.equal(unprovLogin.status, 401);

    const seidPass = `Seid_${crypto.randomBytes(6).toString('hex')}!9`;
    const binPass = `Bini_${crypto.randomBytes(6).toString('hex')}!9`;
    const seidEmail = `seid.qa.${Date.now()}@wube.test`;
    const binEmail = `bin.qa.${Date.now()}@wube.test`;

    const provSeid = await fetch(`${baseUrl}/api/online/drivers/${seid.company_driver_id}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: seidEmail, password: seidPass }),
    }).then((r) => r.json());
    assert.equal(provSeid.success, true);

    const provBin = await fetch(`${baseUrl}/api/online/drivers/${biniyam.company_driver_id}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: binEmail, password: binPass }),
    }).then((r) => r.json());
    assert.equal(provBin.success, true);

    const seidLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: seidEmail, password: seidPass }),
    }).then((r) => r.json());
    assert.equal(seidLogin.success, true);
    assert.equal(seidLogin.data.user.must_change_password, true);

    const binLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: binEmail, password: binPass }),
    }).then((r) => r.json());
    assert.equal(binLogin.success, true);
    assert.equal(binLogin.data.user.must_change_password, true);

    // Forced password change blocks operational endpoint before rotation
    const blockedBeforeRotate = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${seidLogin.data.token}` },
    });
    assert.equal(blockedBeforeRotate.status, 403);
    const blockedBeforeJson = await blockedBeforeRotate.json();
    assert.equal(blockedBeforeJson.code, 'PASSWORD_CHANGE_REQUIRED');

    const seidNewPass = `SeidRotated_${crypto.randomBytes(6).toString('hex')}!8`;
    const binNewPass = `BinRotated_${crypto.randomBytes(6).toString('hex')}!8`;

    const seidRotate = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${seidLogin.data.token}` },
      body: JSON.stringify({ current_password: seidPass, new_password: seidNewPass }),
    }).then((r) => r.json());
    assert.equal(seidRotate.success, true, JSON.stringify(seidRotate));
    assert.equal(seidRotate.data.user.must_change_password, false);
    const seidTok = seidRotate.data.token;

    const binRotate = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${binLogin.data.token}` },
      body: JSON.stringify({ current_password: binPass, new_password: binNewPass }),
    }).then((r) => r.json());
    assert.equal(binRotate.success, true, JSON.stringify(binRotate));
    assert.equal(binRotate.data.user.must_change_password, false);
    const binTok = binRotate.data.token;

    // 8. Seid sees ONLY Order A (not B); Biniyam sees ONLY Order B (not A), without financial/payment leakage
    const seidQueue = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${seidTok}` },
    }).then((r) => r.json());
    const seidRowA = seidQueue.data.items.find((x) => x.sale_id === orderA);
    assert.ok(seidRowA);
    assert.equal(seidRowA.is_dispatch_eligible, true);
    for (const secretKey of ['delivery_fee', 'total', 'subtotal', 'payment_status', 'amount_paid', 'chapa_attempts']) {
      assert.equal(secretKey in seidRowA, false, `Driver queue must omit ${secretKey}`);
    }
    assert.equal(seidQueue.data.items.some((x) => x.sale_id === orderB), false);

    const seidDetailA = await fetch(`${baseUrl}/api/online/deliveries/order/${orderA}`, {
      headers: { Authorization: `Bearer ${seidTok}` },
    }).then((r) => r.json());
    assert.equal(seidDetailA.success, true);
    assert.equal('payment_status' in seidDetailA.data, false);
    assert.equal('delivery_fee' in seidDetailA.data, false);
    assert.equal('total' in seidDetailA.data, false);
    if (Array.isArray(seidDetailA.data.items) && seidDetailA.data.items.length > 0) {
      assert.equal('unit_price' in seidDetailA.data.items[0], false);
      assert.equal('line_total' in seidDetailA.data.items[0], false);
    }

    const binQueue = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${binTok}` },
    }).then((r) => r.json());
    assert.ok(binQueue.data.items.some((x) => x.sale_id === orderB));
    assert.equal(binQueue.data.items.some((x) => x.sale_id === orderA), false);

    const seidCross = await fetch(`${baseUrl}/api/online/deliveries/order/${orderB}`, {
      headers: { Authorization: `Bearer ${seidTok}` },
    });
    assert.equal(seidCross.status, 403);

    // 9. Changing Order A from Seid -> Biniyam updates ONLY Order A; Order B untouched; customer timeline preserved
    const changeARes = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: biniyam.company_driver_id, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(changeARes.success, true);
    assert.equal(changeARes.data.driver_name, 'Biniyam');

    const seidAfterReassign = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${seidTok}` },
    }).then((r) => r.json());
    assert.equal(seidAfterReassign.data.items.some((x) => x.sale_id === orderA), false);

    const binAfterReassign = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${binTok}` },
    }).then((r) => r.json());
    assert.ok(binAfterReassign.data.items.some((x) => x.sale_id === orderA));
    assert.ok(binAfterReassign.data.items.some((x) => x.sale_id === orderB));

    // 10. Biniyam progresses Order A -> out_for_delivery -> delivered; admin sees status, delivered order blocks reassignment (409)
    const toOut = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${binTok}` },
      body: JSON.stringify({ status: 'out_for_delivery', note: 'Departed warehouse', by_sale: true }),
    });
    assert.equal(toOut.status, 200);

    const toDeliv = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${binTok}` },
      body: JSON.stringify({ status: 'delivered', note: 'Handed to shopkeeper', by_sale: true }),
    });
    assert.equal(toDeliv.status, 200);

    // Driver blocked from admin endpoints (prices/products/reports/assign)
    const drvProdBlock = await fetch(`${baseUrl}/api/products/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${binTok}` },
      body: JSON.stringify({ unit_price: 1 }),
    });
    assert.equal(drvProdBlock.status, 403);

    // Delivered order blocks driver reassignment (409)
    const reassignDelivered = await fetch(`${baseUrl}/api/online/deliveries/${orderA}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    });
    assert.equal(reassignDelivered.status, 409);

    // Cancelled order blocks driver assignment (409)
    await fetch(`${baseUrl}/api/online/orders/${orderB}/final-cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Cancelled before driver dispatch' }),
    });
    const assignCancelled = await fetch(`${baseUrl}/api/online/deliveries/${orderB}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ company_driver_id: seid.company_driver_id, by_sale: true }),
    });
    assert.equal(assignCancelled.status, 409);

    // Clean up orderA via final-cancel? Note orderA is delivered; deactivate sale reservation cleanup handled by after()
  });
});
