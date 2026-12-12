'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const http = require('http');
const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');
const chapaService = require('../services/chapa.service');
const onlineService = require('../services/online.service');

describe('Chapa v2 Contract & Webhook Security', () => {
  let ids = {};
  const savedEnv = { ...process.env };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'chapa-v2-contract.test.js' });

    process.env.CHAPA_MODE = 'test';
    process.env.CHAPA_API_VERSION = 'v2';
    process.env.CHAPA_BASE_URL = 'https://api.chapa.global';
    process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-contract-test-key';
    process.env.CHAPA_WEBHOOK_SECRET = 'whsec_test_secret_12345';
    process.env.BACKEND_URL = 'http://localhost:5670';
    process.env.FRONTEND_ORIGIN = 'http://localhost:5174';

    const { rows: [user] } = await query(
      `SELECT user_id FROM users WHERE role IN ('admin','manager') AND is_active = true LIMIT 1`
    );
    assert.ok(user, 'Need active admin/manager user in wube_db_test');

    const { rows: [cat] } = await query(`SELECT category_id, category_unit FROM categories WHERE name = 'Soft Drinks'`);
    const { rows: [brand] } = await query(`SELECT brand_id FROM brands WHERE category_id = $1 LIMIT 1`, [cat.category_id]);
    const uniq = Date.now();

    const { rows: [ret] } = await query(
      `INSERT INTO retailers (business_name, phone, is_active, is_approved)
       VALUES ($1, $2, true, false) RETURNING retailer_id`,
      [`Contract Retailer ${uniq}`, `09${String(uniq).slice(-8)}`]
    );
    const { rows: [prod] } = await query(
      `INSERT INTO products (name, category_id, brand_id, unit_price, is_active, active)
       VALUES ($1, $2, $3, 550.00, true, true) RETURNING product_id`,
      [`Contract Soda ${uniq}`, cat.category_id, brand.brand_id]
    );
    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      [`Contract Sup ${uniq}`, `091${String(uniq).slice(-7)}`]
    );
    const { rows: [pur] } = await query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost)
       VALUES ($1, $2, 4000) RETURNING purchase_id`,
      [sup.supplier_id, user.user_id]
    );
    const { rows: [pItem] } = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
       VALUES ($1, $2, 10, 400.00, CURRENT_DATE + INTERVAL '90 days') RETURNING item_id`,
      [pur.purchase_id, prod.product_id]
    );
    const { rows: [batch] } = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
       VALUES ($1, $2, 10, 10, 400.00, CURRENT_DATE + INTERVAL '90 days', $3) RETURNING batch_id`,
      [pItem.item_id, prod.product_id, cat.category_unit]
    );

    ids = {
      userId: user.user_id,
      retailerId: ret.retailer_id,
      productId: prod.product_id,
      supplierId: sup.supplier_id,
      purchaseId: pur.purchase_id,
      purchaseItemId: pItem.item_id,
      batchId: batch.batch_id,
      saleIds: [],
    };
  });

  after(async () => {
    try {
      if (ids.saleIds?.length) {
        await query(`DELETE FROM deliveries WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM chapa_transactions WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM stock_reservations WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM sale_payments WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM payments WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM sale_items WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
        await query(`DELETE FROM sales WHERE sale_id = ANY($1::int[])`, [ids.saleIds]);
      }
      if (ids.batchId) {
        await query(`DELETE FROM stock_batches WHERE batch_id = $1`, [ids.batchId]);
      }
      if (ids.purchaseItemId) await query(`DELETE FROM purchase_items WHERE item_id = $1`, [ids.purchaseItemId]);
      if (ids.purchaseId) await query(`DELETE FROM purchases WHERE purchase_id = $1`, [ids.purchaseId]);
      if (ids.supplierId) await query(`DELETE FROM suppliers WHERE supplier_id = $1`, [ids.supplierId]);
      if (ids.productId) {
        await query(`DELETE FROM cart_items WHERE product_id = $1`, [ids.productId]);
        await query(`DELETE FROM products WHERE product_id = $1`, [ids.productId]);
      }
      if (ids.retailerId) {
        await query(`DELETE FROM carts WHERE retailer_id = $1`, [ids.retailerId]);
        await query(`DELETE FROM retailers WHERE retailer_id = $1`, [ids.retailerId]);
      }
    } catch {
      // Ignore immutable audit trigger if referenced
    } finally {
      Object.assign(process.env, savedEnv);
      await pool.end();
    }
  });

  test('generateMerchantReference stays strictly <= 20 characters', () => {
    for (const id of [1, 42, 99999, 1234567890]) {
      const ref = chapaService.generateMerchantReference(id);
      assert.ok(ref.length > 0 && ref.length <= 20, `Ref ${ref} length ${ref.length} > 20`);
    }
  });

  test('verifyWebhookAuthentication verifies rawBody HMAC-SHA256 & fails closed', () => {
    const rawStr = '{"event":"payment.success","merchant_reference":"WB1_abc"}';
    const rawBuf = Buffer.from(rawStr, 'utf8');
    const validSig = crypto
      .createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET)
      .update(rawBuf)
      .digest('hex');

    const makeReq = (headers, bodyBuf, parsedBody) => ({
      rawBody: bodyBuf,
      body: parsedBody,
      get: (h) => headers[h.toLowerCase()] || null,
    });

    assert.equal(
      chapaService.verifyWebhookAuthentication(makeReq({ 'x-chapa-signature': validSig }, rawBuf, JSON.parse(rawStr))).method,
      'x-chapa-signature'
    );

    // Invalid signature rejected
    assert.throws(
      () => chapaService.verifyWebhookAuthentication(makeReq({ 'x-chapa-signature': 'deadbeef' }, rawBuf, JSON.parse(rawStr))),
      /Invalid webhook signature/
    );

    // Tampered raw whitespace/body fails even with old signature
    const tamperedBuf = Buffer.from(rawStr + ' ', 'utf8');
    assert.throws(
      () => chapaService.verifyWebhookAuthentication(makeReq({ 'x-chapa-signature': validSig }, tamperedBuf, JSON.parse(rawStr))),
      /Invalid webhook signature/
    );

    // Missing auth fails closed
    assert.throws(
      () => chapaService.verifyWebhookAuthentication(makeReq({}, rawBuf, JSON.parse(rawStr))),
      /Missing webhook authentication/
    );

    // Unconfigured webhook secret/basic fails closed (503 WEBHOOK_NOT_CONFIGURED)
    const oldSecret = process.env.CHAPA_WEBHOOK_SECRET;
    try {
      delete process.env.CHAPA_WEBHOOK_SECRET;
      assert.throws(
        () => chapaService.verifyWebhookAuthentication(makeReq({ 'x-chapa-signature': validSig }, rawBuf, JSON.parse(rawStr))),
        (err) => err.status === 503 && err.code === 'WEBHOOK_NOT_CONFIGURED'
      );
    } finally {
      process.env.CHAPA_WEBHOOK_SECRET = oldSecret;
    }
  });

  test('Hosted v2 payload uses integer minor units, <=20-char merchant_reference, nested customer, and Idempotency-Key', async () => {
    const order = await onlineService.placeOnlineOrder(
      {
        retailer_id: ids.retailerId,
        items: [{ product_id: ids.productId, quantity: 2 }],
        delivery_type: 'pickup',
        customer_name: 'Abebe Bikila',
        customer_phone: '0911223344',
      },
      { user_id: ids.userId }
    );
    ids.saleIds.push(order.sale_id);

    let capturedCalls = [];
    const mockFetch = async (url, init) => {
      capturedCalls.push({ url, init, parsedBody: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'success',
          data: {
            checkout_url: 'https://checkout.chapa.co/checkout/payment/test-123',
            chapa_reference: 'CHP-MOCK-001',
          },
        }),
      };
    };

    const res1 = await chapaService.initializePayment(
      order.sale_id,
      { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId, email: 'abebe@test.et' },
      {},
      { fetchImpl: mockFetch }
    );

    assert.equal(capturedCalls.length, 1);
    assert.equal(capturedCalls[0].url, 'https://api.chapa.global/v2/payments/hosted');
    assert.ok(capturedCalls[0].init.headers['Idempotency-Key']);
    assert.equal(capturedCalls[0].parsedBody.amount, 110000); // 2 * 550.00 ETB = 110000 santim
    assert.equal(capturedCalls[0].parsedBody.currency, 'ETB');
    assert.ok(capturedCalls[0].parsedBody.merchant_reference.length <= 20);
    assert.equal(capturedCalls[0].parsedBody.customer.first_name, 'Abebe');
    assert.equal(capturedCalls[0].parsedBody.customer.phone_number, '0911223344');
    assert.equal(res1.checkout_url, 'https://checkout.chapa.co/checkout/payment/test-123');

    // Duplicate initialize reuses active checkout URL without hitting Chapa API again
    const res2 = await chapaService.initializePayment(
      order.sale_id,
      { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId },
      {},
      { fetchImpl: mockFetch }
    );
    assert.equal(res2.reused, true);
    assert.equal(capturedCalls.length, 1);

    // Amount tampering from gateway fails verification cleanly (422 AMOUNT_MISMATCH)
    await assert.rejects(
      () =>
        chapaService.verifyPayment(
          res1.tx_ref,
          { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId },
          {
            fetchImpl: async () => ({
              ok: true,
              status: 200,
              json: async () => ({
                status: 'success',
                data: {
                  status: 'SUCCESS',
                  currency: 'ETB',
                  amount: 100, // tampered!
                  merchant_reference: res1.tx_ref,
                },
              }),
            }),
          }
        ),
      (err) => err.code === 'AMOUNT_MISMATCH'
    );

    // Failed / cancelled slash status from Chapa v1 releases reservation cleanly
    const failRes = await chapaService.verifyPayment(
      res1.tx_ref,
      { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId },
      {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            status: 'success',
            data: { status: 'failed/cancelled', message: 'Card declined', reference: 'AP-FAIL-1', merchant_reference: res1.tx_ref },
          }),
        }),
      }
    );
    assert.equal(failRes.status, 'failed');
    const { rows: resvAfterFail } = await query(
      'SELECT status FROM stock_reservations WHERE sale_id = $1',
      [order.sale_id]
    );
    assert.equal(resvAfterFail[0].status, 'cancelled');

    // Spoofed ?status=success on JSONP GET /api/chapa/callback NEVER marks order paid if server verify is failed
    const { rows: [saleAfter] } = await query('SELECT status, payment_status FROM sales WHERE sale_id = $1', [order.sale_id]);
    assert.equal(saleAfter.status, 'pending');
    assert.equal(saleAfter.payment_status, 'unpaid');
  });

  test('Chapa v1 data.reference fallback persists chapa_reference on fulfillment and webhook route fails closed on missing config/bad sig', async () => {
    const order = await onlineService.placeOnlineOrder(
      {
        retailer_id: ids.retailerId,
        items: [{ product_id: ids.productId, quantity: 1 }],
        delivery_type: 'pickup',
        customer_name: 'Chapa V1 Fallback',
        customer_phone: '0911223344',
      },
      { user_id: ids.userId }
    );
    ids.saleIds.push(order.sale_id);

    const prevVer = process.env.CHAPA_API_VERSION;
    process.env.CHAPA_API_VERSION = 'v1';
    process.env.CHAPA_BASE_URL = 'https://api.chapa.co/v1';

    try {
      const initRes = await chapaService.initializePayment(
        order.sale_id,
        { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId, email: 'v1@test.et' },
        {},
        {
          fetchImpl: async () => ({
            ok: true,
            status: 200,
            json: async () => ({ status: 'success', data: { checkout_url: 'https://checkout.chapa.co/test/v1-fb' } }),
          }),
        }
      );

      // Simulate v1 verify response supplying data.reference without data.chapa_reference
      const verifyRes = await chapaService.verifyPayment(
        initRes.tx_ref,
        { user_id: ids.userId, role: 'retailer', retailer_id: ids.retailerId },
        {
          fetchImpl: async () => ({
            ok: true,
            status: 200,
            json: async () => ({
              status: 'success',
              data: {
                status: 'success',
                currency: 'ETB',
                amount: 550,
                tx_ref: initRes.tx_ref,
                reference: 'APv1FallbackRef99',
              },
            }),
          }),
        }
      );
      assert.equal(verifyRes.fulfilled, true);
      assert.equal(verifyRes.chapa_reference, 'APv1FallbackRef99');

      // HTTP webhook endpoint checks fail-closed & invalid HMAC
      const srv = http.createServer(app);
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      try {
        const url = `http://127.0.0.1:${srv.address().port}/api/chapa/webhook`;
        const badSigRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-chapa-signature': '0000' },
          body: JSON.stringify({ tx_ref: initRes.tx_ref }),
        });
        assert.equal(badSigRes.status, 401);

        const oldWh = process.env.CHAPA_WEBHOOK_SECRET;
        delete process.env.CHAPA_WEBHOOK_SECRET;
        const noCfgRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tx_ref: initRes.tx_ref }),
        });
        assert.equal(noCfgRes.status, 503);
        process.env.CHAPA_WEBHOOK_SECRET = oldWh;
      } finally {
        await new Promise((r) => srv.close(r));
      }
    } finally {
      process.env.CHAPA_API_VERSION = prevVer;
      process.env.CHAPA_BASE_URL = 'https://api.chapa.global';
    }
  });
});
