'use strict';

const { Pool } = require('pg');

const isTest = process.env.NODE_ENV === 'test';
const connectionString = isTest
  ? process.env.DATABASE_URL_TEST
  : process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    `Missing ${isTest ? 'DATABASE_URL_TEST' : 'DATABASE_URL'} environment variable`
  );
  process.exit(1);
}

const pool = new Pool({
  connectionString,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: false } } : {}),
});

pool.on('error', (err) => {
  console.error('Unexpected pool error:', err.message);
});

/**
 * Run a query.
 */
async function query(text, params) {
  return pool.query(text, params);
}

/**
 * Get a client for transactions.
 */
async function getClient() {
  return pool.connect();
}

module.exports = { pool, query, getClient };
