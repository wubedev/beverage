'use strict';

/**
 * migrate.js — Runs numbered .sql migration files in order.
 *
 * Usage:
 *   node scripts/migrate.js           # runs on DATABASE_URL
 *   NODE_ENV=test node scripts/migrate.js  # runs on DATABASE_URL_TEST
 *
 * Tracks applied migrations in a `_migrations` table.
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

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

const MIGRATIONS_DIR = path.join(__dirname, '..', 'db', 'migrations');

async function migrate() {
  const pool = new Pool({ connectionString });

  try {
    // Create migrations tracking table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Get already applied migrations
    const { rows: applied } = await pool.query(
      'SELECT name FROM _migrations ORDER BY name'
    );
    const appliedSet = new Set(applied.map((r) => r.name));

    // Read migration files
    let files = [];
    if (fs.existsSync(MIGRATIONS_DIR)) {
      files = fs
        .readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.sql'))
        .sort();
    }

    if (files.length === 0) {
      console.log('No migration files found.');
      return;
    }

    let count = 0;
    for (const file of files) {
      if (appliedSet.has(file)) {
        continue;
      }

      const filePath = path.join(MIGRATIONS_DIR, file);
      const sql = fs.readFileSync(filePath, 'utf8');

      console.log(`Applying: ${file}`);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        count++;
        console.log(`  ✓ ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`  ✗ ${file}: ${err.message}`);
        process.exit(1);
      } finally {
        client.release();
      }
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
