'use strict';
/**
 * Expiry Notifications Job
 * -----------------------
 * Checks for stock batches expiring within EXPIRY_WARNING_DAYS (default 30).
 * Records notification intent in expiry_notifications table.
 * If SMTP is configured, sends an email to EXPIRY_ALERT_EMAIL.
 * If SMTP is NOT configured, records the intent as 'failed' with error_message
 * "SMTP not configured" — does NOT fake a sent email.
 *
 * Run daily via cron:
 *   node backend/jobs/expiryNotifications.js
 * or schedule with:
 *   0 7 * * * node /path/to/wube/backend/jobs/expiryNotifications.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { pool } = require('../conf/db.config');

const THRESHOLD_DAYS = parseInt(process.env.EXPIRY_WARNING_DAYS || '30', 10);
const ALERT_EMAIL = process.env.EXPIRY_ALERT_EMAIL || 'wubedev21@gmail.com';

async function runExpiryNotifications() {
  console.log(`[ExpiryJob] Starting. Threshold: ${THRESHOLD_DAYS} days. Alert email: ${ALERT_EMAIL}`);

  // 1. Find batches expiring within threshold that haven't been successfully notified
  const { rows: batches } = await pool.query(`
    SELECT
      sb.batch_id,
      sb.product_id,
      p.name        AS product_name,
      p.size,
      p.container,
      c.name        AS category_name,
      c.category_unit AS unit,
      b.name        AS brand_name,
      sb.quantity_on_hand,
      sb.stock_unit,
      sb.expiry_date,
      (sb.expiry_date - CURRENT_DATE)::integer AS days_until_expiry,
      s.name        AS supplier_name,
      s.phone       AS supplier_phone,
      'PO-' || pu.purchase_id::text AS purchase_reference
    FROM stock_batches sb
    JOIN products p   ON p.product_id  = sb.product_id
    JOIN categories c ON c.category_id = p.category_id
    JOIN brands b     ON b.brand_id    = p.brand_id
    LEFT JOIN purchase_items pi ON pi.item_id    = sb.purchase_item_id
    LEFT JOIN purchases pu      ON pu.purchase_id = pi.purchase_id
    LEFT JOIN suppliers s       ON s.supplier_id  = pu.supplier_id
    WHERE sb.quantity_on_hand > 0
      AND sb.expiry_date <= CURRENT_DATE + ($1 || ' days')::interval
      AND NOT EXISTS (
        SELECT 1 FROM expiry_notifications en
        WHERE en.batch_id        = sb.batch_id
          AND en.threshold_days  = $1
          AND en.delivery_status = 'sent'
      )
    ORDER BY sb.expiry_date ASC
  `, [THRESHOLD_DAYS]);

  if (batches.length === 0) {
    console.log('[ExpiryJob] No batches needing notification. Done.');
    await pool.end();
    return;
  }

  console.log(`[ExpiryJob] Found ${batches.length} batch(es) needing notification.`);

  const smtpHost = process.env.SMTP_HOST;
  let transporter = null;
  if (smtpHost) {
    try {
      const nodemailer = require('nodemailer');
      transporter = nodemailer.createTransport({
        host: smtpHost,
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      console.log(`[ExpiryJob] SMTP configured via ${smtpHost}.`);
    } catch (e) {
      console.warn(`[ExpiryJob] Failed to create nodemailer transporter: ${e.message}`);
      transporter = null;
    }
  } else {
    console.warn('[ExpiryJob] SMTP_HOST not set. Emails will not be sent. Configure SMTP in backend/.env to enable.');
  }

  for (const batch of batches) {
    // 2. Upsert notification record as 'pending'
    let notifId;
    try {
      const { rows: notifRows } = await pool.query(`
        INSERT INTO expiry_notifications (batch_id, product_id, threshold_days, delivery_status)
        VALUES ($1, $2, $3, 'pending')
        ON CONFLICT (batch_id, threshold_days) DO UPDATE
          SET delivery_status = 'pending', sent_at = NULL, error_message = NULL
        RETURNING notification_id
      `, [batch.batch_id, batch.product_id, THRESHOLD_DAYS]);
      notifId = notifRows[0].notification_id;
    } catch (dbErr) {
      console.error(`[ExpiryJob] DB error upserting notification for batch ${batch.batch_id}:`, dbErr.message);
      continue;
    }

    const isExpired = batch.days_until_expiry < 0;
    const subject = isExpired
      ? `🚨 EXPIRED: ${batch.product_name} batch #${batch.batch_id} has expired`
      : `⚠️ Expiry Alert: ${batch.product_name} expires in ${batch.days_until_expiry} days`;

    const textBody = [
      'WUBE BEVERAGE — EXPIRY WARNING',
      '',
      `Product:          ${batch.product_name} ${batch.size || ''} ${batch.container || ''}`.trim(),
      `Category:         ${batch.category_name}`,
      `Brand:            ${batch.brand_name}`,
      `Batch ID:         #${batch.batch_id}`,
      `Remaining Qty:    ${batch.quantity_on_hand} ${batch.stock_unit}`,
      `Expiry Date:      ${batch.expiry_date}`,
      `Days Remaining:   ${isExpired ? 'EXPIRED ' + Math.abs(batch.days_until_expiry) + ' days ago' : batch.days_until_expiry}`,
      `Supplier:         ${batch.supplier_name || 'N/A'}`,
      `Supplier Phone:   ${batch.supplier_phone || 'N/A'}`,
      `Purchase Ref:     ${batch.purchase_reference || 'N/A'}`,
      '',
      'Please take immediate action to clear or dispose of this stock.',
    ].join('\n');

    // 3. Try to send email
    if (!transporter) {
      await pool.query(
        `UPDATE expiry_notifications
            SET delivery_status = 'failed',
                error_message   = 'SMTP not configured',
                sent_at         = NOW()
          WHERE notification_id = $1`,
        [notifId]
      );
      console.warn(`[ExpiryJob] [Batch #${batch.batch_id}] SMTP not configured. Notification recorded as failed.`);
      continue;
    }

    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || 'noreply@wubebeverage.com',
        to: ALERT_EMAIL,
        subject,
        text: textBody,
      });
      await pool.query(
        `UPDATE expiry_notifications
            SET delivery_status = 'sent', sent_at = NOW(), error_message = NULL
          WHERE notification_id = $1`,
        [notifId]
      );
      console.log(`[ExpiryJob] ✓ Sent alert for batch #${batch.batch_id} (${batch.product_name})`);
    } catch (mailErr) {
      await pool.query(
        `UPDATE expiry_notifications
            SET delivery_status = 'failed', error_message = $2, sent_at = NOW()
          WHERE notification_id = $1`,
        [notifId, mailErr.message]
      );
      console.error(`[ExpiryJob] ✗ Failed to send for batch #${batch.batch_id}:`, mailErr.message);
    }
  }

  await pool.end();
  console.log('[ExpiryJob] Done.');
}

runExpiryNotifications().catch(err => {
  console.error('[ExpiryJob] Fatal error:', err);
  process.exit(1);
});
