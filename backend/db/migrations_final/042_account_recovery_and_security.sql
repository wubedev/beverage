-- Migration 042 (PREPARED - DO NOT APPLY DIRECTLY TO wube_db WITHOUT CUTOVER APPROVAL)
-- Purpose: Support verified recovery emails, single-use hashed password-reset/verification tokens,
--          per-account temporary failed-login throttling, and account deactivation audit metadata.

DO $$
BEGIN
  IF current_database() IN ('template0', 'template1', 'beverage_db', 'beverage_test', 'wube_db_test') THEN
    RAISE EXCEPTION 'Migration blocked on protected or non-target database: %', current_database();
  END IF;
  IF current_database() = 'postgres'
     AND COALESCE(current_setting('app.allow_supabase_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Migration blocked on protected database postgres without explicit app.allow_supabase_migration=true';
  END IF;
  IF COALESCE(current_setting('app.allow_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Migration requires explicit session approval (SET app.allow_migration = ''true'') on database: %', current_database();
  END IF;
  IF current_database() = 'wube_db'
     AND COALESCE(current_setting('app.allow_prod_migration', true), '') <> 'true' THEN
    RAISE EXCEPTION 'Production migration refused on wube_db without explicit app.allow_prod_migration=true';
  END IF;
  IF to_regclass('public.users') IS NULL OR to_regclass('public.sales') IS NULL THEN
    RAISE EXCEPTION 'Target database % lacks prerequisite core tables (users/sales)', current_database();
  END IF;
END $$;
BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_failed_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivated_by INTEGER REFERENCES users(user_id),
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivation_reason TEXT;

-- Enforce case-insensitive email uniqueness for recovery safety
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_lower_email
  ON users (LOWER(TRIM(email)));

-- Single-use, time-bounded security tokens (SHA-256 hash stored; raw token NEVER stored)
CREATE TABLE IF NOT EXISTS account_security_tokens (
  token_id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  token_type TEXT NOT NULL CHECK (token_type IN ('password_reset', 'email_verification')),
  token_hash TEXT NOT NULL UNIQUE,
  target_email TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  requested_ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_security_tokens_user_type
  ON account_security_tokens (user_id, token_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_account_security_tokens_expires
  ON account_security_tokens (expires_at)
  WHERE used_at IS NULL;

INSERT INTO _migrations (name) VALUES ('042_account_recovery_and_security.sql') ON CONFLICT (name) DO NOTHING;

COMMIT;
