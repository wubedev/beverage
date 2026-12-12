-- Migration 027: Expiry Notifications Tracking Table
-- Creates a table to track when expiry warning emails have been sent for stock batches.
-- This prevents duplicate notifications and provides an audit trail.

BEGIN;

CREATE TABLE IF NOT EXISTS expiry_notifications (
  notification_id  SERIAL PRIMARY KEY,
  batch_id         INTEGER NOT NULL REFERENCES stock_batches(batch_id) ON DELETE CASCADE,
  product_id       INTEGER NOT NULL REFERENCES products(product_id),
  threshold_days   INTEGER NOT NULL DEFAULT 30,
  sent_at          TIMESTAMPTZ,
  delivery_status  TEXT NOT NULL DEFAULT 'pending'
                   CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  error_message    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate notifications per batch per threshold window
CREATE UNIQUE INDEX IF NOT EXISTS idx_expiry_notifications_batch_threshold
  ON expiry_notifications (batch_id, threshold_days);

COMMENT ON TABLE expiry_notifications IS 'Tracks expiry warning email notifications sent per stock batch.';

INSERT INTO _migrations (name) VALUES ('027_expiry_notifications.sql') ON CONFLICT DO NOTHING;

COMMIT;
