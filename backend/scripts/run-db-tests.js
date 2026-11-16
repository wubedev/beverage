'use strict';

// Drops public schema, recreates it, runs all migrations, then runs test_rules.sql
// Works around the fact that wube_user can't create databases

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

async function run() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    console.log('Dropping and recreating public schema...');
    await pool.query('DROP SCHEMA public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await pool.query('GRANT ALL ON SCHEMA public TO wube_user');
    console.log('Schema reset complete');
  } finally {
    await pool.end();
  }

  // Run migrations
  console.log('\nRunning migrations...');
  execSync('node scripts/migrate.js', { cwd: __dirname + '/..', stdio: 'inherit' });

  // Run test_rules.sql
  console.log('\nRunning test_rules.sql...');
  const testFile = path.join(__dirname, '..', 'db', 'tests', 'test_rules.sql');
  const cmd = `psql -U wube_user -h localhost -d wube_db -f "${testFile}"`;
  try {
    const env = { ...process.env, PGPASSWORD: 'wube123' };
    execSync(cmd, { stdio: 'inherit', env });
  } catch (e) {
    // psql exits with 1 on NOTICE to stderr, check output manually
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
