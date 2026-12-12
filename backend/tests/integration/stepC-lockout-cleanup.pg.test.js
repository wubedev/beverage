'use strict';

const path = require('path');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');

const dbConfig = require('../../conf/db.config');
const authService = require('../../services/auth.service');
const { runCleanupOnce } = require('../../jobs/reservationCleanup');
const { assertDisposableDatabase } = require('../helpers/testDbGuard');

describe('Step C PostgreSQL Integration — Login Lockout & Confirmed Order Cleanup Safety', () => {
  const createdSaleIds = [];
  let tempUserId = null;
  let tempUserEmail = null;
  let tempRetailerId = null;
  let tempProductId = null;
  let tempProductUnit = 'Crate';

  before(async () => {
    await assertDisposableDatabase(dbConfig, { context: 'stepC-lockout-cleanup.pg.test.js' });

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    tempUserEmail = `stepc_lock_${suffix}@test.local`;
    const hash = await bcrypt.hash('StepCPass#2026', 10);

    const { rows: [u] } = await dbConfig.query(
      `INSERT INTO users (username, email, password, full_name, role, phone, is_active, email_verified)
       VALUES ($1, $2, $3, 'StepC Lock User', 'retailer', $4, true, true)
       RETURNING user_id`,
      [`stepc_lock_${suffix}`, tempUserEmail, hash, `0999${String(Date.now()).slice(-6)}`]
    );
    tempUserId = u.user_id;

    const { rows: [ret] } = await dbConfig.query(
      `INSERT INTO retailers (user_id, business_name, phone, is_active, is_approved)
       VALUES ($1, 'StepC Test Retailer', $2, true, true)
       RETURNING retailer_id`,
      [tempUserId, `0998${String(Date.now()).slice(-6)}`]
    );
    tempRetailerId = ret.retailer_id;

    const { rows: [prod] } = await dbConfig.query(
      `SELECT p.product_id, COALESCE(c.category_unit, 'Crate') AS unit
       FROM products p LEFT JOIN categories c ON c.category_id = p.category_id
       WHERE p.is_active = true LIMIT 1`
    );
    assert.ok(prod, 'Need an active product for cleanup test');
    tempProductId = prod.product_id;
    tempProductUnit = prod.unit;
  });

  after(async () => {
    if (createdSaleIds.length > 0) {
      await dbConfig.query('DELETE FROM stock_reservations WHERE sale_id = ANY($1::int[])', [createdSaleIds]).catch(() => {});
      await dbConfig.query('DELETE FROM deliveries WHERE sale_id = ANY($1::int[])', [createdSaleIds]).catch(() => {});
      await dbConfig.query('DELETE FROM sales WHERE sale_id = ANY($1::int[])', [createdSaleIds]).catch(async () => {
        await dbConfig.query("UPDATE sales SET status = 'voided' WHERE sale_id = ANY($1::int[])", [createdSaleIds]).catch(() => {});
      });
    }
    if (tempUserId) {
      await dbConfig.query('UPDATE users SET is_active = false, failed_login_attempts = 0, locked_until = NULL WHERE user_id = $1', [tempUserId]).catch(() => {});
    }
    await dbConfig.pool.end();
  });

  test('PG C1: Real PostgreSQL 5-failure lockout (15m), rejection of valid password while locked, and reset on success', async () => {
    for (let i = 1; i <= 4; i++) {
      await assert.rejects(
        () => authService.login(tempUserEmail, 'WrongPassword99'),
        (err) => err.status === 401
      );
    }
    await assert.rejects(
      () => authService.login(tempUserEmail, 'WrongPassword99'),
      (err) => err.status === 423 && err.code === 'ACCOUNT_LOCKED'
    );

    const { rows: [lockedRow] } = await dbConfig.query(
      'SELECT failed_login_attempts, locked_until FROM users WHERE user_id = $1',
      [tempUserId]
    );
    assert.equal(lockedRow.failed_login_attempts, 5);
    assert.ok(new Date(lockedRow.locked_until).getTime() > Date.now() + 14 * 60000);

    await assert.rejects(
      () => authService.login(tempUserEmail, 'StepCPass#2026'),
      (err) => err.status === 423 && err.code === 'ACCOUNT_LOCKED'
    );

    // Expire lockout in DB and verify login succeeds and clears counters
    await dbConfig.query("UPDATE users SET locked_until = NOW() - INTERVAL '1 minute' WHERE user_id = $1", [tempUserId]);
    const ok = await authService.login(tempUserEmail, 'StepCPass#2026');
    assert.ok(ok.token);

    const { rows: [clearedRow] } = await dbConfig.query(
      'SELECT failed_login_attempts, last_failed_login_at, locked_until FROM users WHERE user_id = $1',
      [tempUserId]
    );
    assert.equal(clearedRow.failed_login_attempts, 0);
    assert.equal(clearedRow.last_failed_login_at, null);
    assert.equal(clearedRow.locked_until, null);
  });

  test('PG C2: runCleanupOnce never voids confirmed orders, active deliveries, or confirmed/converted reservations, but cleans true abandoned orders', async () => {
    const mkOldOrder = async ({ deliveryStatus = null, resStatus = 'active', isConfirmed = false, detailsConfirmed = false }) => {
      const { rows: [s] } = await dbConfig.query(
        `INSERT INTO sales (
           retailer_id, sold_by, customer_user_id, subtotal, delivery_fee, total,
           delivery_type, payment_status, status, is_online, delivery_details_confirmed, created_at
         )
         VALUES ($1, $2, $2, 100.00, 0.00, 100.00, 'pickup', 'unpaid', 'pending', true, $3, NOW() - INTERVAL '10 minutes')
         RETURNING sale_id`,
        [tempRetailerId, tempUserId, detailsConfirmed]
      );
      createdSaleIds.push(s.sale_id);

      if (deliveryStatus) {
        await dbConfig.query(
          `INSERT INTO deliveries (sale_id, status, delivery_details_confirmed) VALUES ($1, $2, $3)`,
          [s.sale_id, deliveryStatus, detailsConfirmed]
        );
      }

      if (resStatus) {
        await dbConfig.query(
          `INSERT INTO stock_reservations (sale_id, product_id, user_id, retailer_id, quantity, unit, status, is_confirmed, expires_at)
           VALUES ($1, $2, $3, $4, 1, $5, $6, $7, NOW() - INTERVAL '5 minutes')`,
          [s.sale_id, tempProductId, tempUserId, tempRetailerId, tempProductUnit, resStatus, isConfirmed]
        );
      }
      return s.sale_id;
    };

    const confirmedOrderSale = await mkOldOrder({ deliveryStatus: 'confirmed', resStatus: 'active', isConfirmed: false });
    const processingOrderSale = await mkOldOrder({ deliveryStatus: 'processing', resStatus: 'active', isConfirmed: false });
    const assignedOrderSale = await mkOldOrder({ deliveryStatus: 'assigned', resStatus: 'active', isConfirmed: false });
    const confirmedResSale = await mkOldOrder({ deliveryStatus: 'pending', resStatus: 'active', isConfirmed: true });
    const convertedResSale = await mkOldOrder({ deliveryStatus: 'pending', resStatus: 'converted', isConfirmed: false });
    const abandonedSale = await mkOldOrder({ deliveryStatus: 'pending', resStatus: 'active', isConfirmed: false, detailsConfirmed: true });

    await runCleanupOnce();

    const { rows: saleRows } = await dbConfig.query(
      'SELECT sale_id, status FROM sales WHERE sale_id = ANY($1::int[]) ORDER BY sale_id',
      [createdSaleIds]
    );
    const statusBySale = new Map(saleRows.map((r) => [r.sale_id, r.status]));
    assert.equal(statusBySale.get(confirmedOrderSale), 'pending', 'Confirmed delivery order must stay pending (not voided)');
    assert.equal(statusBySale.get(processingOrderSale), 'pending', 'Processing delivery order must stay pending (not voided)');
    assert.equal(statusBySale.get(assignedOrderSale), 'pending', 'Assigned delivery order must stay pending (not voided)');
    assert.equal(statusBySale.get(confirmedResSale), 'pending', 'Order with confirmed reservation must stay pending');
    assert.equal(statusBySale.get(convertedResSale), 'pending', 'Order with converted reservation must stay pending');
    assert.equal(statusBySale.get(abandonedSale), 'voided', 'Genuinely abandoned expired unconfirmed unpaid order must be voided');

    const { rows: resRows } = await dbConfig.query(
      'SELECT sale_id, status FROM stock_reservations WHERE sale_id = ANY($1::int[])',
      [createdSaleIds]
    );
    const resBySale = new Map(resRows.map((r) => [r.sale_id, r.status]));
    assert.equal(resBySale.get(confirmedOrderSale), 'active', 'Confirmed delivery reservation must stay active');
    assert.equal(resBySale.get(confirmedResSale), 'active', 'Confirmed reservation must stay active');
    assert.equal(resBySale.get(convertedResSale), 'converted', 'Converted reservation must stay converted');
    assert.equal(resBySale.get(abandonedSale), 'expired', 'Abandoned reservation must be marked expired');
  });
});
