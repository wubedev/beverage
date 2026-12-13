'use strict';

/**
 * migrate.js — Runs canonical SQL migration files from db/migrations_final in order.
 *
 * Safety & Compatibility:
 *   - Uses canonical `backend/db/migrations_final` and verifies SHA-256 checksums
 *     against `docs/migrations_final_manifest.json`.
 *   - Supports `DATABASE_SSL=true` for Supabase / cloud PostgreSQL.
 *   - Enforces explicit session approval flags:
 *       ALLOW_MIGRATION=true            (required for guarded migrations 033+)
 *       ALLOW_SUPABASE_MIGRATION=true   (required if target DB is `postgres`)
 *       ALLOW_PROD_MIGRATION=true       (required if target DB is `wube_db`)
 *   - Unconditionally blocks `template0`, `template1`, `beverage_db`,
 *     `beverage_test`, and `wube_db_test` (use disposable DBs for tests).
 *
 * Usage:
 *   ALLOW_MIGRATION=true node scripts/migrate.js
 *   ALLOW_MIGRATION=true ALLOW_SUPABASE_MIGRATION=true DATABASE_SSL=true node scripts/migrate.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const isTest = process.env.NODE_ENV === 'test';
const connectionString = isTest
  ? process.env.DATABASE_URL_TEST
  : process.env.DATABASE_URL;

if (!connectionString) {
  console.error(`Missing ${isTest ? 'DATABASE_URL_TEST' : 'DATABASE_URL'}`);
  process.exit(1);
}

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations_final');
const MANIFEST_PATH = path.join(__dirname, '..', '..', 'docs', 'migrations_final_manifest.json');
const BLOCKED_DBS = new Set(['template0', 'template1', 'beverage_db', 'beverage_test', 'wube_db_test']);

function computeSha256(contentBuffer) {
  return crypto.createHash('sha256').update(contentBuffer).digest('hex');
}

function loadManifestChecksums() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return null;
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const map = new Map();
  for (const entry of manifest.files || []) {
    map.set(entry.file, entry.sha256);
  }
  return map;
}

async function migrate() {
  const allowMigration = process.env.ALLOW_MIGRATION === 'true';
  const allowSupabase = process.env.ALLOW_SUPABASE_MIGRATION === 'true';
  const allowProd = process.env.ALLOW_PROD_MIGRATION === 'true';

  if (!allowMigration) {
    throw new Error('Refusing to run migrations without explicit ALLOW_MIGRATION=true');
  }

  const pool = new Pool({
    connectionString,
    ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    const { rows: [identity] } = await pool.query('SELECT current_database() AS db, current_user AS usr');
    const targetDb = identity?.db;
    console.log(`Target database verified: ${targetDb} (user=${identity?.usr})`);

    if (!targetDb || BLOCKED_DBS.has(targetDb)) {
      throw new Error(`Migration blocked on protected or non-target database: ${targetDb}`);
    }
    if (targetDb === 'postgres' && !allowSupabase) {
      throw new Error('Migration blocked on database postgres without explicit ALLOW_SUPABASE_MIGRATION=true');
    }
    if (targetDb === 'wube_db' && !allowProd) {
      throw new Error('Production migration refused on wube_db without explicit ALLOW_PROD_MIGRATION=true');
    }

    if (!fs.existsSync(MIGRATIONS_DIR)) {
      throw new Error(`Canonical migrations directory not found: ${MIGRATIONS_DIR}`);
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    if (files.length === 0) {
      console.log('No migration files found.');
      return;
    }

    const checksumMap = loadManifestChecksums();
    if (checksumMap) {
      for (const file of files) {
        const expected = checksumMap.get(file);
        if (!expected) {
          throw new Error(`Migration ${file} is missing from docs/migrations_final_manifest.json`);
        }
        const actual = computeSha256(fs.readFileSync(path.join(MIGRATIONS_DIR, file)));
        if (actual !== expected) {
          throw new Error(`Checksum mismatch for ${file}: expected ${expected}, got ${actual}`);
        }
      }
      console.log(`Verified SHA-256 checksums for all ${files.length} canonical migrations.`);
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    const { rows: applied } = await pool.query('SELECT name FROM _migrations ORDER BY name');
    const appliedSet = new Set(applied.map((r) => r.name));

    const client = await pool.connect();
    let count = 0;
    try {
      // Session GUCs (not transaction-local) so scripts managing their own BEGIN/COMMIT see them.
      await client.query("SELECT set_config('app.allow_migration', 'true', false)");
      if (allowSupabase) {
        await client.query("SELECT set_config('app.allow_supabase_migration', 'true', false)");
      }
      if (allowProd) {
        await client.query("SELECT set_config('app.allow_prod_migration', 'true', false)");
      }

      for (const file of files) {
        if (appliedSet.has(file)) {
          continue;
        }

        const filePath = path.join(MIGRATIONS_DIR, file);
        const sql = fs.readFileSync(filePath, 'utf8');

        console.log(`Applying: ${file}`);
        try {
          await client.query(sql);
          await client.query(
            'INSERT INTO _migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
            [file]
          );
          count++;
          console.log(`  ✓ ${file}`);
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          console.error(`  ✗ ${file}: ${err.message}`);
          process.exit(1);
        }
      }
    } finally {
      client.release();
    }

    console.log(
      count > 0
        ? `\nApplied ${count} migration(s).`
        : 'All migrations already applied.'
    );
  } finally {
    await pool.end();
  }
}

migrate().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
