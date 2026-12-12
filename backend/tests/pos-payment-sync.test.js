/**
 * POS Payment Synchronization Test Suite
 * Tests Migration 021: create_sale_with_payment() dual-table write
 * 
 * Target: wube_db_test ONLY
 * Date: 2026-11-24
 */

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const { pool, getClient, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

describe('Migration 021: POS Initial Payment Synchronization', () => {
  let testRetailerId;
  let testProductId;
  let testUserId;

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'pos-payment-sync.test.js' });

    // Get test data IDs
    const { rows: retailers } = await query("SELECT retailer_id FROM retailers WHERE business_name = 'Walk-in Customer' LIMIT 1");
    testRetailerId = retailers[0]?.retailer_id;

    const { rows: products } = await query('SELECT product_id FROM v_pos_catalog WHERE unit_price > 0 AND available >= 5 LIMIT 1');
    testProductId = products[0]?.product_id;

    const { rows: users } = await query("SELECT user_id FROM users WHERE role = 'admin' AND is_active = true LIMIT 1");
    testUserId = users[0]?.user_id;

    assert.ok(testRetailerId, 'Test retailer found');
    assert.ok(testProductId, 'Test product found');
    assert.ok(testUserId, 'Test user found');
  });

  after(async () => {
    await pool.end();
  });

  test('Sale created with NO initial payment', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      const { rows: [creditRet] } = await client.query(
        `INSERT INTO retailers (business_name, phone, is_approved, is_active, credit_limit)
         VALUES ('Sync Credit Shop 0', '0900000001', true, true, 10000) RETURNING retailer_id`
      );

      const items = JSON.stringify([{ product_id: testProductId, quantity: 1 }]);
      const { rows } = await client.query(
        `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
        [creditRet.retailer_id, items, 'pickup', null, 0, 'cash', null, testUserId]
      );
      const saleId = rows[0].sale_id;

      // Verify sale
      const { rows: sales } = await client.query('SELECT * FROM sales WHERE sale_id = $1', [saleId]);
      assert.strictEqual(sales[0].amount_paid, '0.00');
      assert.strictEqual(sales[0].payment_status, 'unpaid');

      // Verify NO payment records created
      const { rows: salePayments } = await client.query('SELECT * FROM sale_payments WHERE sale_id = $1', [saleId]);
      const { rows: payments } = await client.query('SELECT * FROM payments WHERE sale_id = $1', [saleId]);
      
      assert.strictEqual(salePayments.length, 0, 'No sale_payments record for zero payment');
      assert.strictEqual(payments.length, 0, 'No payments record for zero payment');
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Sale created with FULL initial payment', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      // Get product price
      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);

      const items = JSON.stringify([{ product_id: testProductId, quantity: 2 }]);
      const total = price * 2;

      const { rows } = await client.query(
        `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
        [testRetailerId, items, 'pickup', null, total, 'cash', 'TEST-FULL-001', testUserId]
      );
      const saleId = rows[0].sale_id;

      // Verify sale
      const { rows: sales } = await client.query('SELECT * FROM sales WHERE sale_id = $1', [saleId]);
      assert.strictEqual(parseFloat(sales[0].amount_paid), total);
      assert.strictEqual(sales[0].payment_status, 'paid');

      // Verify BOTH payment tables have records
      const { rows: salePayments } = await client.query('SELECT * FROM sale_payments WHERE sale_id = $1', [saleId]);
      const { rows: payments } = await client.query('SELECT * FROM payments WHERE sale_id = $1', [saleId]);

      assert.strictEqual(salePayments.length, 1, 'One sale_payments record created');
      assert.strictEqual(payments.length, 1, 'One payments record created');

      // Verify amounts match
      assert.strictEqual(parseFloat(salePayments[0].amount), total, 'sale_payments amount correct');
      assert.strictEqual(parseFloat(payments[0].amount), total, 'payments amount correct');

      // Verify timestamps within 1 second
      const spTime = new Date(salePayments[0].paid_at);
      const pTime = new Date(payments[0].created_at);
      const timeDiff = Math.abs(spTime - pTime) / 1000;
      assert.ok(timeDiff < 1, 'Timestamps within 1 second');

      // Verify method and reference
      assert.strictEqual(salePayments[0].method, 'cash');
      assert.strictEqual(payments[0].method, 'cash');
      assert.strictEqual(salePayments[0].reference, 'TEST-FULL-001');
      assert.strictEqual(payments[0].reference, 'TEST-FULL-001');
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Sale created with PARTIAL initial payment', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      // Need an active approved credit retailer for partial payment
      const { rows: creditRetailers } = await client.query(
        "SELECT retailer_id FROM retailers WHERE business_name != 'Walk-in Customer' AND is_active = true AND is_approved = true AND credit_limit > 0 LIMIT 1"
      );

      let creditRetailerId = creditRetailers[0]?.retailer_id;
      if (!creditRetailerId) {
        const { rows: [createdRet] } = await client.query(
          `INSERT INTO retailers (business_name, phone, is_approved, is_active, credit_limit)
           VALUES ('Sync Credit Shop Partial', '0900000002', true, true, 10000) RETURNING retailer_id`
        );
        creditRetailerId = createdRet.retailer_id;
      }

      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);
      const items = JSON.stringify([{ product_id: testProductId, quantity: 3 }]);
      const total = price * 3;
      const partialPayment = Math.floor(total / 2);

      const { rows } = await client.query(
        `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
        [creditRetailerId, items, 'pickup', null, partialPayment, 'cash', 'TEST-PARTIAL-001', testUserId]
      );
      const saleId = rows[0].sale_id;

      // Verify sale
      const { rows: sales } = await client.query('SELECT * FROM sales WHERE sale_id = $1', [saleId]);
      assert.strictEqual(parseFloat(sales[0].amount_paid), partialPayment);
      assert.strictEqual(sales[0].payment_status, 'partial');

      // Verify BOTH payment tables have records
      const { rows: salePayments } = await client.query('SELECT * FROM sale_payments WHERE sale_id = $1', [saleId]);
      const { rows: payments } = await client.query('SELECT * FROM payments WHERE sale_id = $1', [saleId]);

      assert.strictEqual(salePayments.length, 1, 'One sale_payments record for partial payment');
      assert.strictEqual(payments.length, 1, 'One payments record for partial payment');

      // Verify amounts match
      assert.strictEqual(parseFloat(salePayments[0].amount), partialPayment);
      assert.strictEqual(parseFloat(payments[0].amount), partialPayment);
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Payment insertion failure causes transaction rollback', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      const items = JSON.stringify([{ product_id: testProductId, quantity: 1 }]);
      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);

      const { rows: [beforeCnt] } = await client.query('SELECT COUNT(*)::int AS cnt FROM sales');

      // Try to create sale with invalid payment method (should fail inside savepoint)
      await client.query('SAVEPOINT sp_invalid_method');
      await assert.rejects(
        async () => {
          await client.query(
            `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
            [testRetailerId, items, 'pickup', null, price, 'invalid_method', null, testUserId]
          );
        },
        (err) => {
          assert.ok(err.message.includes('Payment method must be'), 'Correct error message');
          return true;
        }
      );
      await client.query('ROLLBACK TO SAVEPOINT sp_invalid_method');

      // Verify no orphan sales created
      const { rows: [afterCnt] } = await client.query('SELECT COUNT(*)::int AS cnt FROM sales');
      assert.strictEqual(afterCnt.cnt, beforeCnt.cnt, 'No orphan sales created when payment fails');
      
      // Within transaction, any sales would still be visible but should not exist after rollback
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Bank payment requires reference', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      const items = JSON.stringify([{ product_id: testProductId, quantity: 1 }]);
      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);

      // Try bank payment without reference
      await assert.rejects(
        async () => {
          await client.query(
            `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
            [testRetailerId, items, 'pickup', null, price, 'bank', null, testUserId]
          );
        },
        (err) => {
          assert.ok(err.message.includes('require a reference'), 'Bank payment validation works');
          return true;
        }
      );
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Sale balance view counts payment once', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      const items = JSON.stringify([{ product_id: testProductId, quantity: 1 }]);
      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);

      const { rows } = await client.query(
        `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
        [testRetailerId, items, 'pickup', null, price, 'cash', 'TEST-VIEW-001', testUserId]
      );
      const saleId = rows[0].sale_id;

      // Check v_sale_balance
      const { rows: balance } = await client.query('SELECT * FROM v_sale_balance WHERE sale_id = $1', [saleId]);
      
      assert.strictEqual(parseFloat(balance[0].total_paid), price, 'Sale balance shows correct amount paid');
      assert.strictEqual(parseFloat(balance[0].balance), 0, 'Sale balance shows zero remaining');
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Cash flow view counts payment once', async () => {
    const client = await getClient();
    try {
      await client.query('BEGIN');

      const items = JSON.stringify([{ product_id: testProductId, quantity: 1 }]);
      const { rows: products } = await client.query('SELECT unit_price FROM products WHERE product_id = $1', [testProductId]);
      const price = parseFloat(products[0].unit_price);

      // Get initial cash flow
      const { rows: initialFlow } = await client.query(
        "SELECT cash_in_customers FROM v_cash_flow WHERE DATE_TRUNC('month', month AT TIME ZONE 'Africa/Addis_Ababa')::date = DATE_TRUNC('month', NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date"
      );
      const initialCashIn = initialFlow.length > 0 ? parseFloat(initialFlow[0].cash_in_customers) : 0;

      // Create sale with payment
      const { rows } = await client.query(
        `SELECT create_sale_with_payment($1, $2, $3, $4, $5, $6, $7, $8) as sale_id`,
        [testRetailerId, items, 'pickup', null, price, 'cash', 'TEST-CASHFLOW-001', testUserId]
      );
      const saleId = rows[0].sale_id;

      // Get updated cash flow
      const { rows: updatedFlow } = await client.query(
        "SELECT cash_in_customers FROM v_cash_flow WHERE DATE_TRUNC('month', month AT TIME ZONE 'Africa/Addis_Ababa')::date = DATE_TRUNC('month', NOW() AT TIME ZONE 'Africa/Addis_Ababa')::date"
      );
      const updatedCashIn = parseFloat(updatedFlow[0].cash_in_customers);

      // Cash flow should increase by payment amount (counted once, not doubled)
      const increase = updatedCashIn - initialCashIn;
      assert.strictEqual(increase, price, 'Cash flow increased by payment amount (not doubled)');
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });

  test('Historical payments remain unchanged', async () => {
    // Verify existing active sales with payments are intact
    const { rows } = await query(`
      SELECT 
        s.sale_id,
        s.amount_paid as sale_amount,
        COALESCE((SELECT SUM(sp.amount) FROM sale_payments sp WHERE sp.sale_id = s.sale_id AND sp.status = 'active'), 0) as sp_sum,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.sale_id = s.sale_id AND p.status = 'active'), 0) as p_sum
      FROM sales s
      WHERE s.created_at < NOW() - INTERVAL '1 minute'
        AND s.status <> 'voided'
        AND s.amount_paid > 0
      ORDER BY s.sale_id
      LIMIT 5
    `);

    rows.forEach(row => {
      assert.strictEqual(
        parseFloat(row.sale_amount),
        parseFloat(row.sp_sum),
        `Sale ${row.sale_id}: sale_payments sum matches sale.amount_paid`
      );
      assert.strictEqual(
        parseFloat(row.sale_amount),
        parseFloat(row.p_sum),
        `Sale ${row.sale_id}: payments sum matches sale.amount_paid`
      );
    });
  });
});
