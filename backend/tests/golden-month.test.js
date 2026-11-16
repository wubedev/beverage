#!/usr/bin/env node
'use strict';

/**
 * Golden Month Test — Section 10 of the spec.
 * Must pass exactly. Run against a CLEAN database.
 *
 * Usage: node tests/golden-month.test.js
 */

require('dotenv').config();
const { pool, query, getClient } = require('../conf/db.config');
const bcrypt = require('bcrypt');
const { Decimal } = require('decimal.js');

let userId, supplierId, categoryId, brandId, productId, retailerId, purchaseId, batchId, saleId;

function assert(condition, msg) {
  if (!condition) {
    console.error(`  ✗ FAIL: ${msg}`);
    process.exitCode = 1;
    throw new Error(msg);
  }
  console.log(`  ✓ ${msg}`);
}

function assertEq(actual, expected, label) {
  const a = new Decimal(actual).toFixed(2);
  const e = new Decimal(expected).toFixed(2);
  assert(a === e, `${label}: expected ${e}, got ${a}`);
}

async function setup() {
  console.log('\n=== SETUP ===');

  // Clean tables in safe order
  const tables = [
    'monthly_snapshots', 'chapa_transactions', 'reviews', 'deliveries',
    'stock_reservations', 'cart_items', 'carts',
    'owner_withdrawals', 'expenses',
    'payments', 'sale_allocations', 'sale_items', 'sales',
    'damage_reports', 'stock_movements', 'stock_batches',
    'supplier_payments', 'purchase_items', 'purchases',
    'supplier_categories', 'suppliers',
    'product_price_history', 'delivery_rates', 'products', 'brands', 'categories',
    'retailers', 'alerts', 'audit_log', 'app_settings', 'users'
  ];

  // Need to handle immutable tables
  const client = await getClient();
  try {
    await client.query('BEGIN');
    // Temporarily disable user triggers for immutable tables & protect admin
    const triggerTables = ['stock_movements', 'sale_allocations', 'purchase_items', 'monthly_snapshots', 'audit_log', 'users'];
    for (const t of triggerTables) {
      await client.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    }
    for (const t of tables) {
      await client.query(`DELETE FROM ${t}`);
    }
    for (const t of triggerTables) {
      await client.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
    }
    // Reset sequences
    for (const t of tables) {
      try {
        await client.query(`SELECT setval(pg_get_serial_sequence('${t}', (SELECT column_name FROM information_schema.columns WHERE table_name='${t}' AND column_default LIKE 'nextval%' LIMIT 1)), 1, false)`);
      } catch { /* ignore tables without serial */ }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Create admin user
  const hash = await bcrypt.hash('admin123', 12);
  const { rows: [user] } = await query(
    `INSERT INTO users (username, email, password, full_name, role)
     VALUES ('admin', 'admin@wube.com', $1, 'Wube Admin', 'admin')
     RETURNING user_id`,
    [hash]
  );
  userId = user.user_id;

  // Create category
  const { rows: [cat] } = await query(
    "INSERT INTO categories (name) VALUES ('Water') RETURNING category_id"
  );
  categoryId = cat.category_id;

  // Create brand
  const { rows: [brand] } = await query(
    "INSERT INTO brands (name) VALUES ('Eden') RETURNING brand_id"
  );
  brandId = brand.brand_id;

  // Create product: Eden Water 0.5L at 220 ETB
  const { rows: [prod] } = await query(
    `INSERT INTO products (category_id, brand_id, name, size, container, unit_price)
     VALUES ($1, $2, 'Eden Water', '0.5L', 'pet', 220.00)
     RETURNING product_id`,
    [categoryId, brandId]
  );
  productId = prod.product_id;

  // Create supplier
  const { rows: [sup] } = await query(
    "INSERT INTO suppliers (name, phone) VALUES ('Eden Supplier', '0911000001') RETURNING supplier_id"
  );
  supplierId = sup.supplier_id;

  // Create retailer (approved)
  const { rows: [ret] } = await query(
    `INSERT INTO retailers (business_name, phone, is_approved, credit_limit, approved_by, approved_at)
     VALUES ('Test Retailer', '0922000001', true, 10000, $1, NOW())
     RETURNING retailer_id`,
    [userId]
  );
  retailerId = ret.retailer_id;

  console.log('  Setup complete');
}

async function step1_purchase() {
  console.log('\n=== STEP 1: Buy 10 crates at 180, expiry 2027-03-01, pay 800 ===');

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Create purchase
    const { rows: [purchase] } = await client.query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost)
       VALUES ($1, $2, 1800.00) RETURNING purchase_id`,
      [supplierId, userId]
    );
    purchaseId = purchase.purchase_id;

    // Add purchase item
    const { rows: [pi] } = await client.query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
       VALUES ($1, $2, 10, 180.00, '2027-03-01') RETURNING item_id`,
      [purchaseId, productId]
    );

    // Create stock batch
    const { rows: [batch] } = await client.query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
       VALUES ($1, $2, 10, 10, 180.00, '2027-03-01') RETURNING batch_id`,
      [pi.item_id, productId]
    );
    batchId = batch.batch_id;

    // Stock movement
    await client.query(
      `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
       VALUES ($1, $2, 'purchase', 10, $3, 'purchase', $4)`,
      [batchId, productId, purchaseId, userId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Pay supplier 800
  await query(
    `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, paid_by)
     VALUES ($1, $2, 800.00, 'cash', $3)`,
    [supplierId, purchaseId, userId]
  );

  // Verify: stock 10, supplier owed 1000
  const { rows: [stock] } = await query(
    'SELECT COALESCE(SUM(quantity_on_hand), 0) AS qty FROM stock_batches WHERE product_id = $1',
    [productId]
  );
  assertEq(stock.qty, 10, 'Stock after purchase');

  const { rows: [sDebt] } = await query('SELECT * FROM v_supplier_debt WHERE supplier_id = $1', [supplierId]);
  assertEq(sDebt.total_debt, 1000, 'Supplier owed after purchase');
}

async function step2_sell() {
  console.log('\n=== STEP 2: Sell 3 crates at 220 (660); retailer pays 300 ===');

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Create sale
    const { rows: [sale] } = await client.query(
      `INSERT INTO sales (retailer_id, sold_by, subtotal, total, delivery_type, status)
       VALUES ($1, $2, 660.00, 660.00, 'pickup', 'pending')
       RETURNING sale_id`,
      [retailerId, userId]
    );
    saleId = sale.sale_id;

    // Add sale item — price from product (220)
    await client.query(
      `INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total)
       VALUES ($1, $2, 3, 220.00, 660.00)`,
      [saleId, productId]
    );

    // Record payment of 300
    await client.query(
      `INSERT INTO payments (sale_id, retailer_id, amount, method, received_by)
       VALUES ($1, $2, 300.00, 'cash', $3)`,
      [saleId, retailerId, userId]
    );

    // Complete sale (FEFO allocation)
    await client.query('SELECT complete_sale($1)', [saleId]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Verify: retailer owes 360, stock 7, COGS 540
  const { rows: [rDebt] } = await query('SELECT * FROM v_retailer_debt WHERE retailer_id = $1', [retailerId]);
  assertEq(rDebt.total_debt, 360, 'Retailer owes after sale');

  const { rows: [stock] } = await query(
    'SELECT COALESCE(SUM(quantity_on_hand), 0) AS qty FROM stock_batches WHERE product_id = $1',
    [productId]
  );
  assertEq(stock.qty, 7, 'Stock after sale');
}

async function step3_retailerPays() {
  console.log('\n=== STEP 3: Retailer pays 360 ===');

  await query(
    `INSERT INTO payments (sale_id, retailer_id, amount, method, received_by)
     VALUES ($1, $2, 360.00, 'cash', $3)`,
    [saleId, retailerId, userId]
  );

  const { rows: [rDebt] } = await query('SELECT * FROM v_retailer_debt WHERE retailer_id = $1', [retailerId]);
  assertEq(rDebt.total_debt, 0, 'Retailer owes 0 after full payment');
}

async function step4_expense() {
  console.log('\n=== STEP 4: Electricity expense 100 ===');

  await query(
    `INSERT INTO expenses (description, amount, category, recorded_by, expense_date)
     VALUES ('Electricity', 100.00, 'utilities', $1, CURRENT_DATE)`,
    [userId]
  );

  const { rows: [exp] } = await query(
    "SELECT COALESCE(SUM(amount), 0) AS total FROM expenses"
  );
  assertEq(exp.total, 100, 'Expenses total');
}

async function step5_damage() {
  console.log('\n=== STEP 5: Approve damage of 1 crate (cost 180) ===');

  // Create damage report
  const { rows: [dmg] } = await query(
    `INSERT INTO damage_reports (batch_id, product_id, quantity, reason, reported_by)
     VALUES ($1, $2, 1, 'Broken crate', $3)
     RETURNING damage_id`,
    [batchId, productId, userId]
  );

  // Approve damage
  await query('SELECT approve_damage($1, $2)', [dmg.damage_id, userId]);

  const { rows: [stock] } = await query(
    'SELECT COALESCE(SUM(quantity_on_hand), 0) AS qty FROM stock_batches WHERE product_id = $1',
    [productId]
  );
  assertEq(stock.qty, 6, 'Stock after damage');
}

async function step6_withdrawal() {
  console.log('\n=== STEP 6: Owner withdrawal 50 ===');

  await query(
    `INSERT INTO owner_withdrawals (amount, reason, withdrawn_by, withdrawal_date)
     VALUES (50.00, 'Personal', $1, CURRENT_DATE)`,
    [userId]
  );
}

async function verifyGoldenMonth() {
  console.log('\n=== VERIFY GOLDEN MONTH ===');

  // Close the month
  const monthStr = new Date().toISOString().slice(0, 8) + '01'; // first of current month
  await query('SELECT close_month($1, $2)', [monthStr, userId]);

  const { rows: [snap] } = await query('SELECT * FROM monthly_snapshots WHERE month = $1', [monthStr]);

  assertEq(snap.revenue, 660, 'Revenue');
  assertEq(snap.cost_of_goods, 540, 'COGS');
  assertEq(snap.gross_profit, 120, 'Gross profit');
  assertEq(snap.expenses, 100, 'Expenses');
  assertEq(snap.damage_loss, 180, 'Damage loss');
  assertEq(snap.net_profit, -160, 'Net profit');
  assertEq(snap.cash_in, 660, 'Cash in');
  assertEq(snap.cash_out, 950, 'Cash out');
  assertEq(snap.cash_flow, -290, 'Cash flow');
  assertEq(snap.inventory_value, 1080, 'Inventory value');

  // Check supplier owed from view
  const { rows: [sDebt] } = await query('SELECT * FROM v_supplier_debt WHERE supplier_id = $1', [supplierId]);
  assertEq(sDebt.total_debt, 1000, 'Supplier owed');

  // Check retailer owed
  const { rows: [rDebt] } = await query('SELECT * FROM v_retailer_debt WHERE retailer_id = $1', [retailerId]);
  assertEq(rDebt.total_debt, 0, 'Retailer owed');

  console.log('\n🎉 ALL GOLDEN MONTH CHECKS PASSED! 🎉');
}

async function run() {
  try {
    await setup();
    await step1_purchase();
    await step2_sell();
    await step3_retailerPays();
    await step4_expense();
    await step5_damage();
    await step6_withdrawal();
    await verifyGoldenMonth();
  } catch (err) {
    console.error('\n✗ Golden month test FAILED:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
