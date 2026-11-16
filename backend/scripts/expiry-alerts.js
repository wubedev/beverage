#!/usr/bin/env node
'use strict';

/**
 * expiry-alerts.js — Run by hand or cron to generate alerts for expiring/expired batches and low stock.
 * Usage: node scripts/expiry-alerts.js
 */

require('dotenv').config();
const { query, pool } = require('../conf/db.config');

async function generateExpiryAlerts() {
  console.log('Checking for expiring batches...');

  // Expired batches
  const { rows: expired } = await query(
    `SELECT sb.batch_id, sb.product_id, p.name AS product_name, sb.quantity_on_hand, sb.expiry_date
     FROM stock_batches sb
     JOIN products p ON p.product_id = sb.product_id
     WHERE sb.quantity_on_hand > 0 AND sb.expiry_date <= CURRENT_DATE`
  );

  for (const b of expired) {
    await query(
      `INSERT INTO alerts (alert_type, entity, entity_id, message)
       VALUES ('expired', 'stock_batches', $1, $2)
       ON CONFLICT DO NOTHING`,
      [b.batch_id, `EXPIRED: ${b.product_name} batch #${b.batch_id} (${b.quantity_on_hand} crates) expired on ${b.expiry_date}`]
    );
  }
  console.log(`  ${expired.length} expired batches`);

  // Expiring within 7 days
  const { rows: expiring } = await query(
    `SELECT sb.batch_id, sb.product_id, p.name AS product_name, sb.quantity_on_hand,
            sb.expiry_date, sb.expiry_date - CURRENT_DATE AS days_left
     FROM stock_batches sb
     JOIN products p ON p.product_id = sb.product_id
     WHERE sb.quantity_on_hand > 0
       AND sb.expiry_date > CURRENT_DATE
       AND sb.expiry_date <= CURRENT_DATE + INTERVAL '7 days'`
  );

  for (const b of expiring) {
    await query(
      `INSERT INTO alerts (alert_type, entity, entity_id, message)
       VALUES ('expiring', 'stock_batches', $1, $2)
       ON CONFLICT DO NOTHING`,
      [b.batch_id, `EXPIRING: ${b.product_name} batch #${b.batch_id} (${b.quantity_on_hand} crates) expires in ${b.days_left} days`]
    );
  }
  console.log(`  ${expiring.length} batches expiring within 7 days`);

  // Low stock
  const { rows: low } = await query('SELECT * FROM v_low_stock');
  for (const p of low) {
    await query(
      `INSERT INTO alerts (alert_type, entity, entity_id, message)
       VALUES ('low_stock', 'products', $1, $2)
       ON CONFLICT DO NOTHING`,
      [p.product_id, `LOW STOCK: ${p.product_name} ${p.size} has ${p.total_on_hand} crates (reorder level: ${p.reorder_level})`]
    );
  }
  console.log(`  ${low.length} low stock products`);

  // Release expired reservations
  const { rows: [{ release_expired_reservations: released }] } = await query(
    'SELECT release_expired_reservations()'
  );
  if (released > 0) console.log(`  Released ${released} expired reservations`);

  console.log('Done.');
}

generateExpiryAlerts()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Error:', err.message);
    pool.end();
    process.exit(1);
  });
