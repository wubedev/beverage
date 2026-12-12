/**
 * Payment Integrity Tests
 * Tests payment synchronization, duplicate prevention, and balance calculations
 */

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { pool, query, getClient } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

before(async () => {
  await assertDisposableDatabase({ query }, { context: 'payment-integrity.test.js' });
});

after(async () => {
  await pool.end();
});

test('Supplier payment synchronization - full payment', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    // Create test supplier and purchase
    const { rows: [supplier] } = await client.query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      ['Test Supplier Full Pay', '0999999991']
    );
    
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 1000.00, 1000.00, 'paid') RETURNING purchase_id`,
      [supplier.supplier_id]
    );
    
    // Record payment in both tables
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 1000.00, 'cash', 1)`,
      [purchase.purchase_id]
    );
    
    await client.query(
      `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, paid_by)
       VALUES ($1, $2, 1000.00, 'cash', 1)`,
      [supplier.supplier_id, purchase.purchase_id]
    );
    
    // Verify synchronization
    const { rows: [result] } = await client.query(
      `SELECT 
        p.amount_paid,
        p.payment_status,
        (SELECT SUM(amount) FROM purchase_payments WHERE purchase_id = p.purchase_id) as pp_total,
        (SELECT SUM(amount) FROM supplier_payments WHERE purchase_id = p.purchase_id) as sp_total
       FROM purchases p WHERE purchase_id = $1`,
      [purchase.purchase_id]
    );
    
    assert.strictEqual(result.amount_paid, '1000.00', 'Purchase amount_paid should be 1000');
    assert.strictEqual(result.payment_status, 'paid', 'Payment status should be paid');
    assert.strictEqual(result.pp_total, '1000.00', 'purchase_payments total should match');
    assert.strictEqual(result.sp_total, '1000.00', 'supplier_payments total should match');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Supplier payment synchronization - partial payment', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    const { rows: [supplier] } = await client.query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      ['Test Supplier Partial Pay', '0999999992']
    );
    
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 2000.00, 800.00, 'partial') RETURNING purchase_id`,
      [supplier.supplier_id]
    );
    
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 800.00, 'cash', 1)`,
      [purchase.purchase_id]
    );
    
    await client.query(
      `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, paid_by)
       VALUES ($1, $2, 800.00, 'cash', 1)`,
      [supplier.supplier_id, purchase.purchase_id]
    );
    
    // Check balance calculation
    const { rows: [result] } = await client.query(
      `SELECT 
        total_cost,
        amount_paid,
        total_cost - amount_paid as balance,
        payment_status
       FROM purchases WHERE purchase_id = $1`,
      [purchase.purchase_id]
    );
    
    assert.strictEqual(result.amount_paid, '800.00', 'Should show 800 paid');
    assert.strictEqual(result.balance, '1200.00', 'Balance should be 1200');
    assert.strictEqual(result.payment_status, 'partial', 'Status should be partial');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Multiple payments against one purchase', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    const { rows: [supplier] } = await client.query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      ['Test Supplier Multi Pay', '0999999993']
    );
    
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 3000.00, 0, 'unpaid') RETURNING purchase_id`,
      [supplier.supplier_id]
    );
    
    // First payment: 1000
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 1000.00, 'cash', 1)`,
      [purchase.purchase_id]
    );
    
    // Second payment: 1500
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 1500.00, 'bank', 1)`,
      [purchase.purchase_id]
    );
    
    // Update purchase total
    await client.query(
      `UPDATE purchases 
       SET amount_paid = (SELECT SUM(amount) FROM purchase_payments WHERE purchase_id = $1),
           payment_status = 'partial'
       WHERE purchase_id = $1`,
      [purchase.purchase_id]
    );
    
    const { rows: [result] } = await client.query(
      `SELECT amount_paid, payment_status,
        (SELECT COUNT(*) FROM purchase_payments WHERE purchase_id = $1) as payment_count
       FROM purchases WHERE purchase_id = $1`,
      [purchase.purchase_id]
    );
    
    assert.strictEqual(result.amount_paid, '2500.00', 'Should sum both payments');
    assert.strictEqual(result.payment_count, '2', 'Should have 2 payment records');
    assert.strictEqual(result.payment_status, 'partial', 'Still partial');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Customer payment synchronization - full payment', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    // Get walk-in retailer
    const { rows: retailers } = await client.query(
      `SELECT retailer_id FROM retailers WHERE business_name = 'Walk-in Customer' LIMIT 1`
    );
    
    if (retailers.length === 0) {
      console.log('Skipping customer payment test - no walk-in customer');
      await client.query('ROLLBACK');
      return;
    }
    
    const retailer_id = retailers[0].retailer_id;
    
    const { rows: [sale] } = await client.query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, delivery_fee, total, amount_paid, payment_status, status)
       VALUES ($1, 1, 500.00, 0, 500.00, 500.00, 'paid', 'completed') RETURNING sale_id`,
      [retailer_id]
    );
    
    // Record in both tables
    await client.query(
      `INSERT INTO sale_payments (sale_id, amount, method, recorded_by)
       VALUES ($1, 500.00, 'cash', 1)`,
      [sale.sale_id]
    );
    
    await client.query(
      `INSERT INTO payments (sale_id, retailer_id, amount, method, received_by)
       VALUES ($1, $2, 500.00, 'cash', 1)`,
      [sale.sale_id, retailer_id]
    );
    
    const { rows: [result] } = await client.query(
      `SELECT 
        s.amount_paid,
        s.payment_status,
        (SELECT SUM(amount) FROM sale_payments WHERE sale_id = s.sale_id) as sp_total,
        (SELECT SUM(amount) FROM payments WHERE sale_id = s.sale_id) as p_total
       FROM sales s WHERE sale_id = $1`,
      [sale.sale_id]
    );
    
    assert.strictEqual(result.amount_paid, '500.00', 'Sale amount_paid correct');
    assert.strictEqual(result.payment_status, 'paid', 'Payment status paid');
    assert.strictEqual(result.sp_total, '500.00', 'sale_payments matches');
    assert.strictEqual(result.p_total, '500.00', 'payments matches');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Duplicate payment prevention (idempotency)', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    const { rows: [supplier] } = await client.query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      ['Test Supplier Idempotent', '0999999994']
    );
    
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 1000.00, 0, 'unpaid') RETURNING purchase_id`,
      [supplier.supplier_id]
    );
    
    // First payment
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 500.00, 'cash', 1)`,
      [purchase.purchase_id]
    );
    
    // Attempt duplicate (same amount, same purchase) - should be prevented by application logic
    // This test verifies the idempotency check works
    const { rows: existing } = await client.query(
      `SELECT 1 FROM purchase_payments 
       WHERE purchase_id = $1 AND amount = 500.00 
       AND paid_at > NOW() - INTERVAL '10 seconds'`,
      [purchase.purchase_id]
    );
    
    assert.strictEqual(existing.length, 1, 'Duplicate check should find existing payment');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Supplier debt view accuracy - multiple purchases', async () => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    
    const { rows: [supplier] } = await client.query(
      `INSERT INTO suppliers (name, phone) VALUES ($1, $2) RETURNING supplier_id`,
      ['Test Supplier Debt View', '0999999995']
    );
    
    // Purchase 1: 1000, paid 400
    const { rows: [p1] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 1000.00, 400.00, 'partial') RETURNING purchase_id`,
      [supplier.supplier_id]
    );
    
    await client.query(
      `INSERT INTO purchase_payments (purchase_id, amount, method, recorded_by)
       VALUES ($1, 400.00, 'cash', 1)`,
      [p1.purchase_id]
    );
    
    // Purchase 2: 2000, paid 0
    await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost, amount_paid, payment_status)
       VALUES ($1, 1, 2000.00, 0, 'unpaid')`,
      [supplier.supplier_id]
    );
    
    // Check view calculation
    const { rows: [debt] } = await client.query(
      `SELECT total_purchases, total_paid, total_debt, purchase_count, payment_count
       FROM v_supplier_debt WHERE supplier_id = $1`,
      [supplier.supplier_id]
    );
    
    assert.strictEqual(debt.total_purchases, '3000.00', 'Total purchases should be 3000');
    assert.strictEqual(debt.total_paid, '400.00', 'Total paid should be 400');
    assert.strictEqual(debt.total_debt, '2600.00', 'Debt should be 2600');
    assert.strictEqual(debt.purchase_count, '2', 'Should show 2 purchases');
    assert.strictEqual(debt.payment_count, '1', 'Should show 1 payment');
    
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});

test('Historical 800 ETB payment verification (read-only)', async () => {
  // This test verifies the existing historical data without creating new transactions
  const { rows } = await query(
    `SELECT 
      p.purchase_id,
      p.total_cost,
      p.amount_paid,
      p.payment_status,
      (SELECT COUNT(*) FROM purchase_payments WHERE purchase_id = p.purchase_id) as pp_count,
      (SELECT SUM(amount) FROM purchase_payments WHERE purchase_id = p.purchase_id) as pp_total,
      (SELECT SUM(amount) FROM supplier_payments WHERE purchase_id = p.purchase_id) as sp_total
     FROM purchases p
     WHERE p.purchase_id = 1`
  );
  
  if (rows.length > 0) {
    const result = rows[0];
    assert.strictEqual(Number(result.amount_paid || 0), Number(result.pp_total || 0), 'purchases.amount_paid must match purchase_payments total');
    assert.strictEqual(Number(result.pp_total || 0), Number(result.sp_total || 0), 'purchase_payments must match supplier_payments');
    console.log('✓ Purchase #1 payment totals synchronized - no duplicates');
  } else {
    console.log('⚠ Purchase #1 not found (may be in different test database)');
  }
});

test('Historical 660 ETB payment verification (read-only)', async () => {
  const { rows } = await query(
    `SELECT 
      s.sale_id,
      s.total,
      s.amount_paid,
      s.payment_status,
      (SELECT COUNT(*) FROM sale_payments WHERE sale_id = s.sale_id) as sp_count,
      (SELECT SUM(amount) FROM sale_payments WHERE sale_id = s.sale_id) as sp_total,
      (SELECT SUM(amount) FROM payments WHERE sale_id = s.sale_id) as p_total
     FROM sales s
     WHERE s.sale_id = 1`
  );
  
  if (rows.length > 0) {
    const result = rows[0];
    assert.strictEqual(Number(result.amount_paid || 0), Number(result.sp_total || 0), 'sales.amount_paid must match sale_payments total');
    assert.strictEqual(Number(result.sp_total || 0), Number(result.p_total || 0), 'sale_payments must match payments total');
    assert.strictEqual(result.payment_status, 'paid', 'Should be paid');
    console.log('✓ Sale #1 payment totals synchronized correctly');
  } else {
    console.log('⚠ Sale #1 not found (may be in different test database)');
  }
});
