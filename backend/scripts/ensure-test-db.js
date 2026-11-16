'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { Pool } = require('pg');

async function ensureTestDb() {
  // Connect to wube_db to check if wube_db_test exists
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query(
      "SELECT 1 FROM pg_database WHERE datname = 'wube_db_test'"
    );
    if (rows.length === 0) {
      console.log('wube_db_test does not exist, attempting to create...');
      try {
        await pool.query('CREATE DATABASE wube_db_test');
        console.log('Created wube_db_test');
      } catch (err) {
        console.error('Cannot create wube_db_test:', err.message);
        console.log('Please ask a superuser to run: CREATE DATABASE wube_db_test OWNER wube_user;');
        process.exit(1);
      }
    } else {
      console.log('wube_db_test exists');
      // Drop all tables to start fresh
      const testPool = new Pool({ connectionString: process.env.DATABASE_URL_TEST });
      try {
        await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO wube_user;');
        console.log('Schema reset on wube_db_test');
      } finally {
        await testPool.end();
      }
    }
  } finally {
    await pool.end();
  }
}

ensureTestDb().catch(err => {
  console.error(err.message);
  process.exit(1);
});
