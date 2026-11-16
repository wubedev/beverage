'use strict';

/**
 * create-admin.js — Creates the first admin user interactively or via args.
 *
 * Usage:
 *   node scripts/create-admin.js
 *   node scripts/create-admin.js --email admin@wube.com --password admin123 --full_name "Wube Admin" --username admin
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const readline = require('readline');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('Missing DATABASE_URL');
  process.exit(1);
}

// Parse command-line args
function parseArgs() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '');
    args[key] = argv[i + 1];
  }
  return args;
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function createAdmin() {
  const pool = new Pool({ connectionString });
  const cliArgs = parseArgs();

  try {
    const full_name = cliArgs.full_name || await ask('Full name: ');
    const email = cliArgs.email || await ask('Email: ');
    const username = cliArgs.username || await ask('Username: ');
    const password = cliArgs.password || await ask('Password (min 8 chars): ');
    const phone = cliArgs.phone || null;

    if (!full_name || !email || !username || !password) {
      console.error('All fields (full_name, email, username, password) are required.');
      process.exit(1);
    }

    if (password.length < 8) {
      console.error('Password must be at least 8 characters.');
      process.exit(1);
    }

    const hash = await bcrypt.hash(password, 12);

    const { rows } = await pool.query(
      `INSERT INTO users (full_name, email, username, password, role, phone)
       VALUES ($1, $2, $3, $4, 'admin', $5)
       RETURNING user_id, full_name, email, username, role`,
      [full_name.trim(), email.trim(), username.trim(), hash, phone]
    );

    console.log('\n✓ Admin created:');
    console.log(`  ID:       ${rows[0].user_id}`);
    console.log(`  Name:     ${rows[0].full_name}`);
    console.log(`  Email:    ${rows[0].email}`);
    console.log(`  Username: ${rows[0].username}`);
    console.log(`  Role:     ${rows[0].role}`);
  } catch (err) {
    if (err.code === '23505') {
      console.error('A user with that email or username already exists.');
    } else if (err.code === '42P01') {
      console.error(
        'Users table not found. Run migrations first: node scripts/migrate.js'
      );
    } else {
      console.error('Error:', err.message);
    }
    process.exit(1);
  } finally {
    rl.close();
    await pool.end();
  }
}

createAdmin();
