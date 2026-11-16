#!/usr/bin/env node
'use strict';

/**
 * seed-demo.js — Populate test database with demo data.
 * ONLY runs on wube_db_test or when NODE_ENV=test.
 *
 * Usage: NODE_ENV=test node scripts/seed-demo.js
 */

require('dotenv').config();

const dbName = process.env.DATABASE_URL || '';
if (!dbName.includes('wube_db_test') && process.env.NODE_ENV !== 'test') {
  console.error('ERROR: seed-demo.js only runs on wube_db_test (NODE_ENV=test).');
  console.error('Set NODE_ENV=test or use DATABASE_URL pointing to wube_db_test.');
  process.exit(1);
}

const { pool, query } = require('../conf/db.config');
const bcrypt = require('bcrypt');

async function seed() {
  console.log('Seeding demo data...');

  const hash = await bcrypt.hash('password1', 12);

  // Users
  const users = [
    ['admin', 'admin@wube.com', 'Wube Admin', 'admin', '0911000000'],
    ['manager1', 'manager@wube.com', 'Abebe Manager', 'manager', '0911000001'],
    ['cashier1', 'cashier@wube.com', 'Sara Cashier', 'staff', '0911000002'],
    ['driver1', 'driver@wube.com', 'Kebede Driver', 'driver', '0911000003'],
    ['retailer1', 'retailer@wube.com', 'Almaz Retailer', 'retailer', '0911000004'],
  ];

  const userIds = {};
  for (const [username, email, full_name, role, phone] of users) {
    const { rows } = await query(
      `INSERT INTO users (username, email, password, full_name, role, phone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (email) DO UPDATE SET username = $1
       RETURNING user_id`,
      [username, email, hash, full_name, role, phone]
    );
    userIds[role] = rows[0].user_id;
  }
  console.log('  Users created');

  // Categories
  const cats = ['Water', 'Soft Drinks', 'Juice'];
  const catIds = {};
  for (const name of cats) {
    const { rows } = await query(
      "INSERT INTO categories (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = $1 RETURNING category_id",
      [name]
    );
    catIds[name] = rows[0].category_id;
  }

  // Brands
  const brands = ['Eden', 'Coca-Cola', 'Pepsi', 'Rani'];
  const brandIds = {};
  for (const name of brands) {
    const { rows } = await query(
      "INSERT INTO brands (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = $1 RETURNING brand_id",
      [name]
    );
    brandIds[name] = rows[0].brand_id;
  }

  // Products
  const products = [
    [catIds['Water'], brandIds['Eden'], 'Eden Water', '0.5L', 'pet', 220],
    [catIds['Water'], brandIds['Eden'], 'Eden Water', '1L', 'pet', 280],
    [catIds['Soft Drinks'], brandIds['Coca-Cola'], 'Coca-Cola', '300ml', 'glass', 300],
    [catIds['Soft Drinks'], brandIds['Pepsi'], 'Pepsi', '300ml', 'glass', 280],
    [catIds['Juice'], brandIds['Rani'], 'Rani Orange', '1L', 'pet', 350],
  ];

  const prodIds = [];
  for (const [cid, bid, name, size, container, price] of products) {
    const { rows } = await query(
      `INSERT INTO products (category_id, brand_id, name, size, container, unit_price)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (brand_id, name, size, container) DO UPDATE SET unit_price = $6
       RETURNING product_id`,
      [cid, bid, name, size, container, price]
    );
    prodIds.push(rows[0].product_id);
  }
  console.log('  Catalogue created');

  // Suppliers
  const { rows: [sup1] } = await query(
    "INSERT INTO suppliers (name, phone) VALUES ('Eden Distributor', '0911100001') ON CONFLICT (name) DO UPDATE SET name = 'Eden Distributor' RETURNING supplier_id"
  );
  const { rows: [sup2] } = await query(
    "INSERT INTO suppliers (name, phone) VALUES ('Coca-Cola Ethiopia', '0911100002') ON CONFLICT (name) DO UPDATE SET name = 'Coca-Cola Ethiopia' RETURNING supplier_id"
  );

  // Delivery rates
  for (const cid of Object.values(catIds)) {
    await query(
      `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate)
       VALUES ($1, 'city', 50, 5)
       ON CONFLICT (category_id, zone) DO NOTHING`,
      [cid]
    );
    await query(
      `INSERT INTO delivery_rates (category_id, zone, fee_per_order, fee_per_crate)
       VALUES ($1, 'suburb', 100, 10)
       ON CONFLICT (category_id, zone) DO NOTHING`,
      [cid]
    );
  }

  // Retailers
  const { rows: [ret1] } = await query(
    `INSERT INTO retailers (business_name, phone, is_approved, credit_limit, approved_by, approved_at, user_id)
     VALUES ('Habesha Shop', '0922000001', true, 5000, $1, NOW(), $2)
     ON CONFLICT (phone) DO UPDATE SET business_name = 'Habesha Shop'
     RETURNING retailer_id`,
    [userIds.admin, userIds.retailer]
  );

  await query(
    `INSERT INTO retailers (business_name, phone, is_approved, credit_limit, approved_by, approved_at)
     VALUES ('Walk-in Customer', 'WALK-IN', true, 0, $1, NOW())
     ON CONFLICT (phone) DO NOTHING`,
    [userIds.admin]
  );
  console.log('  Retailers created');

  // Purchases and stock
  for (let i = 0; i < prodIds.length; i++) {
    const cost = [180, 220, 240, 220, 280][i];
    const qty = 20;
    const total = cost * qty;

    const { rows: [purchase] } = await query(
      `INSERT INTO purchases (supplier_id, purchased_by, total_cost) VALUES ($1, $2, $3) RETURNING purchase_id`,
      [i < 2 ? sup1.supplier_id : sup2.supplier_id, userIds.admin, total]
    );

    const { rows: [pi] } = await query(
      `INSERT INTO purchase_items (purchase_id, product_id, quantity, unit_cost, expiry_date)
       VALUES ($1, $2, $3, $4, $5) RETURNING item_id`,
      [purchase.purchase_id, prodIds[i], qty, cost, '2027-06-01']
    );

    const { rows: [batch] } = await query(
      `INSERT INTO stock_batches (purchase_item_id, product_id, quantity_received, quantity_on_hand, unit_cost, expiry_date)
       VALUES ($1, $2, $3, $3, $4, $5) RETURNING batch_id`,
      [pi.item_id, prodIds[i], qty, cost, '2027-06-01']
    );

    await query(
      `INSERT INTO stock_movements (batch_id, product_id, movement_type, quantity, reference_id, reference_type, created_by)
       VALUES ($1, $2, 'purchase', $3, $4, 'purchase', $5)`,
      [batch.batch_id, prodIds[i], qty, purchase.purchase_id, userIds.admin]
    );

    // Pay supplier
    await query(
      `INSERT INTO supplier_payments (supplier_id, purchase_id, amount, method, paid_by)
       VALUES ($1, $2, $3, 'cash', $4)`,
      [i < 2 ? sup1.supplier_id : sup2.supplier_id, purchase.purchase_id, total * 0.5, userIds.admin]
    );
  }
  console.log('  Purchases and stock created');

  console.log('\nDemo data seeded successfully!');
  console.log('Admin login: admin@wube.com / password1');
}

seed()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Seed error:', err.message);
    pool.end();
    process.exit(1);
  });
