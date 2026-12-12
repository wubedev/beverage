BEGIN;

CREATE TABLE IF NOT EXISTS _migrations (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  applied_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration 001: Users table, audit log, and app settings
-- Phase 1: Auth

-- Users
CREATE TABLE users (
  user_id       SERIAL PRIMARY KEY,
  username      TEXT UNIQUE NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  password      TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'staff', 'retailer', 'driver')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  phone         TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX idx_users_email ON users (email);
CREATE INDEX idx_users_role ON users (role);

-- Audit log (append-only)
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER REFERENCES users(user_id),
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   INTEGER,
  details     JSONB,
  ip_address  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_log_entity ON audit_log (entity, entity_id);
CREATE INDEX idx_audit_log_user ON audit_log (user_id);
CREATE INDEX idx_audit_log_created ON audit_log (created_at);

-- Prevent UPDATE and DELETE on audit_log
CREATE OR REPLACE FUNCTION fn_audit_log_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_log rows cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_log_no_update
  BEFORE UPDATE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION fn_audit_log_immutable();

CREATE TRIGGER trg_audit_log_no_delete
  BEFORE DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION fn_audit_log_immutable();

-- App settings (key-value store for system config)
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at on app_settings
CREATE OR REPLACE FUNCTION fn_update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_app_settings_updated
  BEFORE UPDATE ON app_settings
  FOR EACH ROW EXECUTE FUNCTION fn_update_timestamp();

-- Prevent the last admin from being demoted or deactivated
CREATE OR REPLACE FUNCTION fn_protect_last_admin()
RETURNS TRIGGER AS $$
DECLARE
  admin_count INTEGER;
BEGIN
  IF OLD.role = 'admin' AND (NEW.role != 'admin' OR NEW.is_active = false) THEN
    SELECT COUNT(*) INTO admin_count
    FROM users
    WHERE role = 'admin' AND is_active = true AND user_id != OLD.user_id;

    IF admin_count = 0 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last active admin';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_last_admin
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION fn_protect_last_admin();

INSERT INTO _migrations (name) VALUES ('001_users_and_audit.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
