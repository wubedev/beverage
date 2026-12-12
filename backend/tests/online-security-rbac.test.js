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

describe('Online Ordering & Deliveries Security / RBAC Matrix', () => {
  let server;
  let baseUrl;
  let cleanup = { userIds: [], retailerIds: [], saleIds: [] };
  let tokens = {};
  let data = {};

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'online-security-rbac.test.js' });

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    const uniq = Date.now();
    const makeUser = async (role, tag = '') => {
      const { rows: [u] } = await query(
        `INSERT INTO users (username, email, password, full_name, role, is_active)
         VALUES ($1, $2, 'hash', $3, $4, true) RETURNING user_id, role`,
        [`rbac_${role}_${tag}${uniq}`, `rbac_${role}_${tag}${uniq}@test.local`, `Test ${role}`, role]
      );
      cleanup.userIds.push(u.user_id);
      return u;
    };

    const adminU = await makeUser('admin');
    const staffU = await makeUser('staff');
    const driverAU = await makeUser('driver', 'A');
    const driverBU = await makeUser('driver', 'B');
    const retUserA = await makeUser('retailer', 'A');
    const retUserB = await makeUser('retailer', 'B');

    const { rows: [retA] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved) VALUES ($1, $2, $3, true, true) RETURNING retailer_id`,
      [retUserA.user_id, `RBAC Ret A ${uniq}`, `094${String(uniq).slice(-7)}`]
    );
    const { rows: [retB] } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved) VALUES ($1, $2, $3, true, true) RETURNING retailer_id`,
      [retUserB.user_id, `RBAC Ret B ${uniq}`, `095${String(uniq).slice(-7)}`]
    );
    cleanup.retailerIds.push(retA.retailer_id, retB.retailer_id);

    tokens = {
      admin: signToken(adminU),
      staff: signToken(staffU),
      driverA: signToken(driverAU),
      driverB: signToken(driverBU),
      retailerA: signToken(retUserA),
      retailerB: signToken(retUserB),
    };

    // Seed 1 paid owner_delivery, 1 paid pickup, 1 unpaid pending online order
    const { rows: [paidDeliverySale] } = await query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, delivery_type, delivery_zone, delivery_address, customer_name, customer_phone, is_online, status, payment_status, amount_paid)
       VALUES ($1, $2, 500, 100, 600, 'owner_delivery', 'Bole', 'Near Atlas', 'Alice', '0911223344', true, 'completed', 'paid', 600) RETURNING sale_id`,
      [retA.retailer_id, adminU.user_id]
    );
    const { rows: [paidPickupSale] } = await query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, delivery_type, customer_name, customer_phone, is_online, status, payment_status, amount_paid)
       VALUES ($1, $2, 300, 0, 300, 'pickup', 'Bob', '0922334455', true, 'completed', 'paid', 300) RETURNING sale_id`,
      [retA.retailer_id, adminU.user_id]
    );
    const { rows: [unpaidPendingSale] } = await query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, delivery_type, customer_name, customer_phone, is_online, status, payment_status, amount_paid)
       VALUES ($1, $2, 200, 0, 200, 'owner_delivery', 'Eve', '0933445566', true, 'pending', 'unpaid', 0) RETURNING sale_id`,
      [retA.retailer_id, retUserA.user_id]
    );
    cleanup.saleIds.push(paidDeliverySale.sale_id, paidPickupSale.sale_id, unpaidPendingSale.sale_id);

    const { rows: [delDelivery] } = await query(
      `INSERT INTO deliveries (sale_id, driver_id, status) VALUES ($1, $2, 'assigned') RETURNING delivery_id`,
      [paidDeliverySale.sale_id, driverAU.user_id]
    );
    const { rows: [delPickup] } = await query(
      `INSERT INTO deliveries (sale_id, status) VALUES ($1, 'pending') RETURNING delivery_id`,
      [paidPickupSale.sale_id]
    );

    data = {
      driverAId: driverAU.user_id,
      driverBId: driverBU.user_id,
      paidDeliverySaleId: paidDeliverySale.sale_id,
      paidPickupSaleId: paidPickupSale.sale_id,
      unpaidPendingSaleId: unpaidPendingSale.sale_id,
      delDeliveryId: delDelivery.delivery_id,
      delPickupId: delPickup.delivery_id,
    };
  });

  after(async () => {
    try {
      if (cleanup.saleIds.length) {
        await query(`DELETE FROM deliveries WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]);
        await query(`DELETE FROM sales WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]);
      }
      if (cleanup.retailerIds.length) await query(`DELETE FROM retailers WHERE retailer_id = ANY($1::int[])`, [cleanup.retailerIds]);
      if (cleanup.userIds.length) await query(`DELETE FROM users WHERE user_id = ANY($1::int[])`, [cleanup.userIds]);
    } catch {
      // Keep exit clean if append-only audit_log references exist
    } finally {
      if (server) await new Promise((r) => server.close(r));
      await pool.end();
    }
  });

  async function reqJson(method, pathSuffix, token, body) {
    const res = await fetch(`${baseUrl}${pathSuffix}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  }

  test('Retailer ownership & strict Chapa input checks', async () => {
    // Client supplying forged `amount` to /chapa/initialize is rejected (400 BAD_INPUT via .strict())
    const tamper = await reqJson('POST', '/chapa/initialize', tokens.retailerA, {
      sale_id: data.unpaidPendingSaleId,
      amount: 1,
    });
    assert.equal(tamper.status, 400);

    // Retailer B cannot initialize, inspect, or cancel Retailer A's order
    const initOther = await reqJson('POST', '/chapa/initialize', tokens.retailerB, {
      sale_id: data.unpaidPendingSaleId,
    });
    assert.equal(initOther.status, 403);

    const viewOther = await reqJson('GET', `/online/orders/${data.unpaidPendingSaleId}`, tokens.retailerB);
    assert.equal(viewOther.status, 404);

    // Retailer blocked from admin deliveries
    const delBlock = await reqJson('GET', '/online/deliveries', tokens.retailerA);
    assert.equal(delBlock.status, 403);
  });

  test('Staff access, Pickup filter, Driver scoping, unpaid dispatch lock & audit trail', async () => {
    // Staff loads /online/deliveries?fulfillment_type=pickup (fixes 403 bug)
    const staffPickup = await reqJson('GET', '/online/deliveries?fulfillment_type=pickup', tokens.staff);
    assert.equal(staffPickup.status, 200);
    assert.ok(staffPickup.json.data.items.some((x) => x.sale_id === data.paidPickupSaleId));
    assert.ok(staffPickup.json.data.items.every((x) => x.delivery_type === 'pickup'));

    // Staff can prep & mark paid warehouse pickup delivered (picked up), cannot assign drivers
    const staffAssign = await reqJson('PATCH', `/online/deliveries/${data.delDeliveryId}/assign`, tokens.staff, {
      driver_id: data.driverAId,
    });
    assert.equal(staffAssign.status, 403);

    await reqJson('PATCH', `/online/deliveries/${data.delPickupId}/status`, tokens.staff, { status: 'confirmed' });
    await reqJson('PATCH', `/online/deliveries/${data.delPickupId}/status`, tokens.staff, { status: 'processing' });
    await reqJson('PATCH', `/online/deliveries/${data.delPickupId}/status`, tokens.staff, { status: 'ready_for_dispatch' });
    const staffPicked = await reqJson('PATCH', `/online/deliveries/${data.delPickupId}/status`, tokens.staff, {
      status: 'delivered',
      note: 'Collected by customer at gate',
    });
    assert.equal(staffPicked.status, 200);
    assert.equal(staffPicked.json.data.status, 'delivered');

    // Driver B sees ZERO deliveries when assigned only to Driver A, and gets 403 inspecting Driver A's detail
    const driverBList = await reqJson('GET', '/online/deliveries', tokens.driverB);
    assert.equal(driverBList.status, 200);
    assert.equal(driverBList.json.data.items.some((x) => x.sale_id === data.paidDeliverySaleId), false);

    const driverBDetail = await reqJson('GET', `/online/deliveries/order/${data.paidDeliverySaleId}`, tokens.driverB);
    assert.equal(driverBDetail.status, 403);

    // Driver A sees own delivery, transitions assigned -> out_for_delivery -> delivered, preserves payment_status & audit timeline
    const driverAList = await reqJson('GET', '/online/deliveries', tokens.driverA);
    assert.equal(driverAList.status, 200);
    assert.ok(driverAList.json.data.items.some((x) => x.sale_id === data.paidDeliverySaleId));

    const outRes = await reqJson('PATCH', `/online/deliveries/${data.delDeliveryId}/status`, tokens.driverA, {
      status: 'out_for_delivery',
    });
    assert.equal(outRes.status, 200);

    const delRes = await reqJson('PATCH', `/online/deliveries/${data.delDeliveryId}/status`, tokens.driverA, {
      status: 'delivered',
      note: 'Signed receipt #44',
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.data.status_changed_by, data.driverAId);

    // Detail modal endpoint includes audit timeline
    const detailRes = await reqJson('GET', `/online/deliveries/order/${data.paidDeliverySaleId}`, tokens.admin);
    assert.equal(detailRes.status, 200);
    assert.ok(detailRes.json.data.timeline.some((t) => t.action === 'DELIVERY_STATUS_CHANGE'));

    // D2: Unpaid order may be confirmed/prepped (200), while dispatch and driver assignment remain blocked (409 UNPAID_ORDER_DISPATCH_BLOCKED)
    for (const stepStatus of ['confirmed', 'processing', 'ready_for_dispatch']) {
      const prepRes = await reqJson('PATCH', `/online/deliveries/${data.unpaidPendingSaleId}/status`, tokens.admin, {
        status: stepStatus,
        by_sale: true,
      });
      assert.equal(prepRes.status, 200);
    }

    const { rows: [officialDrv] } = await query(
      `SELECT company_driver_id FROM company_drivers WHERE is_active = true ORDER BY company_driver_id LIMIT 1`
    );
    if (officialDrv) {
      const unpaidAssignBlock = await reqJson('PATCH', `/online/deliveries/${data.unpaidPendingSaleId}/assign`, tokens.admin, {
        company_driver_id: officialDrv.company_driver_id,
        by_sale: true,
      });
      assert.equal(unpaidAssignBlock.status, 409);
    }

    const unpaidDispatchBlock = await reqJson('PATCH', `/online/deliveries/${data.unpaidPendingSaleId}/status`, tokens.admin, {
      status: 'dispatched',
      by_sale: true,
    });
    assert.equal(unpaidDispatchBlock.status, 409);
  });
});
