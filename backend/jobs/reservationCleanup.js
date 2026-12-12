'use strict';

const db = require('../conf/db.config');
const {
  expireStaleReservations,
  getProtectionSchemaFlags,
  buildUnvoidableOrderGuardSql,
} = require('../services/stockAvailability.service');

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
let timer = null;

async function runCleanupOnce() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    // Expire overdue unconfirmed reservations, then clean only genuinely abandoned pending unpaid orders
    const res = await expireStaleReservations(client, null);
    const schemaFlags = await getProtectionSchemaFlags(client);
    const unvoidableGuard = buildUnvoidableOrderGuardSql('s', schemaFlags);
    const orphanRes = await client.query(
      `UPDATE sales s
       SET status = 'voided',
           void_reason = COALESCE(s.void_reason, 'Online payment expired'),
           voided_at = COALESCE(s.voided_at, NOW())
       WHERE s.is_online = true
         AND s.status = 'pending'
         AND s.payment_status = 'unpaid'
         AND s.created_at < NOW() - INTERVAL '1 minute'
         AND ${unvoidableGuard}
       RETURNING s.sale_id`
    );
    if (orphanRes.rowCount > 0) {
      await client.query(
        `UPDATE chapa_transactions
         SET status = 'expired'
         WHERE sale_id = ANY($1::int[]) AND status = 'pending'`,
        [orphanRes.rows.map((r) => r.sale_id)]
      );
    }
    await client.query('COMMIT');
    return {
      expiredReservationsCount: res.expiredReservationsCount,
      voidedSalesCount: res.voidedSalesCount + orphanRes.rowCount,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function startReservationCleanupJob() {
  if (timer) return timer;
  timer = setInterval(() => {
    runCleanupOnce().catch((err) => {
      console.error('[ReservationCleanup] error:', err.message);
    });
  }, CLEANUP_INTERVAL_MS);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}

function stopReservationCleanupJob() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = {
  runCleanupOnce,
  startReservationCleanupJob,
  stopReservationCleanupJob,
};
