'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

describe('Wube Beverage — Customer Order Requests, Approvals & Customer Messages', () => {
  let server;
  let baseUrl;
  let adminUser;
  let managerUser;
  let staffUser;
  let driverUser;
  let retailerUserA;
  let retailerUserB;
  let adminToken;
  let managerToken;
  let staffToken;
  let driverToken;
  let retailerTokenA;
  let retailerTokenB;
  let retailerIdA;
  let retailerIdB;
  let supplierId;
  let productId;
  let qebeleZone;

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
    await assertDisposableDatabase({ query }, { context: 'order-requests-and-messages.test.js' });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const ts = Date.now();
    const hash = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8uT8y8t8u8t8u8t8u8t8u8t8u8t8u';

    const insUser = async (name, email, role) => {
      const { rows } = await query(
        `INSERT INTO users (username, full_name, email, password, role, is_active)
         VALUES ($1, $2, $3, $4, $5, true)
         RETURNING user_id, full_name, email, role`,
        [email, name, email, hash, role]
      );
      cleanup.userIds.push(rows[0].user_id);
      return rows[0];
    };

    adminUser = await insUser('OR Admin', `or_admin_${ts}@wube.test`, 'admin');
    managerUser = await insUser('OR Manager', `or_mgr_${ts}@wube.test`, 'manager');
    staffUser = await insUser('OR Staff', `or_staff_${ts}@wube.test`, 'staff');
    driverUser = await insUser('OR Driver', `or_drv_${ts}@wube.test`, 'driver');
    retailerUserA = await insUser('OR Customer A', `or_cust_a_${ts}@wube.test`, 'retailer');
    retailerUserB = await insUser('OR Customer B', `or_cust_b_${ts}@wube.test`, 'retailer');

    const insRet = async (uid, bName, phone) => {
      const { rows } = await query(
        `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active)
         VALUES ($1, $2, $3, 'Adama St', 'Qebele 01', 50000, true)
         RETURNING retailer_id`,
        [uid, bName, phone]
      );
      cleanup.retailerIds.push(rows[0].retailer_id);
      return rows[0].retailer_id;
    };

    retailerIdA = await insRet(retailerUserA.user_id, `OR Shop A ${ts}`, `0911${String(ts).slice(-6)}`);
    retailerIdB = await insRet(retailerUserB.user_id, `OR Shop B ${ts}`, `0922${String(ts).slice(-6)}`);

    adminToken = signToken(adminUser);
    managerToken = signToken(managerUser);
    staffToken = signToken(staffUser);
    driverToken = signToken(driverUser);
    retailerTokenA = signToken(retailerUserA);
    retailerTokenB = signToken(retailerUserB);

    const { rows: rateRows } = await query(
      `SELECT zone FROM delivery_rates WHERE is_active = true ORDER BY zone LIMIT 1`
    );
    assert.ok(rateRows.length > 0, 'Active Qebele zone must exist in wube_db_test');
    qebeleZone = rateRows[0].zone;

    const { rows: supRows } = await query(
      `INSERT INTO suppliers (name, phone, address, is_active)
       VALUES ($1, $2, 'Supplier Ave', true) RETURNING supplier_id`,
      [`OR Supplier ${ts}`, `0933${String(ts).slice(-6)}`]
    );
    supplierId = supRows[0].supplier_id;
    cleanup.supplierIds.push(supplierId);

    const { rows: catRows } = await query(
      `SELECT category_id FROM categories WHERE LOWER(name) = 'soft drinks' LIMIT 1`
    );
    const catId = catRows[0].category_id;

    const { rows: brandRows } = await query(
      `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`,
      [`ORBrand_${ts}`, catId]
    );
    cleanup.brandIds.push(brandRows[0].brand_id);

    const { rows: prodRows } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, reorder_level, is_active, active)
       VALUES ($1, $2, $3, NULL, 450.00, 5, true, true) RETURNING product_id`,
      [`OR Soda ${ts}`, catId, brandRows[0].brand_id]
    );
    productId = prodRows[0].product_id;
    cleanup.productIds.push(productId);

    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: supplierId,
        items: [{ product_id: productId, quantity: 30, unit_cost: 300, purchase_unit: 'Crate', expiry_date: '2028-12-31' }],
        amount_paid: 9000,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(purRes.success, true, JSON.stringify(purRes));
    cleanup.purchaseIds.push(purRes.data.purchase_id);
  });

  after(async () => {
    try {
      if (cleanup.saleIds.length > 0) {
        await query(`DELETE FROM order_customer_updates WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
        await query(`DELETE FROM order_requests WHERE sale_id = ANY($1::int[])`, [cleanup.saleIds]).catch(() => {});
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

  async function placeAndPayOrder(qty = 4) {
    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        items: [{ product_id: productId, quantity: qty }],
        customer_name: 'OR Customer A',
        customer_phone: '0911223344',
        delivery_type: 'owner_delivery',
        transport_option: 'company_vehicle',
        delivery_zone: qebeleZone,
        delivery_address: 'Original Old Street 12',
        delivery_landmark: 'Near Old Mosque',
        payment_method: 'chapa',
        notes: 'Initial order',
      }),
    }).then((r) => r.json());
    assert.equal(orderRes.success, true, JSON.stringify(orderRes));
    const saleId = orderRes.data.sale_id;
    cleanup.saleIds.push(saleId);

    // Complete payment cleanly via DB transaction state mirroring verified Chapa webhook (D1: reservation held until dispatch)
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, chapa_reference, amount, currency, status, verified_at)
       VALUES ($1, $2, $3, $4, 'ETB', 'success', NOW())`,
      [saleId, `WUBE-OR-${saleId}`, `CHAPA-OR-${saleId}`, orderRes.data.total]
    );
    await query(
      `UPDATE stock_reservations SET is_confirmed = true, expires_at = GREATEST(expires_at, NOW() + INTERVAL '24 hours')
       WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
    await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [saleId]);
    return saleId;
  }

  test('Full lifecycle: address request reject -> re-request & approve -> status customer message -> cancellation & stock/refund safety -> privacy & RBAC', async () => {
    const stockBeforeRes = await query(
      `SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`,
      [productId]
    );
    const initialStock = stockBeforeRes.rows[0].qty;
    assert.equal(initialStock, 30);

    // 1. Place paid order for 4 crates (stock now 26 remaining across batches after complete_sale)
    const saleId = await placeAndPayOrder(4);
    const stockAfterOrder = await query(
      `SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`,
      [productId]
    );
    assert.equal(stockAfterOrder.rows[0].qty, 26);

    // Baseline timeline should contain 'Order received' without any internal_note field
    const myOrderInitial = await fetch(`${baseUrl}/api/online/orders/${saleId}`, {
      headers: { Authorization: `Bearer ${retailerTokenA}` },
    }).then((r) => r.json());
    assert.equal(myOrderInitial.success, true);
    assert.ok(Array.isArray(myOrderInitial.data.customer_updates));
    assert.ok(myOrderInitial.data.customer_updates.some((u) => (u.status_label || u.title) === 'Order received'));
    assert.equal('internal_note' in myOrderInitial.data.customer_updates[0], false);

    // 2. Ownership & schema guards on POST /orders/:id/requests
    const crossCust = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenB}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Cross customer unauthorized attempt',
        delivery_address: 'Hijacked street',
      }),
    });
    assert.equal(crossCust.status, 403);

    const tamperTotal = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Trying to tamper total',
        total: 1,
      }),
    });
    assert.equal(tamperTotal.status, 400);

    const badPhone = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Bad phone check',
        customer_phone: '1234567890',
      }),
    });
    assert.equal(badPhone.status, 400);

    // Submit valid first address correction request
    const req1Res = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Entered wrong street name during checkout',
        delivery_address: 'Wrong Attempt Rd 99',
      }),
    });
    assert.equal(req1Res.status, 201);

    // Duplicate pending address_correction request blocked (409)
    const dupRes = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Duplicate pending request should block',
        delivery_address: 'Another St',
      }),
    });
    assert.equal(dupRes.status, 409);

    // RBAC on GET /api/online/requests (staff & retailer blocked, admin & manager allowed)
    const staffList = await fetch(`${baseUrl}/api/online/requests`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.equal(staffList.status, 403);

    const adminList = await fetch(`${baseUrl}/api/online/requests?status=pending`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.equal(adminList.success, true);
    const req1 = adminList.data.items.find((r) => r.sale_id === saleId && r.status === 'pending');
    assert.ok(req1, 'Admin should see pending request');
    assert.equal(req1.customer_name, 'OR Customer A');
    assert.equal(req1.customer_phone, '0911223344');
    assert.equal(req1.current_snapshot.delivery_address, 'Original Old Street 12');
    assert.equal(req1.requested_changes.delivery_address, 'Wrong Attempt Rd 99');

    // 3. Reject req1 with mandatory explanation, customer_message, and private internal_note
    const rejectNoExpl = await fetch(`${baseUrl}/api/online/requests/${req1.request_id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ explanation: 'no' }),
    });
    assert.equal(rejectNoExpl.status, 400);

    const rejectOk = await fetch(`${baseUrl}/api/online/requests/${req1.request_id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        explanation: 'Street name could not be located on Adama route map',
        customer_message: 'Please resubmit with a clearer house number or landmark.',
        internal_note: 'SECRET_OPS_NOTE_DO_NOT_LEAK',
      }),
    }).then((r) => r.json());
    assert.equal(rejectOk.success, true);
    assert.equal(rejectOk.data.request.status, 'rejected');
    // Original address preserved on rejection
    assert.equal(rejectOk.data.order.delivery_address, 'Original Old Street 12');

    // Customer sees explanation & message, NEVER sees private internal_note
    const custAfterReject = await fetch(`${baseUrl}/api/online/orders/${saleId}`, {
      headers: { Authorization: `Bearer ${retailerTokenA}` },
    }).then((r) => r.json());
    const rawCustomerJson = JSON.stringify(custAfterReject);
    assert.ok(!rawCustomerJson.includes('SECRET_OPS_NOTE_DO_NOT_LEAK'), 'Customer payload must NEVER contain internal_note');
    assert.ok(rawCustomerJson.includes('Street name could not be located on Adama route map'));
    assert.ok(rawCustomerJson.includes('Please resubmit with a clearer house number or landmark.'));

    // 4. Customer submits updated valid address_correction after rejection & Admin approves it
    const req2Res = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Updated with clear landmark opposite Commercial Bank',
        customer_phone: '0944556677',
        delivery_address: 'Bole Adama Main Rd 45',
        delivery_landmark: 'Opposite Commercial Bank',
      }),
    }).then((r) => r.json());
    assert.equal(req2Res.success, true);
    const req2 = req2Res.data.customer_requests.find((r) => r.status === 'pending' && r.request_type === 'address_correction');
    assert.ok(req2);

    const appOk = await fetch(`${baseUrl}/api/online/requests/${req2.request_id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        explanation: 'Address verified with dispatch team and updated',
        customer_message: 'We updated your delivery address to Bole Adama Main Rd 45.',
        internal_note: 'PRIVATE_DISPATCH_FLAG_99',
      }),
    }).then((r) => r.json());
    assert.equal(appOk.success, true);
    assert.equal(appOk.data.order.delivery_address, 'Bole Adama Main Rd 45');
    assert.equal(appOk.data.order.delivery_landmark, 'Opposite Commercial Bank');
    assert.equal(appOk.data.order.customer_phone, '0944556677');

    // Driver cannot read private internal_note on order detail
    const driverOrderRes = await fetch(`${baseUrl}/api/online/deliveries/order/${saleId}`, {
      headers: { Authorization: `Bearer ${driverToken}` },
    }).then((r) => r.json());
    assert.ok(!JSON.stringify(driverOrderRes).includes('PRIVATE_DISPATCH_FLAG_99'));

    // Admin DOES see internal_note
    const adminOrderRes = await fetch(`${baseUrl}/api/online/deliveries/order/${saleId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    assert.ok(JSON.stringify(adminOrderRes).includes('PRIVATE_DISPATCH_FLAG_99'));

    // 5. Status transition with custom customer_message (staff forbidden from sending customer_message; admin allowed)
    const staffCustMsg = await fetch(`${baseUrl}/api/online/deliveries/${saleId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ status: 'confirmed', by_sale: true, customer_message: 'Should be blocked for staff' }),
    });
    assert.equal(staffCustMsg.status, 403);

    const adminPrep = await fetch(`${baseUrl}/api/online/deliveries/${saleId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        status: 'confirmed',
        by_sale: true,
        note: 'PRIVATE_GATE_CODE_1234',
        customer_message: 'Your beverages are packed and queued for loading!',
      }),
    }).then((r) => r.json());
    assert.equal(adminPrep.success, true);

    const custTimelineRes = await fetch(`${baseUrl}/api/online/orders/${saleId}`, {
      headers: { Authorization: `Bearer ${retailerTokenA}` },
    }).then((r) => r.json());
    const custTimelineStr = JSON.stringify(custTimelineRes);
    assert.ok(custTimelineStr.includes('Your beverages are packed and queued for loading!'));
    assert.ok(!custTimelineStr.includes('PRIVATE_GATE_CODE_1234'));
    assert.ok(!custTimelineStr.includes('PRIVATE_DISPATCH_FLAG_99'));

    // 6. Customer requests cancellation & Admin approves -> stock restored once, Chapa ref kept, refund_status='not_started'
    const cancelReqRes = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'cancellation',
        reason: 'Event postponed until next month',
      }),
    }).then((r) => r.json());
    assert.equal(cancelReqRes.success, true);
    const cancelReq = cancelReqRes.data.customer_requests.find(
      (r) => r.status === 'pending' && r.request_type === 'cancellation'
    );
    assert.ok(cancelReq);

    const appCancelRes = await fetch(`${baseUrl}/api/online/requests/${cancelReq.request_id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        explanation: 'Order cancelled as requested before truck departure',
        customer_message: 'Your refund request has been logged for finance review.',
        internal_note: 'REFUND_QUEUE_INTERNAL',
      }),
    }).then((r) => r.json());
    assert.equal(appCancelRes.success, true);
    assert.equal(appCancelRes.data.order.sale_status, 'voided');
    assert.equal(appCancelRes.data.order.status, 'cancelled');
    assert.equal(appCancelRes.data.order.refund_status, 'not_started');

    const stockAfterCancel = await query(
      `SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`,
      [productId]
    );
    assert.equal(stockAfterCancel.rows[0].qty, initialStock, 'Cancelled paid order must restore exact stock once');

    // Re-approving an already approved cancellation must fail (no double stock restore!)
    const reApprove = await fetch(`${baseUrl}/api/online/requests/${cancelReq.request_id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ explanation: 'Duplicate attempt' }),
    });
    assert.equal(reApprove.status, 409);

    const stockVerifyNoDouble = await query(
      `SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`,
      [productId]
    );
    assert.equal(stockVerifyNoDouble.rows[0].qty, initialStock);

    // Chapa reference preserved & listOrderRequests projects delivery_status = 'cancelled' for voided order
    assert.ok(appCancelRes.data.order.chapa_attempts.some((c) => c.chapa_reference === `CHAPA-OR-${saleId}`));
    const listVoidedReq = await fetch(`${baseUrl}/api/online/requests?status=approved&search=${saleId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    }).then((r) => r.json());
    const foundVoidedReq = listVoidedReq.data.items.find((r) => r.request_id === cancelReq.request_id);
    assert.ok(foundVoidedReq);
    assert.equal(foundVoidedReq.delivery_status, 'cancelled');

    // Chapa refund safety: manager blocked (403), missing evidence rejected (400), admin with evidence allowed (200)
    const mgrRefund = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ refund_status: 'refunded', refund_reference: 'REF-MGR', refund_note: 'Should fail' }),
    });
    assert.equal(mgrRefund.status, 403);

    const missingEvidence = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ refund_status: 'refunded' }),
    });
    assert.equal(missingEvidence.status, 400);

    const adminRefundOk = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        refund_status: 'refunded',
        refund_reference: `BANK-REF-${saleId}`,
        refund_note: 'Manual CBE refund verified by finance',
      }),
    }).then((r) => r.json());
    assert.equal(adminRefundOk.success, true);
    assert.equal(adminRefundOk.data.refund_status, 'refunded');

    // Double cancel guard via final-cancel after request cancellation
    const doubleFinalCancel = await fetch(`${baseUrl}/api/online/orders/${saleId}/final-cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Should fail already cancelled' }),
    });
    assert.equal(doubleFinalCancel.status, 409);

    // 7. Cancelled order cannot accept new correction or cancellation requests
    for (const rType of ['address_correction', 'order_correction', 'cancellation']) {
      const reqOnVoided = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
        body: JSON.stringify({
          request_type: rType,
          reason: 'Too late after cancellation',
          ...(rType !== 'cancellation' ? { delivery_address: 'New St', notes: 'Late note' } : {}),
        }),
      });
      assert.equal(reqOnVoided.status, 409);
    }
  });

  test('Delivered order blocks new requests AND blocks approving stale pending request', async () => {
    const saleId = await placeAndPayOrder(2);

    // Create a pending request BEFORE delivery to test stale approval guard later
    const preDelivReq = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'order_correction',
        reason: 'Please ring doorbell upon arrival',
        notes: 'Ring bell twice',
      }),
    }).then((r) => r.json());
    assert.equal(preDelivReq.success, true);
    const pendingReqId = preDelivReq.data.customer_requests[0].request_id;

    await query(
      `INSERT INTO deliveries (sale_id, status, delivered_at, updated_at)
       VALUES ($1, 'delivered', NOW(), NOW())
       ON CONFLICT (sale_id) DO UPDATE SET status = 'delivered', delivered_at = NOW(), updated_at = NOW()`,
      [saleId]
    );

    // Approving stale pending request on delivered order must fail (409)
    const staleApprove = await fetch(`${baseUrl}/api/online/requests/${pendingReqId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ explanation: 'Too late after delivery' }),
    });
    assert.equal(staleApprove.status, 409);

    for (const rType of ['address_correction', 'order_correction', 'cancellation']) {
      const res = await fetch(`${baseUrl}/api/online/orders/${saleId}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
        body: JSON.stringify({
          request_type: rType,
          reason: 'Trying to modify after delivery',
          ...(rType !== 'cancellation' ? { delivery_address: 'After Delivery Rd', notes: 'After delivery note' } : {}),
        }),
      });
      assert.equal(res.status, 409);
    }
  });

  test('Cancellation rejection preserves order/stock, order_correction works, driver hides private notes, and unpaid zone update formats numeric rate cleanly', async () => {
    // 1. Place unpaid order to test unpaid zone correction (numeric delivery_rate_applied) & RBAC
    const { rows: zones } = await query(
      `SELECT zone, fee_per_unit FROM delivery_rates WHERE is_active = true GROUP BY zone, fee_per_unit ORDER BY zone`
    );
    const zone1 = zones[0].zone;
    const zone2 = zones.length > 1 ? zones[1].zone : zones[0].zone;

    const unpaidRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        items: [{ product_id: productId, quantity: 3 }],
        customer_name: 'Unpaid Request Customer',
        customer_phone: '0911998877',
        delivery_type: 'owner_delivery',
        transport_option: 'company_vehicle',
        delivery_zone: zone1,
        delivery_address: 'Zone 1 St',
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(unpaidRes.success, true);
    const unpaidSaleId = unpaidRes.data.sale_id;
    cleanup.saleIds.push(unpaidSaleId);

    // Unauthorized role RBAC checks
    const adminAsCustomer = await fetch(`${baseUrl}/api/online/orders/${unpaidSaleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ request_type: 'cancellation', reason: 'Admin is not a retailer' }),
    });
    assert.equal(adminAsCustomer.status, 403);

    const retApprove = await fetch(`${baseUrl}/api/online/requests/999999/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({ explanation: 'Retailer cannot approve' }),
    });
    assert.equal(retApprove.status, 403);

    // Unpaid zone correction updates NUMERIC delivery_rate_applied without 22P02 error
    const zoneReqRes = await fetch(`${baseUrl}/api/online/orders/${unpaidSaleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'address_correction',
        reason: 'Need delivery moved to alternate Qebele',
        delivery_zone: zone2,
        delivery_address: 'Moved Zone Address 55',
      }),
    }).then((r) => r.json());
    assert.equal(zoneReqRes.success, true);
    const zoneReqId = zoneReqRes.data.customer_requests[0].request_id;

    const appZoneRes = await fetch(`${baseUrl}/api/online/requests/${zoneReqId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ explanation: 'Unpaid zone updated cleanly before payment' }),
    }).then((r) => r.json());
    assert.equal(appZoneRes.success, true);
    assert.equal(appZoneRes.data.order.delivery_address, 'Moved Zone Address 55');
    assert.equal(appZoneRes.data.order.delivery_zone, zone2);
    const { rows: [unpaidDbRow] } = await query(`SELECT delivery_fee, delivery_rate_applied, total FROM sales WHERE sale_id = $1`, [unpaidSaleId]);
    assert.equal(Number(unpaidDbRow.delivery_rate_applied), Number(zones[1].fee_per_unit));
    assert.equal(Number(unpaidDbRow.delivery_fee), 3 * Number(zones[1].fee_per_unit));

    // Paid order with fee-changing zone change must be rejected (409)
    const paidSaleId = await placeAndPayOrder(2);
    const paidDiffZone = zone2 === qebeleZone ? zones[2]?.zone : zone2;
    if (paidDiffZone && paidDiffZone !== qebeleZone) {
      const feeChangeBlocked = await fetch(`${baseUrl}/api/online/orders/${paidSaleId}/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
        body: JSON.stringify({
          request_type: 'address_correction',
          reason: 'Trying to switch to zone with different fee after payment',
          delivery_zone: paidDiffZone,
          delivery_address: 'Paid Fee Diff Rd',
        }),
      });
      assert.equal(feeChangeBlocked.status, 409);
    }

    // Duplicate pending cancellation request blocked (409), then REJECT cancellation before driver assignment
    const can1 = await fetch(`${baseUrl}/api/online/orders/${paidSaleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({ request_type: 'cancellation', reason: 'Thought venue closed but checking' }),
    }).then((r) => r.json());
    assert.equal(can1.success, true);
    const canReqId = can1.data.customer_requests.find((r) => r.status === 'pending').request_id;

    const canDup = await fetch(`${baseUrl}/api/online/orders/${paidSaleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({ request_type: 'cancellation', reason: 'Duplicate pending cancellation' }),
    });
    assert.equal(canDup.status, 409);

    const stockBeforeRej = await query(`SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`, [productId]);
    const rejCancel = await fetch(`${baseUrl}/api/online/requests/${canReqId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        explanation: 'Driver already loaded crates on truck per confirmation',
        customer_message: 'Your driver is en route; please contact support if still needed.',
        internal_note: 'TOP_SECRET_DRIVER_CHECK_NOTE',
      }),
    }).then((r) => r.json());
    assert.equal(rejCancel.success, true);
    assert.equal(rejCancel.data.request.status, 'rejected');
    assert.equal(rejCancel.data.order.payment_status, 'paid');
    const stockAfterRej = await query(`SELECT available::int AS qty FROM v_pos_catalog WHERE product_id = $1`, [productId]);
    assert.equal(stockAfterRej.rows[0].qty, stockBeforeRej.rows[0].qty, 'Rejected cancellation must not alter stock');

    // D4: Assign an official company driver BEFORE stock leaves warehouse (200)
    const { rows: officialDrv } = await query(
      `SELECT u.user_id, u.role
       FROM users u
       JOIN company_drivers cd ON cd.user_id = u.user_id
       WHERE cd.is_active = true AND u.is_active = true
       LIMIT 1`
    );
    let assignedDriverTok = driverToken;
    if (officialDrv.length > 0) {
      const assignRes = await fetch(`${baseUrl}/api/online/deliveries/${paidSaleId}/assign`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ driver_id: officialDrv[0].user_id, by_sale: true }),
      });
      assert.equal(assignRes.status, 200);
      assignedDriverTok = signToken(officialDrv[0]);
    } else {
      await query(
        `INSERT INTO deliveries (sale_id, driver_id, status)
         VALUES ($1, $2, 'assigned')
         ON CONFLICT (sale_id) DO UPDATE SET driver_id = EXCLUDED.driver_id, status = 'assigned'`,
        [paidSaleId, driverUser.user_id]
      );
    }

    // Submit & approve order_correction (notes/contact) on same active order
    const ordCorrRes = await fetch(`${baseUrl}/api/online/orders/${paidSaleId}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerTokenA}` },
      body: JSON.stringify({
        request_type: 'order_correction',
        reason: 'Need alternate receiver phone number noted',
        notes: 'Call guard at gate 2 on arrival',
      }),
    }).then((r) => r.json());
    assert.equal(ordCorrRes.success, true);
    const ordCorrId = ordCorrRes.data.customer_requests.find(
      (r) => r.status === 'pending' && r.request_type === 'order_correction'
    ).request_id;

    const appOrdCorr = await fetch(`${baseUrl}/api/online/requests/${ordCorrId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({
        explanation: 'Delivery note updated for driver',
        customer_message: 'Gate 2 instruction added.',
        internal_note: 'PRIVATE_GATE_NOTE_XYZ',
      }),
    }).then((r) => r.json());
    assert.equal(appOrdCorr.success, true);
    assert.equal(appOrdCorr.data.order.order_notes, 'Call guard at gate 2 on arrival');

    // Assigned driver CAN inspect the order (200) but NEVER sees private internal_note values
    const drvDetail = await fetch(`${baseUrl}/api/online/deliveries/order/${paidSaleId}`, {
      headers: { Authorization: `Bearer ${assignedDriverTok}` },
    }).then((r) => r.json());
    assert.equal(drvDetail.success, true);
    const drvRaw = JSON.stringify(drvDetail);
    assert.ok(!drvRaw.includes('TOP_SECRET_DRIVER_CHECK_NOTE'));
    assert.ok(!drvRaw.includes('PRIVATE_GATE_NOTE_XYZ'));

    // Customer NEVER sees private internal_note values
    const custDetail = await fetch(`${baseUrl}/api/online/orders/${paidSaleId}`, {
      headers: { Authorization: `Bearer ${retailerTokenA}` },
    }).then((r) => r.json());
    const custRaw = JSON.stringify(custDetail);
    assert.ok(custRaw.includes('Your driver is en route; please contact support if still needed.'));
    assert.ok(custRaw.includes('Gate 2 instruction added.'));
    assert.ok(!custRaw.includes('TOP_SECRET_DRIVER_CHECK_NOTE'));
    assert.ok(!custRaw.includes('PRIVATE_GATE_NOTE_XYZ'));

    // Cleanly void unpaid test sale and stock
    await fetch(`${baseUrl}/api/online/orders/${paidSaleId}/final-cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Automated test cleanup cancellation' }),
    });
  });
});
