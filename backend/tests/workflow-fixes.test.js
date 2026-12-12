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
const assistantService = require('../services/assistant.service');

describe('Wube Beverage — Financial Flow, Delivery Sync & Two-Stage Order Workflow Fixes', () => {
  let server;
  let baseUrl;
  let adminUser;
  let managerUser;
  let retailerUser;
  let adminToken;
  let managerToken;
  let retailerToken;
  let testRetailerId;
  let testSupplierId;
  let testProductId;
  let testCategoryId;
  let testBrandId;
  let originalRateQ04;

  const cleanup = {
    expenseIds: [],
    withdrawalIds: [],
    purchaseIds: [],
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
    await assertDisposableDatabase({ query }, { context: 'workflow-fixes.test.js' });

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

    adminUser = await insUser('WF Admin', `wf_admin_${ts}@wube.test`, 'admin');
    managerUser = await insUser('WF Manager', `wf_mgr_${ts}@wube.test`, 'manager');
    retailerUser = await insUser('WF Retailer', `wf_ret_${ts}@wube.test`, 'retailer');

    const { rows: retRows } = await query(
      `INSERT INTO retailers (user_id, business_name, phone, address, zone, credit_limit, is_active)
       VALUES ($1, $2, $3, 'Adama Test St', 'Qebele 04', 50000, true)
       RETURNING retailer_id`,
      [retailerUser.user_id, `WF Shop ${ts}`, `09${String(ts).slice(-8)}`]
    );
    testRetailerId = retRows[0].retailer_id;
    cleanup.retailerIds.push(testRetailerId);

    adminToken = signToken(adminUser);
    managerToken = signToken(managerUser);
    retailerToken = signToken(retailerUser);

    const { rows: supRows } = await query(
      `INSERT INTO suppliers (name, phone, address, is_active)
       VALUES ($1, $2, 'Test Supplier St', true)
       RETURNING supplier_id`,
      [`WF Supplier ${ts}`, `0911${String(ts).slice(-6)}`]
    );
    testSupplierId = supRows[0].supplier_id;
    cleanup.supplierIds.push(testSupplierId);

    const { rows: catRows } = await query(
      `SELECT category_id, category_unit FROM categories WHERE LOWER(name) = 'water' LIMIT 1`
    );
    testCategoryId = catRows[0].category_id;

    const { rows: brandRows } = await query(
      `INSERT INTO brands (name, category_id, is_active) VALUES ($1, $2, true) RETURNING brand_id`,
      [`WFBrand_${ts}`, testCategoryId]
    );
    testBrandId = brandRows[0].brand_id;
    cleanup.brandIds.push(testBrandId);

    const { rows: prodRows } = await query(
      `INSERT INTO products (name, category_id, brand_id, size, unit_price, reorder_level, is_active, active)
       VALUES ($1, $2, $3, '1L', 200.00, 5, true, true)
       RETURNING product_id`,
      [`WF Water 1L ${ts}`, testCategoryId, testBrandId]
    );
    testProductId = prodRows[0].product_id;
    cleanup.productIds.push(testProductId);

    // Seed stock via purchase (100 Dozen @ 120 ETB, credit)
    const purRes = await fetch(`${baseUrl}/api/purchases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        supplier_id: testSupplierId,
        items: [{ product_id: testProductId, quantity: 100, unit_cost: 120, purchase_unit: 'Dozen', expiry_date: '2028-12-31' }],
        amount_paid: 0,
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(purRes.success, true, JSON.stringify(purRes));
    cleanup.purchaseIds.push(purRes.data.purchase_id);

    // Snapshot ALL Qebele 04 rows to restore in after()
    const rateRes = await query(
      `SELECT rate_id, fee_per_unit, fee_per_crate, is_active FROM delivery_rates WHERE zone = 'Qebele 04'`
    );
    originalRateQ04 = rateRes.rows;
  });

  after(async () => {
    try {
      if (Array.isArray(originalRateQ04)) {
        for (const r of originalRateQ04) {
          await query(
            `UPDATE delivery_rates SET fee_per_unit = $1, fee_per_crate = $2, is_active = $3 WHERE rate_id = $4`,
            [r.fee_per_unit, r.fee_per_crate, r.is_active, r.rate_id]
          );
        }
      }
      if (cleanup.saleIds.length > 0) {
        await query(`UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = ANY($1::int[]) AND status = 'active'`, [cleanup.saleIds]).catch(() => {});
        await query(`UPDATE sales SET status = 'voided' WHERE sale_id = ANY($1::int[]) AND status = 'pending'`, [cleanup.saleIds]).catch(() => {});
      }
      if (cleanup.expenseIds.length > 0) {
        await query(`DELETE FROM expense_payments WHERE expense_id = ANY($1::int[])`, [cleanup.expenseIds]).catch(() => {});
        await query(`DELETE FROM expenses WHERE expense_id = ANY($1::int[])`, [cleanup.expenseIds]).catch(() => {});
      }
      if (cleanup.withdrawalIds.length > 0) {
        await query(`DELETE FROM owner_withdrawals WHERE withdrawal_id = ANY($1::int[])`, [cleanup.withdrawalIds]).catch(() => {});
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

  test('Task 1: Cash vs Credit expenses, partial/full settlement, supplier payment, withdrawal, voiding & cross-module consistency', async () => {
    const getSnapshot = async () => {
      const [balRes, ovRes, finRes, dashRes] = await Promise.all([
        fetch(`${baseUrl}/api/reports/balance`, { headers: { Authorization: `Bearer ${adminToken}` } }).then((r) => r.json()),
        fetch(`${baseUrl}/api/reports/overview?period=this_month`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }).then((r) => r.json()),
        fetch(`${baseUrl}/api/reports/financial-statement?period=this_month`, {
          headers: { Authorization: `Bearer ${adminToken}` },
        }).then((r) => r.json()),
        fetch(`${baseUrl}/api/reports/dashboard`, { headers: { Authorization: `Bearer ${adminToken}` } }).then((r) => r.json()),
      ]);
      return {
        bal: balRes.data,
        ov: ovRes.data.kpis,
        fin: finRes.data,
        dash: dashRes.data,
      };
    };

    const s0 = await getSnapshot();

    // 1. Record Cash Expense of 500 ETB -> reduces available_cash by 500, increases operating_expenses by 500
    const cashExpRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        description: 'WF Fuel Cash',
        amount: 500,
        category: 'Fuel & Transportation',
        payment_method: 'cash',
      }),
    }).then((r) => r.json());
    assert.equal(cashExpRes.success, true);
    cleanup.expenseIds.push(cashExpRes.data.expense_id);

    const s1 = await getSnapshot();
    assert.equal(Number((s0.bal.available_cash - s1.bal.available_cash).toFixed(2)), 500);
    assert.equal(Number((s1.ov.operating_expenses - s0.ov.operating_expenses).toFixed(2)), 500);

    // 2. Record Credit Expense of 1,000 ETB -> increases operating_expenses & expense_payable by 1000, available_cash UNCHANGED
    const creditExpRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        description: 'WF Rent Credit',
        amount: 1000,
        category: 'Rent & Storage',
        payment_method: 'credit',
      }),
    }).then((r) => r.json());
    assert.equal(creditExpRes.success, true);
    assert.equal(creditExpRes.data.payment_status, 'unpaid');
    assert.equal(Number(creditExpRes.data.amount_paid), 0);
    cleanup.expenseIds.push(creditExpRes.data.expense_id);

    const s2 = await getSnapshot();
    assert.equal(Number(s2.bal.available_cash), Number(s1.bal.available_cash));
    assert.equal(Number((s2.bal.expense_payable - s1.bal.expense_payable).toFixed(2)), 1000);
    assert.equal(Number((s2.ov.operating_expenses - s1.ov.operating_expenses).toFixed(2)), 1000);

    // 3. Overpayment rejected (422), then pay 400 ETB toward Credit Expense -> cash drops 400, payable drops 400, P&L expenses unchanged
    const overPay = await fetch(`${baseUrl}/api/expenses/${creditExpRes.data.expense_id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 1500, payment_method: 'cash' }),
    });
    assert.equal(overPay.status, 422);

    const payExpRes = await fetch(`${baseUrl}/api/expenses/${creditExpRes.data.expense_id}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 400, payment_method: 'cash', reference: 'EXP-PAY-1' }),
    }).then((r) => r.json());
    assert.equal(payExpRes.success, true);
    assert.equal(payExpRes.data.payment_status, 'partial');
    assert.equal(Number(payExpRes.data.balance), 600);

    const s3 = await getSnapshot();
    assert.equal(Number((s2.bal.available_cash - s3.bal.available_cash).toFixed(2)), 400);
    assert.equal(Number((s2.bal.expense_payable - s3.bal.expense_payable).toFixed(2)), 400);
    assert.equal(Number(s3.ov.operating_expenses), Number(s2.ov.operating_expenses));

    // 4. Pay 300 ETB to Supplier -> cash drops 300, supplier_payable drops 300, P&L profit unchanged
    const supPayRes = await fetch(`${baseUrl}/api/purchases/${cleanup.purchaseIds[0]}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 300, payment_method: 'cash' }),
    }).then((r) => r.json());
    assert.equal(supPayRes.success, true);

    const s4 = await getSnapshot();
    assert.equal(Number((s3.bal.available_cash - s4.bal.available_cash).toFixed(2)), 300);
    assert.equal(Number((s3.bal.supplier_payable - s4.bal.supplier_payable).toFixed(2)), 300);
    assert.equal(Number(s4.ov.net_profit), Number(s3.ov.net_profit));

    // 5. Owner withdrawal of 250 ETB -> cash drops 250, P&L net_profit unchanged
    const wdRes = await fetch(`${baseUrl}/api/withdrawals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 250, reason: 'WF Test Withdrawal' }),
    }).then((r) => r.json());
    assert.equal(wdRes.success, true);
    cleanup.withdrawalIds.push(wdRes.data.withdrawal_id);

    const s5 = await getSnapshot();
    assert.equal(Number((s4.bal.available_cash - s5.bal.available_cash).toFixed(2)), 250);
    assert.equal(Number(s5.ov.net_profit), Number(s4.ov.net_profit));

    // 6. Void cash expense (500 ETB) -> restores cash by 500 and reduces operating_expenses by 500
    const voidRes = await fetch(`${baseUrl}/api/expenses/${cashExpRes.data.expense_id}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Test void reversal' }),
    }).then((r) => r.json());
    assert.equal(voidRes.success, true);

    const s6 = await getSnapshot();
    assert.equal(Number((s6.bal.available_cash - s5.bal.available_cash).toFixed(2)), 500);
    assert.equal(Number((s5.ov.operating_expenses - s6.ov.operating_expenses).toFixed(2)), 500);

    // 6b. Credit sale (2 Dozen @ 200 = 400 ETB, COGS = 240 ETB -> net_profit +160, receivable +400, available_cash UNCHANGED)
    const crSaleRes = await fetch(`${baseUrl}/api/sales/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        retailer_id: testRetailerId,
        items: [{ product_id: testProductId, quantity: 2 }],
        delivery_type: 'pickup',
        payment_amount: 0,
        payment_method: 'cash',
        authorize_credit: true,
      }),
    }).then((r) => r.json());
    assert.equal(crSaleRes.success, true, JSON.stringify(crSaleRes));
    const creditSaleId = crSaleRes.data.sale_id;
    cleanup.saleIds.push(creditSaleId);

    const s7 = await getSnapshot();
    assert.equal(Number(s7.bal.available_cash), Number(s6.bal.available_cash));
    assert.equal(Number((s7.bal.total_receivable - s6.bal.total_receivable).toFixed(2)), 400);
    assert.equal(Number((s7.ov.net_profit - s6.ov.net_profit).toFixed(2)), 160);

    // 6c. Retailer partial payment (250 ETB) -> available_cash +250, total_receivable -250, net_profit UNCHANGED
    const retPayRes = await fetch(`${baseUrl}/api/sales/${creditSaleId}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amount: 250, method: 'cash' }),
    }).then((r) => r.json());
    assert.equal(retPayRes.success, true, JSON.stringify(retPayRes));

    const s8 = await getSnapshot();
    assert.equal(Number((s8.bal.available_cash - s7.bal.available_cash).toFixed(2)), 250);
    assert.equal(Number((s7.bal.total_receivable - s8.bal.total_receivable).toFixed(2)), 250);
    assert.equal(Number(s8.ov.net_profit), Number(s7.ov.net_profit));

    // Void synthetic credit sale so it leaves zero net financial impact in wube_db_test
    const voidCreditSale = await fetch(`${baseUrl}/api/sales/${creditSaleId}/void`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Workflow test cleanup' }),
    }).then((r) => r.json());
    assert.equal(voidCreditSale.success, true);

    const sAfterCleanup = await getSnapshot();

    console.log('FINANCIAL_TRACE:', JSON.stringify({
      baseline: { cash: s0.bal.available_cash, expPay: s0.bal.expense_payable, supPay: s0.bal.supplier_payable, recv: s0.bal.total_receivable, profit: s0.ov.net_profit },
      after_cash_expense_500: { cash: s1.bal.available_cash, profit: s1.ov.net_profit },
      after_credit_expense_1000: { cash: s2.bal.available_cash, expPay: s2.bal.expense_payable, profit: s2.ov.net_profit },
      after_settle_expense_400: { cash: s3.bal.available_cash, expPay: s3.bal.expense_payable, profit: s3.ov.net_profit },
      after_supplier_pay_300: { cash: s4.bal.available_cash, supPay: s4.bal.supplier_payable, profit: s4.ov.net_profit },
      after_withdrawal_250: { cash: s5.bal.available_cash, profit: s5.ov.net_profit },
      after_void_cash_exp_500: { cash: s6.bal.available_cash, profit: s6.ov.net_profit },
      after_credit_sale_400: { cash: s7.bal.available_cash, recv: s7.bal.total_receivable, profit: s7.ov.net_profit },
      after_retailer_pay_250: { cash: s8.bal.available_cash, recv: s8.bal.total_receivable, profit: s8.ov.net_profit },
      after_void_sale_cleanup: { cash: sAfterCleanup.bal.available_cash, recv: sAfterCleanup.bal.total_receivable, profit: sAfterCleanup.ov.net_profit },
    }));

    // 7. Cross-module consistency: Balance Snapshot === Reports Overview === Financial Cash Flow === Dashboard KPIs === AI Tool
    assert.equal(Number(sAfterCleanup.ov.available_cash), Number(sAfterCleanup.bal.available_cash));
    assert.equal(Number(sAfterCleanup.fin.cash_flow_statement.available_cash), Number(sAfterCleanup.bal.available_cash));
    assert.equal(Number(sAfterCleanup.dash.available_cash), Number(sAfterCleanup.bal.available_cash));
    assert.equal(Number(sAfterCleanup.ov.total_payable), Number(sAfterCleanup.bal.total_payable));

    const aiBalRes = await fetch(`${baseUrl}/api/assistant/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ tool: 'get_business_balance', params: {} }),
    }).then((r) => r.json());
    assert.equal(aiBalRes.success, true);
    assert.equal(Number(aiBalRes.data.available_cash), Number(sAfterCleanup.bal.available_cash));
    assert.equal(Number(aiBalRes.data.total_payable), Number(sAfterCleanup.bal.total_payable));
  });

  test('Task 3: Assistant visual artifacts include summary_cards, charts, and tables', () => {
    const artifacts = assistantService.buildVisualArtifacts([
      {
        tool: 'get_business_overview',
        data: {
          period: { label: 'This Month' },
          kpis: { gross_sales: 1000, cash_collected: 800, net_profit: 300, available_cash: 550 },
        },
      },
      {
        tool: 'get_top_products',
        data: {
          period: { label: 'This Month' },
          products: [{ product_name: 'One 1L', category_name: 'Water', size: '1L', units_sold: 10, unit: 'Dozen', revenue: 1000 }],
        },
      },
    ]);
    assert.ok(Array.isArray(artifacts.summary_cards) && artifacts.summary_cards.length === 4);
    assert.equal(artifacts.summary_cards[3].label, "Owner's Available Cash");
    assert.ok(Array.isArray(artifacts.tables) && artifacts.tables.length === 1);
  });

  test('Task 4: Delivery rate updates propagate with no-store cache header, pickup stays free & historical orders unchanged', async () => {
    // 1. Place order at current Qebele 04 rate (20 ETB)
    const o1 = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 2, expected_size: '1L' }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 04',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Near School',
        customer_name: 'WF Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(o1.success, true);
    cleanup.saleIds.push(o1.data.sale_id);
    const oldDeliveryFee = Number(o1.data.delivery_fee);

    // 2. Admin updates Qebele 04 rate to 35 ETB
    const upd = await fetch(`${baseUrl}/api/catalogue/delivery-rates/zones/Qebele%2004`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ new_zone: 'Qebele 04', fee_per_unit: 35 }),
    }).then((r) => r.json());
    assert.equal(upd.success, true);

    // 3. GET /api/catalogue/delivery-rates returns Cache-Control: no-store and 35 ETB
    const ratesResp = await fetch(`${baseUrl}/api/catalogue/delivery-rates?activeOnly=true`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    });
    assert.equal(ratesResp.headers.get('cache-control'), 'no-store');
    const ratesJson = await ratesResp.json();
    const q04 = ratesJson.data.find((r) => r.zone === 'Qebele 04' && Number(r.category_id) === Number(testCategoryId));
    assert.equal(Number(q04.fee_per_unit), 35);

    // 4. New order uses updated 35 ETB * 2 = 70 ETB; historical order keeps oldDeliveryFee; pickup stays 0
    const o2 = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 2, expected_size: '1L' }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 04',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Near Bank',
        customer_name: 'WF Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(o2.success, true);
    cleanup.saleIds.push(o2.data.sale_id);
    assert.equal(Number(o2.data.delivery_fee), 70);

    const o1After = await fetch(`${baseUrl}/api/online/orders/${o1.data.sale_id}`, {
      headers: { Authorization: `Bearer ${retailerToken}` },
    }).then((r) => r.json());
    assert.equal(Number(o1After.data.delivery_fee), oldDeliveryFee);

    const oPickup = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 2, expected_size: '1L' }],
        delivery_type: 'pickup',
        customer_name: 'WF Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(oPickup.success, true);
    cleanup.saleIds.push(oPickup.data.sale_id);
    assert.equal(Number(oPickup.data.delivery_fee), 0);
  });

  test('Task 5: Chapa retry re-locks cancelled reservation + Two-Stage Order Correction, Final Cancel & Refund Tracking', async () => {
    // 1. Place unpaid order
    const orderRes = await fetch(`${baseUrl}/api/online/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        items: [{ product_id: testProductId, quantity: 2, expected_size: '1L' }],
        delivery_type: 'owner_delivery',
        delivery_zone: 'Qebele 04',
        delivery_subcity: 'Adama',
        delivery_landmark: 'Old Landmark',
        customer_name: 'WF Shop',
        customer_phone: '0911223344',
        payment_method: 'chapa',
      }),
    }).then((r) => r.json());
    assert.equal(orderRes.success, true);
    const saleId = orderRes.data.sale_id;
    cleanup.saleIds.push(saleId);

    // Simulate failed Chapa attempt that cancelled stock_reservations
    await query(`UPDATE stock_reservations SET status = 'cancelled' WHERE sale_id = $1`, [saleId]);
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, amount, currency, status, last_error)
       VALUES ($1, $2, $3, 'ETB', 'failed', 'Simulated Chapa timeout')`,
      [saleId, `WUBE-${saleId}-FAIL`, orderRes.data.total]
    );

    // Chapa retry: chapa.service.js re-locks stock instead of throwing 409 RESERVATION_EXPIRED
    const chapaService = require('../services/chapa.service');
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ status: 'success', data: { checkout_url: 'https://checkout.chapa.co/test-retry' } }),
      text: async () => JSON.stringify({ status: 'success', data: { checkout_url: 'https://checkout.chapa.co/test-retry' } }),
    });
    const retryRes = await chapaService.initializePayment(
      saleId,
      { user_id: retailerUser.user_id, retailer_id: testRetailerId, role: 'retailer' },
      { customerName: 'WF Shop', phone: '0911223344' },
      { fetchImpl: mockFetch }
    );
    assert.equal(retryRes.checkout_url, 'https://checkout.chapa.co/test-retry');
    const activeResv = await query(
      `SELECT COUNT(*)::int AS cnt FROM stock_reservations WHERE sale_id = $1 AND status = 'active'`,
      [saleId]
    );
    assert.equal(activeResv.rows[0].cnt, 1);

    // 2. Stage 1: Retailer cannot request correction (403); Manager requests correction
    const forbidReq = await fetch(`${baseUrl}/api/online/orders/${saleId}/request-correction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ message: 'Should fail' }),
    });
    assert.equal(forbidReq.status, 403);

    const reqCorr = await fetch(`${baseUrl}/api/online/orders/${saleId}/request-correction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ message: 'Please clarify landmark and phone number' }),
    }).then((r) => r.json());
    assert.equal(reqCorr.success, true);
    assert.equal(reqCorr.data.order_review_status, 'correction_requested');

    // 3. Stage 2 Customer Correction: strict schema rejects tampered price/status
    const tamperRes = await fetch(`${baseUrl}/api/online/orders/${saleId}/correct`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({ customer_phone: '0922334455', total: 1 }),
    });
    assert.equal(tamperRes.status, 400);

    const corrRes = await fetch(`${baseUrl}/api/online/orders/${saleId}/correct`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${retailerToken}` },
      body: JSON.stringify({
        customer_phone: '0922334455',
        delivery_landmark: 'Opposite Red Cross',
        customer_correction_note: 'Updated phone and landmark',
      }),
    }).then((r) => r.json());
    assert.equal(corrRes.success, true);
    assert.equal(corrRes.data.order_review_status, 'correction_resubmitted');
    assert.equal(corrRes.data.delivery_landmark, 'Opposite Red Cross');

    // Approve correction
    const appRes = await fetch(`${baseUrl}/api/online/orders/${saleId}/approve-correction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ note: 'Verified landmark' }),
    }).then((r) => r.json());
    assert.equal(appRes.success, true);
    assert.equal(appRes.data.order_review_status, 'approved');

    // Simulate Chapa verified completion so we can test Paid Order Final Cancel + Refund Tracking
    await query(
      `INSERT INTO chapa_transactions (sale_id, tx_ref, chapa_reference, amount, currency, status, verified_at)
       VALUES ($1, $2, 'CHAPA-REF-999', $3, 'ETB', 'success', NOW())`,
      [saleId, `WUBE-${saleId}-OK`, orderRes.data.total]
    );
    await query(`SELECT complete_sale($1)`, [saleId]);
    await query(`UPDATE sales SET payment_status = 'paid', amount_paid = total WHERE sale_id = $1`, [saleId]);

    // Final Cancel Paid Order -> restores FEFO stock, preserves Chapa ref, sets refund_status = 'not_started'
    const cancelPaid = await fetch(`${baseUrl}/api/online/orders/${saleId}/final-cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ reason: 'Customer unreachable after 3 attempts' }),
    }).then((r) => r.json());
    assert.equal(cancelPaid.success, true);
    assert.equal(cancelPaid.data.sale_status, 'voided');
    assert.equal(cancelPaid.data.sale_previous_status, 'completed');
    assert.equal(cancelPaid.data.refund_status, 'not_started');
    assert.ok(cancelPaid.data.chapa_attempts.some((c) => c.chapa_reference === 'CHAPA-REF-999'));

    // Refund status update: manager blocked (403), missing evidence rejected (400), admin with evidence allowed (200)
    const mgrRefund = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${managerToken}` },
      body: JSON.stringify({ refund_status: 'refunded', refund_reference: 'REF-123', refund_note: 'Should fail RBAC' }),
    });
    assert.equal(mgrRefund.status, 403);

    const noEvidenceRefund = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ refund_status: 'refunded' }),
    });
    assert.equal(noEvidenceRefund.status, 400);
    const noEvJson = await noEvidenceRefund.json();
    assert.equal(noEvJson.code, 'REFUND_EVIDENCE_REQUIRED');

    const adminRefund = await fetch(`${baseUrl}/api/online/orders/${saleId}/refund-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        refund_status: 'refunded',
        refund_reference: 'REF-BANK-123',
        refund_note: 'Refunded via CBE transfer',
      }),
    }).then((r) => r.json());
    assert.equal(adminRefund.success, true);
    assert.equal(adminRefund.data.refund_status, 'refunded');
    assert.equal(adminRefund.data.refund_reference, 'REF-BANK-123');
  });

  test('submitCustomerOrderCorrection respects pre-043 flags (omits s.customer_user_id when absent)', async () => {
    const dbConfig = require('../conf/db.config');
    const onlineService = require('../services/online.service');
    const seenSql = [];
    const origGetClient = dbConfig.getClient;
    dbConfig.getClient = async () => ({
      async query(sql) {
        seenSql.push(String(sql));
        return { rows: [] };
      },
      release() {},
    });
    try {
      await assert.rejects(
        () => onlineService.submitCustomerOrderCorrection(
          { retailer_id: 999999, user_id: 888888, role: 'retailer' },
          999999,
          { customer_phone: '0911223344' },
          { user_id: 888888, role: 'retailer' }
        ),
        (err) => err && err.status === 404
      );
      const lockQuery = seenSql.find((s) => s.includes('FROM sales s') && s.includes('FOR UPDATE OF s'));
      assert.ok(lockQuery, 'expected sales FOR UPDATE query');
      assert.ok(lockQuery.includes('s.retailer_id = $2'), 'must filter by retailer_id');
      assert.equal(lockQuery.includes('customer_user_id'), false, 'must NOT reference customer_user_id when pre-043');
    } finally {
      dbConfig.getClient = origGetClient;
    }
  });
});
