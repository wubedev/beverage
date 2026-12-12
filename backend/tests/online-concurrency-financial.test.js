'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');
const onlineService = require('../services/online.service');
const saleService = require('../services/sale.service');
const chapaService = require('../services/chapa.service');
const reportService = require('../services/report.service');
const { runCleanupOnce } = require('../jobs/reservationCleanup');

describe('Online Ordering Concurrency, FEFO Unit Integrity & Financial Reconciliation', () => {
  let ctx = {};
  const savedEnv = { ...process.env };

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'online-concurrency-financial.test.js' });

    process.env.CHAPA_MODE = 'test';
    process.env.CHAPA_API_VERSION = 'v2';
    process.env.CHAPA_BASE_URL = 'https://api.chapa.global';
    process.env.CHAPA_SECRET_KEY = 'CHASECK_TEST-conc-key';
    process.env.CHAPA_WEBHOOK_SECRET = 'whsec_conc_secret';

    const uniq = Date.now();
    const zone = `TestZone_${uniq}`;

    const { rows: [admin] } = await query(`SELECT user_id FROM users WHERE role = 'admin' AND is_active = true LIMIT 1`);
    const { rows: [waterCat] } = await query(`SELECT category_id, category_unit FROM categories WHERE name = 'Water'`);
    const { rows: [waterBrand] } = await query(`SELECT brand_id FROM brands WHERE category_id = $1 LIMIT 1`, [waterCat.category_id]);
    const { rows: [ret] } = await query(
      `INSERT INTO retailers (business_name, phone, is_active, is_approved)
       VALUES ($1, $2, true, false) RETURNING retailer_id`,
      [`Conc Retailer ${uniq}`, `07${String(uniq).slice(-8)}`]
    );
    const { rows: [waterProd] } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, is_active, active)
       VALUES ($1, $2, $3, '0.5L', 250.00, true, true) RETURNING product_id`,
      [`Conc Water ${uniq}`, waterCat.category_id, waterBrand.brand_id]
    );
    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      [`Conc Sup ${uniq}`, `092${String(uniq).slice(-7)}`]
    );
    const { rows: [pur] } = await query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost)
       VALUES ($1, $2, 1800) RETURNING purchase_id`,
      [sup.supplier_id, admin.user_id]
    );

    const { rows: [pi1] } = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit)
       VALUES ($1, $2, 3, 180.00, CURRENT_DATE + INTERVAL '30 days', $3) RETURNING item_id`,
      [pur.purchase_id, waterProd.product_id, waterCat.category_unit]
    );
    const { rows: [pi2] } = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date, purchase_unit)
       VALUES ($1, $2, 3, 200.00, CURRENT_DATE + INTERVAL '90 days', $3) RETURNING item_id`,
      [pur.purchase_id, waterProd.product_id, waterCat.category_unit]
    );

    // Two batches with different expiry & cost for FEFO COGS verification
    const { rows: [b1] } = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
       VALUES ($1, $2, 3, 3, 180.00, CURRENT_DATE + INTERVAL '30 days', $3) RETURNING batch_id`,
      [pi1.item_id, waterProd.product_id, waterCat.category_unit]
    );
    const { rows: [b2] } = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date, stock_unit)
       VALUES ($1, $2, 3, 3, 200.00, CURRENT_DATE + INTERVAL '90 days', $3) RETURNING batch_id`,
      [pi2.item_id, waterProd.product_id, waterCat.category_unit]
    );

    const { rows: [rate] } = await query(
      `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate, fee_per_unit)
       VALUES ($1, $2, 100.00, 20.00, 20.00) RETURNING rate_id`,
      [waterCat.category_id, zone]
    );

    ctx = {
      userId: admin.user_id,
      retailerId: ret.retailer_id,
      waterProdId: waterProd.product_id,
      waterCatId: waterCat.category_id,
      supplierId: sup.supplier_id,
      purchaseId: pur.purchase_id,
      batch1Id: b1.batch_id,
      batch2Id: b2.batch_id,
      rateId: rate.rate_id,
      zone,
      saleIds: [],
    };
  });

  after(async () => {
    try {
      if (ctx.rateId) await query(`DELETE FROM delivery_rates WHERE rate_id = $1`, [ctx.rateId]);
      // Clean non-completed synthetic sales cleanly; preserve audit_log / immutable allocations
      for (const sid of ctx.saleIds || []) {
        const { rows: [st] } = await query('SELECT status FROM sales WHERE sale_id = $1', [sid]);
        if (st && st.status !== 'completed') {
          await query(`DELETE FROM chapa_transactions WHERE sale_id = $1`, [sid]);
          await query(`DELETE FROM stock_reservations WHERE sale_id = $1`, [sid]);
          await query(`DELETE FROM sale_items WHERE sale_id = $1`, [sid]);
          await query(`DELETE FROM sales WHERE sale_id = $1`, [sid]);
        }
      }
    } catch {
      // Preserve test completion even if FK blocks partial cleanup
    } finally {
      Object.assign(process.env, savedEnv);
      await pool.end();
    }
  });

  test('Missing delivery rate rejects cleanly, unpaid pending order creates 0 stock deduction & 0 revenue/debt', async () => {
    const beforeOverview = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const { rows: [beforeDebt] } = await query(
      `SELECT COALESCE(total_debt, 0)::numeric AS d FROM v_retailer_debt WHERE retailer_id = $1`,
      [ctx.retailerId]
    );

    // 1. Unconfigured zone MUST reject with 422 DELIVERY_RATE_NOT_CONFIGURED
    await assert.rejects(
      () =>
        onlineService.placeOnlineOrder(
          {
            retailer_id: ctx.retailerId,
            items: [{ product_id: ctx.waterProdId, quantity: 1 }],
            delivery_type: 'owner_delivery',
            delivery_zone: 'UnconfiguredZoneXYZ',
            delivery_address: 'Near Bole Medhanialem',
            customer_name: 'Unapproved Active Buyer',
            customer_phone: '+251911001122',
          },
          { user_id: ctx.userId }
        ),
      (err) => err.code === 'DELIVERY_RATE_NOT_CONFIGURED'
    );

    // 2. Valid zone on active unapproved retailer -> places pending unpaid order without complete_sale()
    const order = await onlineService.placeOnlineOrder(
      {
        retailer_id: ctx.retailerId,
        items: [{ product_id: ctx.waterProdId, quantity: 2 }], // 2 * 250 = 500 + (100 + 2*20) = 640 ETB
        delivery_type: 'owner_delivery',
        delivery_zone: ctx.zone,
        delivery_address: 'Bole Brass Rd',
        customer_name: 'Unapproved Active Buyer',
        customer_phone: '0911001122',
        shown_total: 640,
        client_order_key: `key-unpaid-${Date.now()}`,
      },
      { user_id: ctx.userId }
    );
    ctx.saleIds.push(order.sale_id);

    assert.equal(order.status, 'pending');
    assert.equal(order.payment_status, 'unpaid');
    assert.equal(Number(order.total), 640);

    // Stock batch quantity_on_hand is UNCHANGED (3 + 3 = 6), while catalog available dropped by 2 -> 4
    const { rows: batches } = await query(
      `SELECT SUM(quantity_on_hand)::int AS phys FROM stock_batches WHERE batch_id IN ($1, $2)`,
      [ctx.batch1Id, ctx.batch2Id]
    );
    assert.equal(batches[0].phys, 6);

    const cat = await onlineService.getOnlineCatalog();
    const catItem = cat.find((p) => p.product_id === ctx.waterProdId);
    assert.equal(catItem.available, 4);

    // Revenue, debt, and collections unchanged!
    const afterOverview = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const { rows: [afterDebt] } = await query(
      `SELECT COALESCE(total_debt, 0)::numeric AS d FROM v_retailer_debt WHERE retailer_id = $1`,
      [ctx.retailerId]
    );
    assert.equal(afterOverview.kpis.gross_sales, beforeOverview.kpis.gross_sales);
    assert.equal(Number(afterDebt?.d || 0), Number(beforeDebt?.d || 0));

    // Cleanly cancel unpaid order -> releases reservation back to 6 available
    const cancelled = await onlineService.cancelUnpaidOrder(ctx.retailerId, order.sale_id, ctx.userId);
    assert.equal(cancelled.status, 'voided');

    const catAfterCancel = await onlineService.getOnlineCatalog();
    assert.equal(catAfterCancel.find((p) => p.product_id === ctx.waterProdId).available, 6);
  });

  test('Concurrent online checkouts & POS checkout cannot oversell reserved stock', async () => {
    // Remaining physical = 6 Dozen. Race 2 online checkouts each wanting 4 Dozen.
    const results = await Promise.allSettled([
      onlineService.placeOnlineOrder(
        {
          retailer_id: ctx.retailerId,
          items: [{ product_id: ctx.waterProdId, quantity: 4 }],
          delivery_type: 'pickup',
          customer_name: 'Racer 1',
          customer_phone: '0911111111',
        },
        { user_id: ctx.userId }
      ),
      onlineService.placeOnlineOrder(
        {
          retailer_id: ctx.retailerId,
          items: [{ product_id: ctx.waterProdId, quantity: 4 }],
          delivery_type: 'pickup',
          customer_name: 'Racer 2',
          customer_phone: '0922222222',
        },
        { user_id: ctx.userId }
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    const rejected = results.filter((r) => r.status === 'rejected').map((r) => r.reason);
    fulfilled.forEach((o) => ctx.saleIds.push(o.sale_id));

    assert.equal(fulfilled.length, 1, 'Exactly 1 concurrent buyer wins');
    assert.equal(rejected.length, 1, 'Second concurrent buyer rejects cleanly');
    assert.equal(rejected[0].code, 'INSUFFICIENT_STOCK');

    // Now 4 Dozen are reserved, leaving 2 Dozen unreserved.
    // POS checkout attempting 3 Dozen MUST fail cleanly!
    await assert.rejects(
      () =>
        saleService.checkout(
          {
            retailer_id: ctx.retailerId,
            items: [{ product_id: ctx.waterProdId, quantity: 3 }],
            delivery_type: 'pickup',
            payment_amount: 750,
            payment_method: 'cash',
          },
          { user_id: ctx.userId, role: 'admin', full_name: 'Admin' }
        ),
      (err) => err.code === 'INSUFFICIENT_STOCK'
    );

    // Expire the racer reservation & test cleanup reaper restores stock back to 6 Dozen
    await query(
      `UPDATE stock_reservations SET expires_at = NOW() - INTERVAL '1 minute' WHERE sale_id = $1`,
      [fulfilled[0].sale_id]
    );
    const cleanup = await runCleanupOnce();
    assert.ok(cleanup.expiredReservationsCount >= 1);

    const catAfterExpire = await onlineService.getOnlineCatalog();
    assert.equal(catAfterExpire.find((p) => p.product_id === ctx.waterProdId).available, 6);
  });

  test('Duplicate Chapa webhook + verify race fulfills ONCE with Dozen FEFO COGS & reconciles report split', async () => {
    const beforeOverview = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const beforeFin = await reportService.getFinancialStatement({ period: 'this_month' });

    // Order 4 Dozen Water across Batch 1 (3 @ 180) + Batch 2 (1 @ 200) -> expected COGS = 3*180 + 1*200 = 740
    // Revenue: subtotal = 4 * 250 = 1000, delivery = 100 + 4*20 = 180 -> total = 1180.00 ETB
    const order = await onlineService.placeOnlineOrder(
      {
        retailer_id: ctx.retailerId,
        items: [{ product_id: ctx.waterProdId, quantity: 4 }],
        delivery_type: 'owner_delivery',
        delivery_zone: ctx.zone,
        delivery_address: 'Kazanchis Hotel St',
        customer_name: 'Winner Customer',
        customer_phone: '0933445566',
        shown_total: 1180,
      },
      { user_id: ctx.userId }
    );
    ctx.saleIds.push(order.sale_id);

    const init = await chapaService.initializePayment(
      order.sale_id,
      { user_id: ctx.userId, role: 'retailer', retailer_id: ctx.retailerId, email: 'win@test.et' },
      {},
      {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            status: 'success',
            data: { checkout_url: 'https://checkout.chapa.co/test/win' },
          }),
        }),
      }
    );

    const verifyFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'success',
        data: {
          status: 'SUCCESS',
          currency: 'ETB',
          amount: 118000,
          merchant_reference: init.tx_ref,
          chapa_reference: `CHP-WIN-${order.sale_id}`,
        },
      }),
    });

    const rawStr = JSON.stringify({ event: 'payment.success', status: 'success', merchant_reference: init.tx_ref });
    const rawBuf = Buffer.from(rawStr, 'utf8');
    const sig = crypto.createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET).update(rawBuf).digest('hex');
    const webhookReq = {
      rawBody: rawBuf,
      body: JSON.parse(rawStr),
      get: (h) => (h.toLowerCase() === 'x-chapa-signature' ? sig : null),
    };

    // Race verifyPayment + handleWebhook concurrently!
    const [rVerify, rHook] = await Promise.all([
      chapaService.verifyPayment(
        init.tx_ref,
        { user_id: ctx.userId, role: 'retailer', retailer_id: ctx.retailerId },
        { fetchImpl: verifyFetch }
      ),
      chapaService.handleWebhook(webhookReq, { fetchImpl: verifyFetch }),
    ]);

    assert.equal(rVerify.status, 'success');
    assert.equal(rHook.status, 'success');
    assert.ok(rVerify.fulfilled || rHook.fulfilled);

    // D1: Concurrent payment holds active reservation (0 stock_movements yet; FEFO physical deduction happens at dispatch)
    const { rows: [payCount] } = await query(`SELECT COUNT(*)::int AS c FROM payments WHERE sale_id = $1 AND method = 'chapa'`, [order.sale_id]);
    const { rows: [spCount] } = await query(`SELECT COUNT(*)::int AS c FROM sale_payments WHERE sale_id = $1 AND method = 'chapa'`, [order.sale_id]);
    const { rows: [delCount] } = await query(`SELECT COUNT(*)::int AS c FROM deliveries WHERE sale_id = $1`, [order.sale_id]);
    const { rows: [resSum] } = await query(
      `SELECT COUNT(*)::int AS cnt, COALESCE(SUM(quantity), 0)::int AS qty FROM stock_reservations WHERE sale_id = $1 AND status = 'active'`,
      [order.sale_id]
    );
    const { rows: movBeforeDispatch } = await query(
      `SELECT batch_id, quantity, unit FROM stock_movements WHERE reference_id IN (SELECT item_id FROM sale_items WHERE sale_id = $1) AND movement_type = 'sale' ORDER BY batch_id`,
      [order.sale_id]
    );
    assert.equal(payCount.c, 1);
    assert.equal(spCount.c, 1);
    assert.equal(delCount.c, 1);
    assert.ok(resSum.cnt >= 1);
    assert.equal(resSum.qty, 4);
    assert.equal(movBeforeDispatch.length, 0);

    // Physical dispatch consumes reservation and executes FEFO Dozen movements once
    const actorAdmin = { user_id: ctx.userId, role: 'admin' };
    for (const nextStatus of ['confirmed', 'processing', 'ready_for_dispatch', 'dispatched']) {
      await onlineService.transitionDeliveryStatus(order.sale_id, nextStatus, actorAdmin, null, { bySale: true });
    }

    const { rows: movRows } = await query(
      `SELECT batch_id, quantity, unit FROM stock_movements WHERE reference_id IN (SELECT item_id FROM sale_items WHERE sale_id = $1) AND movement_type = 'sale' ORDER BY batch_id`,
      [order.sale_id]
    );
    assert.equal(movRows.length, 2);
    assert.equal(movRows[0].batch_id, ctx.batch1Id);
    assert.equal(movRows[0].quantity, -3);
    assert.equal(movRows[0].unit, 'Dozen');
    assert.equal(movRows[1].batch_id, ctx.batch2Id);
    assert.equal(movRows[1].quantity, -1);
    assert.equal(movRows[1].unit, 'Dozen');

    // Financial reconciliation check
    const afterOverview = await reportService.getOverviewAnalytics({ period: 'this_month' });
    const afterFin = await reportService.getFinancialStatement({ period: 'this_month' });
    assert.equal(Number((afterOverview.kpis.gross_sales - beforeOverview.kpis.gross_sales).toFixed(2)), 1180);
    assert.equal(Number((afterOverview.kpis.delivery_revenue - beforeOverview.kpis.delivery_revenue).toFixed(2)), 180);
    assert.equal(Number((afterOverview.kpis.cost_of_goods_sold - beforeOverview.kpis.cost_of_goods_sold).toFixed(2)), 740);
    assert.equal(Number((afterOverview.collection_split.chapa - beforeOverview.collection_split.chapa).toFixed(2)), 1180);
    assert.equal(
      Number((afterFin.cash_flow_statement.cash_inflows.chapa_online - beforeFin.cash_flow_statement.cash_inflows.chapa_online).toFixed(2)),
      1180
    );
  });
});
