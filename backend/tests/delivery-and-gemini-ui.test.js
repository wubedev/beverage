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
const assistantService = require('../services/assistant.service');

describe('Wube Beverage — Delivery Transport Options, Official Company Drivers, Receipt Confirmation & Gemini BI UI', () => {
  let server;
  let baseUrl;
  let adminUser;
  let managerUser;
  let staffUser;
  let retailerAUser;
  let retailerBUser;
  let adminToken;
  let managerToken;
  let staffToken;
  let retailerAToken;
  let retailerBToken;
  let retailerAId;
  let testProductId;
  let testSupplierId;
  let testCategoryId;
  let testBrandId;
  let originalDrivers = [];
  let createdOfficialDriverUserIds = [];

  const cleanup = {
    saleIds: [],
    userIds: [],
    retailerIds: [],
    supplierIds: [],
    productIds: [],
    brandIds: [],
  };

  function signToken(u) {
    return jwt.sign(
      { userId: u.user_id, role: u.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
  }

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'delivery-and-gemini-ui.test.js' });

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

    adminUser = await insUser('DLV Admin', `dlv_admin_${ts}@wube.test`, 'admin');
    managerUser = await insUser('DLV Manager', `dlv_mgr_${ts}@wube.test`, 'manager');
    staffUser = await insUser('DLV Staff', `dlv_staff_${ts}@wube.test`, 'staff');
    retailerAUser = await insUser('DLV Customer A', `dlv_ret_a_${ts}@wube.test`, 'retailer');
    retailerBUser = await insUser('DLV Customer B', `dlv_ret_b_${ts}@wube.test`, 'retailer');

    const { rows: [retA] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Qebele 01 Main Rd', 'Qebele 01', 50000, true, true)
       RETURNING retailer_id`,
      [retailerAUser.user_id, `DLV Shop A ${ts}`, `0912${String(ts).slice(-6)}`]
    );
    const { rows: [retB] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active, is_approved)
       VALUES ($1, $2, $3, 'Qebele 01 Side Rd', 'Qebele 01', 50000, true, true)
       RETURNING retailer_id`,
      [retailerBUser.user_id, `DLV Shop B ${ts}`, `0913${String(ts).slice(-6)}`]
    );
    retailerAId = retA.retailer_id;
    cleanup.retailerIds.push(retA.retailer_id, retB.retailer_id);

    adminToken = signToken(adminUser);
    managerToken = signToken(managerUser);
    staffToken = signToken(staffUser);
    retailerAToken = signToken(retailerAUser);
    retailerBToken = signToken(retailerBUser);

    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone, address, is_active)
       VALUES ($1, $2, 'Depot St', true)
       RETURNING supplier_id`,
      [`DLV Supplier ${ts}`, `0914${String(ts).slice(-6)}`]
    );
    testSupplierId = sup.supplier_id;
    cleanup.supplierIds.push(testSupplierId);

    const { rows: [cat] } = await query(
      `SELECT category_id FROM categories WHERE LOWER(name) = 'water' LIMIT 1`
    );
    testCategoryId = cat.category_id;

    const { rows: [brand] } = await query(
      `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`,
      [`DLVBrand_${ts}`, testCategoryId]
    );
    testBrandId = brand.brand_id;
    cleanup.brandIds.push(testBrandId);

    const { rows: [prod] } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, reorder_level, is_active, active)
       VALUES ($1, $2, $3, '1L', 250.00, 5, true, true)
       RETURNING product_id`,
      [`DLV Water 1L ${ts}`, testCategoryId, testBrandId]
    );
    testProductId = prod.product_id;
    cleanup.productIds.push(testProductId);

    // Purchase 50 Dozen into active stock
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: testSupplierId,
        items: [{ product_id: testProductId, quantity: 50, unit_cost: 150, purchase_unit: 'Dozen', expiry_date: '2029-12-31' }],
        amount_paid: 7500,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(purRes.success, true, JSON.stringify(purRes));

    // Ensure Qebele 01 active delivery rate exists for Water (without overwriting if present)
    const { rows: q01Rates } = await query(
      `SELECT rate_id, fee_per_unit FROM delivery_rates WHERE zone = 'Qebele 01' AND category_id = $1 AND is_active = true`,
      [testCategoryId]
    );
    assert.ok(q01Rates.length > 0, 'Expected active Qebele 01 delivery rate for Water');

    const { rows: drvSnapshot } = await query(
      `SELECT company_driver_id, user_id, suggested_username FROM company_drivers ORDER BY company_driver_id`
    );
    originalDrivers = drvSnapshot;
  });

  after(async () => {
    try {
      const ts = Date.now();
      for (const drv of originalDrivers) {
        await query(
          `UPDATE company_drivers SET user_id = $1 WHERE company_driver_id = $2`,
          [drv.user_id, drv.company_driver_id]
        ).catch(() => {});
      }
      for (const uid of createdOfficialDriverUserIds) {
        await query(
          `UPDATE users
           SET username = $1, email = $2, is_active = false
           WHERE user_id = $3`,
          [`ephemeral_drv_${uid}_${ts}`, `ephemeral_drv_${uid}_${ts}@wube.test`, uid]
        ).catch(() => {});
      }
      if (cleanup.saleIds.length > 0) {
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

  test('Warehouse Pickup transport choices, Official Company Drivers (Seid & Biniyam), Driver Dashboard Scoping, Receipt Confirmation & Gemini BI Artifacts', async () => {
    // 1. Official company drivers list returns ONLY Seid and Biniyam for admin/manager; blocked for staff/retailer
    const staffDrvRes = await fetch(`${baseUrl}/api/online/drivers`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(staffDrvRes.status, 403);

    const drvRes = await fetch(`${baseUrl}/api/online/drivers`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(drvRes.success, true);
    assert.equal(drvRes.data.length, 2);
    const names = drvRes.data.map((d) => d.full_name).sort();
    assert.deepEqual(names, ['Biniyam', 'Seid']);

    // 2. Provision Seid & Biniyam logins if not yet provisioned (non-admin blocked)
    const seidProfile = drvRes.data.find((d) => d.full_name === 'Seid');
    const biniyamProfile = drvRes.data.find((d) => d.full_name === 'Biniyam');

    const nonAdminProv = await fetch(`${baseUrl}/api/online/drivers/${seidProfile.company_driver_id}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ email: 'seid.shouldfail@wube.test', password: crypto.randomBytes(8).toString('hex') }),
    });
    assert.equal(nonAdminProv.status, 403);

    let seidUserId = seidProfile.user_id;
    let biniyamUserId = biniyamProfile.user_id;
    let seidToken;
    let biniyamToken;
    if (!seidUserId) {
      const seidTempPass = crypto.randomBytes(10).toString('hex');
      const seidEmail = `seid_${Date.now()}@wube.test`;
      const pRes = await fetch(`${baseUrl}/api/online/drivers/${seidProfile.company_driver_id}/provision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ email: seidEmail, password: seidTempPass }),
      }).then((r) => r.json());
      assert.equal(pRes.success, true, JSON.stringify(pRes));
      seidUserId = pRes.data.user_id;
      createdOfficialDriverUserIds.push(seidUserId);

      const sLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: seidEmail, password: seidTempPass }),
      }).then((r) => r.json());
      assert.equal(sLogin.data.user.must_change_password, true);

      const sRot = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sLogin.data.token}` },
        body: JSON.stringify({ current_password: seidTempPass, new_password: `New_${seidTempPass}` }),
      }).then((r) => r.json());
      assert.equal(sRot.success, true);
      seidToken = sRot.data.token;
    } else {
      seidToken = signToken({ user_id: seidUserId, role: 'driver' });
    }
    if (!biniyamUserId) {
      const binTempPass = crypto.randomBytes(10).toString('hex');
      const binEmail = `biniyam_${Date.now()}@wube.test`;
      const pRes = await fetch(`${baseUrl}/api/online/drivers/${biniyamProfile.company_driver_id}/provision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ email: binEmail, password: binTempPass }),
      }).then((r) => r.json());
      assert.equal(pRes.success, true, JSON.stringify(pRes));
      biniyamUserId = pRes.data.user_id;
      createdOfficialDriverUserIds.push(biniyamUserId);

      const bLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: binEmail, password: binTempPass }),
      }).then((r) => r.json());
      assert.equal(bLogin.data.user.must_change_password, true);

      const bRot = await fetch(`${baseUrl}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bLogin.data.token}` },
        body: JSON.stringify({ current_password: binTempPass, new_password: `New_${binTempPass}` }),
      }).then((r) => r.json());
      assert.equal(bRot.success, true);
      biniyamToken = bRot.data.token;
    } else {
      biniyamToken = signToken({ user_id: biniyamUserId, role: 'driver' });
    }

    // 3. Customer places Warehouse Pickup with Option A: My Own Transport (FREE)
    const ownOrderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerAToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 2, expected_size: '1L' }],
        delivery_type: 'pickup',
        transport_option: 'own_transport',
        customer_name: 'Abebe Customer',
        customer_phone: '0911220011',
        payment_method: 'chapa',
        client_order_key: crypto.randomUUID(),
      }),
    }).then((r) => r.json());
    assert.equal(ownOrderRes.success, true, JSON.stringify(ownOrderRes));
    const ownSaleId = ownOrderRes.data.sale_id;
    cleanup.saleIds.push(ownSaleId);
    assert.equal(Number(ownOrderRes.data.delivery_fee), 0);
    assert.equal(ownOrderRes.data.delivery_type, 'pickup');
    assert.equal(ownOrderRes.data.transport_option, 'own_transport');

    // Mark Own Transport order paid cleanly (D1: reservation stays active until confirm-delivery deducts stock once)
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, chapa_reference, amount, currency, status, verified_at)
       VALUES ($1, $2, $3, $4, 'ETB', 'success', NOW())`,
      [ownSaleId, `WUBE-OWN-${ownSaleId}`, `CHAPA-OWN-${ownSaleId}`, ownOrderRes.data.total]
    );
    await query(
      `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
       VALUES ($1, $2, 'chapa', $3, $4)`,
      [ownSaleId, ownOrderRes.data.total, `WUBE-OWN-${ownSaleId}`, adminUser.user_id]
    );
    await query(
      `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
       VALUES ($1, $2, $3, 'chapa', $4, $5)`,
      [ownSaleId, retailerAId, ownOrderRes.data.total, `WUBE-OWN-${ownSaleId}`, adminUser.user_id]
    );
    await query(
      `UPDATE stock_reservations SET is_confirmed = true, expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [ownSaleId]
    );
    await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [ownSaleId]);

    // Assigning a driver to Own Transport order is rejected
    const ownAssignRes = await fetch(`${baseUrl}/api/online/deliveries/${ownSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: seidUserId, by_sale: true }),
    });
    assert.equal(ownAssignRes.status, 422);

    // 4. Customer confirms receipt on paid Own Transport order -> completed, idempotent, stock unchanged
    const { rows: [stockBeforeOwnConfirm] } = await query(
      `SELECT available FROM v_pos_catalog WHERE product_id = $1`,
      [testProductId]
    );
    const ownConfirmRes = await fetch(`${baseUrl}/api/online/orders/${ownSaleId}/confirm-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerAToken}` },
    }).then((r) => r.json());
    assert.equal(ownConfirmRes.success, true, JSON.stringify(ownConfirmRes));
    assert.equal(ownConfirmRes.data.delivery_status, 'delivered');
    assert.equal(ownConfirmRes.data.already_confirmed, false);
    assert.ok(ownConfirmRes.data.customer_confirmed_at);

    const ownConfirmRepeat = await fetch(`${baseUrl}/api/online/orders/${ownSaleId}/confirm-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerAToken}` },
    }).then((r) => r.json());
    assert.equal(ownConfirmRepeat.success, true);
    assert.equal(ownConfirmRepeat.data.already_confirmed, true);

    const { rows: [stockAfterOwnConfirm] } = await query(
      `SELECT available FROM v_pos_catalog WHERE product_id = $1`,
      [testProductId]
    );
    assert.equal(Number(stockAfterOwnConfirm.available), Number(stockBeforeOwnConfirm.available));

    // 5. Missing rate Qebele rejects Wube Company Car checkout cleanly
    const missingZoneOrder = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerAToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 1, expected_size: '1L' }],
        delivery_type: 'owner_delivery',
        transport_option: 'company_vehicle',
        delivery_zone: 'Qebele 99 Nonexistent',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Near Station',
        delivery_address: 'Adama, Near Station',
        customer_name: 'Abebe Customer',
        customer_phone: '0911220011',
        payment_method: 'chapa',
        client_order_key: crypto.randomUUID(),
      }),
    });
    assert.equal(missingZoneOrder.status, 422);

    // 6. Customer places Wube Company Car order (Qebele 01 active rate)
    const { rows: [q01Rate] } = await query(
      `SELECT fee_per_order, COALESCE(fee_per_unit, fee_per_crate, 0) AS fee_per_unit
       FROM delivery_rates WHERE zone = 'Qebele 01' AND category_id = $1 AND is_active = true LIMIT 1`,
      [testCategoryId]
    );
    const expectedFee = Number(q01Rate.fee_per_order || 0) + Number(q01Rate.fee_per_unit || 0) * 3;

    const carOrderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerAToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 3, expected_size: '1L' }],
        delivery_type: 'owner_delivery',
        transport_option: 'company_vehicle',
        delivery_zone: 'Qebele 01',
        delivery_subcity: 'Bole',
        delivery_kebele: '01',
        delivery_house_no: 'B-12',
        delivery_landmark: 'Behind Central Mosque',
        delivery_address: 'Bole, Kebele 01, House B-12, Near Behind Central Mosque',
        customer_name: 'Mekdes Customer',
        customer_phone: '0922446688',
        payment_method: 'chapa',
        client_order_key: crypto.randomUUID(),
      }),
    }).then((r) => r.json());
    assert.equal(carOrderRes.success, true, JSON.stringify(carOrderRes));
    const carSaleId = carOrderRes.data.sale_id;
    cleanup.saleIds.push(carSaleId);
    assert.equal(Number(carOrderRes.data.delivery_fee), expectedFee);
    assert.equal(carOrderRes.data.delivery_type, 'owner_delivery');
    assert.equal(carOrderRes.data.transport_option, 'company_vehicle');

    // Unpaid order receipt confirmation is blocked (409)
    const unpaidConfirm = await fetch(`${baseUrl}/api/online/orders/${carSaleId}/confirm-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerAToken}` },
    });
    assert.equal(unpaidConfirm.status, 409);

    // Mark order paid pre-dispatch with synchronized payment rows (driver assignment happens before items leave stock at dispatch)
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, chapa_reference, amount, currency, status, verified_at)
       VALUES ($1, $2, $3, $4, 'ETB', 'success', NOW())`,
      [carSaleId, `WUBE-CAR-${carSaleId}`, `CHAPA-CAR-${carSaleId}`, carOrderRes.data.total]
    );
    await query(
      `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
       VALUES ($1, $2, 'chapa', $3, $4)`,
      [carSaleId, carOrderRes.data.total, `WUBE-CAR-${carSaleId}`, adminUser.user_id]
    );
    await query(
      `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
       VALUES ($1, $2, $3, 'chapa', $4, $5)`,
      [carSaleId, retailerAId, carOrderRes.data.total, `WUBE-CAR-${carSaleId}`, adminUser.user_id]
    );
    await query(
      `UPDATE stock_reservations SET is_confirmed = true, expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [carSaleId]
    );
    await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [carSaleId]);

    // Unauthorized retailer B cannot confirm Retailer A's order (403)
    const crossCustomerConfirm = await fetch(`${baseUrl}/api/online/orders/${carSaleId}/confirm-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerBToken}` },
    });
    assert.equal(crossCustomerConfirm.status, 403);

    // 7. Assigning non-driver user (staff) AND non-official driver user are both blocked
    const badAssign = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: staffUser.user_id, by_sale: true }),
    });
    assert.equal(badAssign.status, 422);
    const badAssignJson = await badAssign.json();
    assert.equal(badAssignJson.code, 'INVALID_DRIVER');

    const { rows: [rogueDrv] } = await query(
      `INSERT INTO users (username, full_name, email, password, role, is_active)
       VALUES ($1, 'Rogue Test Driver', $2, 'hash', 'driver', true)
       RETURNING user_id`,
      [`rogue_drv_${Date.now()}`, `rogue_drv_${Date.now()}@wube.test`]
    );
    cleanup.userIds.push(rogueDrv.user_id);
    const rogueAssign = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: rogueDrv.user_id, by_sale: true }),
    });
    assert.equal(rogueAssign.status, 422);
    const rogueAssignJson = await rogueAssign.json();
    assert.equal(rogueAssignJson.code, 'DRIVER_NOT_AUTHORIZED');

    // 8. Admin assigns Seid -> records driver_assigned_at & assignment_history; reassigning to Biniyam appends history
    const assignSeid = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: seidUserId, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(assignSeid.success, true, JSON.stringify(assignSeid));
    assert.equal(assignSeid.data.driver_id, seidUserId);
    assert.ok(assignSeid.data.driver_assigned_at);

    // Non-admin manager cannot assign or change drivers (403); Admin assigns Biniyam cleanly
    const mgrAssignBlocked = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ driver_id: biniyamUserId, by_sale: true }),
    });
    assert.equal(mgrAssignBlocked.status, 403);

    const assignBiniyam = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ driver_id: biniyamUserId, by_sale: true }),
    }).then((r) => r.json());
    assert.equal(assignBiniyam.success, true, JSON.stringify(assignBiniyam));
    assert.equal(assignBiniyam.data.driver_id, biniyamUserId);
    assert.equal(assignBiniyam.data.assignment_history.length, 2);
    assert.equal(assignBiniyam.data.assignment_history[1].previous_driver_id, seidUserId);
    assert.equal(assignBiniyam.data.assignment_history[1].new_driver_id, biniyamUserId);

    // 9. Driver Dashboard Scoping: Biniyam sees carSaleId, Seid does NOT (403 on detail and omitted in list)
    const biniyamList = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${biniyamToken}` },
    }).then((r) => r.json());
    assert.equal(biniyamList.success, true);
    const binItem = biniyamList.data.items.find((i) => i.sale_id === carSaleId);
    assert.ok(binItem);
    assert.equal(binItem.is_dispatch_eligible, true);
    for (const secretKey of ['delivery_fee', 'total', 'subtotal', 'payment_status', 'amount_paid', 'chapa_attempts']) {
      assert.equal(secretKey in binItem, false, `Driver dashboard list must omit ${secretKey}`);
    }

    const seidList = await fetch(`${baseUrl}/api/online/deliveries?fulfillment_type=owner_delivery`, {
      headers: { Authorization: `Bearer ${seidToken}` },
    }).then((r) => r.json());
    assert.equal(seidList.success, true);
    assert.equal(seidList.data.items.some((i) => i.sale_id === carSaleId), false);

    const seidForbiddenDetail = await fetch(`${baseUrl}/api/online/deliveries/order/${carSaleId}`, {
      headers: { Authorization: `Bearer ${seidToken}` },
    });
    assert.equal(seidForbiddenDetail.status, 403);

    // Driver blocked from financial reports & admin endpoints
    const driverFinReport = await fetch(`${baseUrl}/api/reports/overview`, {
      headers: { Authorization: `Bearer ${biniyamToken}` },
    });
    assert.equal(driverFinReport.status, 403);

    // 10. Biniyam progresses delivery stages: assigned -> out_for_delivery -> delivered
    const toOut = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${biniyamToken}` },
      body: JSON.stringify({ status: 'out_for_delivery', note: 'Loaded on Company Car 2', by_sale: true }),
    }).then((r) => r.json());
    assert.equal(toOut.success, true, JSON.stringify(toOut));
    assert.equal(toOut.data.status, 'out_for_delivery');

    const toDelivered = await fetch(`${baseUrl}/api/online/deliveries/${carSaleId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${biniyamToken}` },
      body: JSON.stringify({ status: 'delivered', note: 'Handed to shopkeeper', by_sale: true }),
    }).then((r) => r.json());
    assert.equal(toDelivered.success, true, JSON.stringify(toDelivered));
    assert.equal(toDelivered.data.status, 'delivered');
    assert.ok(toDelivered.data.delivered_at);
    const driverDeliveredAt = new Date(toDelivered.data.delivered_at).toISOString();

    // 11. Customer confirms receipt after driver delivered -> preserves driver's delivered_at and stamps customer_confirmed_at
    const postDriverConfirm = await fetch(`${baseUrl}/api/online/orders/${carSaleId}/confirm-delivery`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${retailerAToken}` },
    }).then((r) => r.json());
    assert.equal(postDriverConfirm.success, true);
    assert.equal(postDriverConfirm.data.already_confirmed, false);
    assert.ok(postDriverConfirm.data.customer_confirmed_at);
    assert.equal(new Date(postDriverConfirm.data.delivered_at).toISOString(), driverDeliveredAt);

    // 12. Gemini AI BI tool accuracy & visual artifacts (metrics + donut/bar charts + tables + active user honesty)
    const onlineSummary = await assistantService.runTool(
      'get_online_order_summary',
      { period: 'this_month' },
      { user_id: adminUser.user_id, role: 'admin' }
    );
    assert.ok(onlineSummary.orders.total_online_orders >= 2);
    assert.ok(onlineSummary.orders.unique_customers >= 1);
    assert.equal(onlineSummary.user_presence.active_online_users_tracked, false);
    assert.equal(onlineSummary.user_presence.currently_active_online_users, null);
    assert.ok(onlineSummary.user_presence.note.toLowerCase().includes('not tracked'));

    const artifacts = assistantService.buildVisualArtifacts([
      { tool: 'get_online_order_summary', data: onlineSummary },
    ]);
    assert.equal(artifacts.reporting_period, onlineSummary.period.label);
    assert.ok(artifacts.summary_cards.some((c) => c.label === 'Total Online Orders' && c.icon === 'orders'));
    assert.ok(artifacts.summary_cards.some((c) => c.label === 'Unique Ordering Customers' && c.icon === 'users'));
    assert.ok(artifacts.charts.some((c) => c.type === 'donut'));
    assert.ok(artifacts.charts.some((c) => c.title === 'Fulfillment Method Split'));
    assert.ok(artifacts.tables.some((t) => t.title.includes('Delivery Fulfillment Status Breakdown')));
  });
});
