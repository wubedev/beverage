'use strict';

/**
 * create-admin.js — Hardened staging administrator creation script.
 *
 * Security & Target Guards:
 *   - Requires DATABASE_SSL=true and a Supabase Supavisor Session Pooler URI (port 5432).
 *   - Refuses local PostgreSQL hosts and unintended remote databases/project refs.
 *   - Explicitly blocks wube_db, wube_db_test, beverage_db, beverage_test, template0, template1.
 *   - Verifies SELECT current_database(), current_user, inet_server_addr() before any write
 *     and requires database = 'postgres', user = 'postgres', and a non-loopback server IP.
 *   - Refuses creation if an active administrator already exists in public.users.
 *   - Collects password interactively using hidden terminal input (never echoed, no --password flag).
 *   - Hashes with bcrypt cost factor 12, enforces must_change_password = true and is_active = true,
 *     commits inside a transaction, and prints safe non-secret verification fields only.
 *
 * Usage (interactive PowerShell):
 *   $env:DATABASE_URL = "postgresql://postgres.coktogmqtujraqieiwpe:<URL_ENCODED_PASSWORD>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres"
 *   $env:DATABASE_SSL = "true"
 *   node scripts/create-admin.js
 */

const fs = require('fs');
const readline = require('readline');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const BCRYPT_ROUNDS = 12;
const DEFAULT_PROJECT_REF = 'coktogmqtujraqieiwpe';

const BLOCKED_DATABASES = new Set([
  'wube_db',
  'wube_db_test',
  'beverage_db',
  'beverage_test',
  'template0',
  'template1',
]);

const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '[::1]',
  '0.0.0.0',
  'host.docker.internal',
]);

function isLoopbackAddress(addr) {
  if (!addr) return false;
  const cleaned = String(addr).trim().split('/')[0].toLowerCase();
  return (
    cleaned === '::1' ||
    cleaned === '127.0.0.1' ||
    cleaned.startsWith('127.') ||
    cleaned === '::ffff:127.0.0.1'
  );
}

/**
 * Parse safe CLI metadata args while refusing plaintext --password flags.
 */
function parseArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    const key = eqIdx !== -1 ? token.slice(2, eqIdx) : token.slice(2);
    if (key === 'password' || key === 'pass') {
      throw new Error('Passing --password on the command line is prohibited; use interactive hidden input.');
    }
    if (eqIdx !== -1) {
      args[key] = token.slice(eqIdx + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args[key] = argv[i + 1];
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

/**
 * Validate DATABASE_URL and TLS settings before any pool is constructed.
 * Never includes credentials or raw connection strings in errors or return values.
 */
function validateTargetConnectionString(connectionString, env = process.env) {
  if (env.NODE_ENV === 'test') {
    throw new Error('Refusing NODE_ENV=test so DATABASE_URL_TEST cannot override DATABASE_URL; set NODE_ENV=production or unset it.');
  }

  if (!connectionString || !String(connectionString).trim()) {
    throw new Error('Missing DATABASE_URL environment variable.');
  }

  if (env.DATABASE_SSL !== 'true') {
    throw new Error('DATABASE_SSL=true is required when targeting Supabase.');
  }

  let parsed;
  try {
    parsed = new URL(String(connectionString).trim());
  } catch {
    throw new Error('Invalid DATABASE_URL format.');
  }

  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error(`Unsupported database protocol: ${parsed.protocol}`);
  }

  const dbName = decodeURIComponent((parsed.pathname || '').replace(/^\/+/, ''));
  const host = (parsed.hostname || '').toLowerCase();
  const port = parsed.port || '5432';
  const user = decodeURIComponent(parsed.username || '');
  const expectedProjectRef = (env.EXPECTED_SUPABASE_PROJECT_REF || DEFAULT_PROJECT_REF).trim();
  const expectedUser = `postgres.${expectedProjectRef}`;

  if (!dbName || BLOCKED_DATABASES.has(dbName)) {
    throw new Error(`Refusing blocked or missing target database: ${dbName || '(empty)'}`);
  }

  if (dbName !== 'postgres') {
    throw new Error(`Refusing non-Supabase database name "${dbName}"; expected "postgres".`);
  }

  if (!host || LOCAL_HOSTS.has(host) || host.startsWith('127.')) {
    throw new Error(`Refusing local PostgreSQL host "${host || '(empty)'}".`);
  }

  if (!host.endsWith('.pooler.supabase.com')) {
    throw new Error(`Refusing host "${host}"; Supabase Supavisor Session Pooler (*.pooler.supabase.com) is required.`);
  }

  if (port !== '5432') {
    throw new Error(`Refusing port ${port}; Supabase Session Pooler requires port 5432.`);
  }

  if (user !== expectedUser) {
    throw new Error(`Refusing database username "${user || '(empty)'}"; expected "${expectedUser}".`);
  }

  return {
    host,
    port,
    dbName,
    projectRef: expectedProjectRef,
  };
}

/**
 * Verify live PostgreSQL identity prior to writes.
 */
async function verifyDatabaseIdentity(client) {
  const { rows } = await client.query(
    'SELECT current_database() AS db, current_user AS usr, inet_server_addr()::text AS server_addr'
  );
  const row = rows && rows[0];
  if (!row) {
    throw new Error('Failed to verify current_database(), current_user, and inet_server_addr().');
  }

  if (BLOCKED_DATABASES.has(row.db) || row.db !== 'postgres') {
    throw new Error(`Refusing target database "${row.db}"; required "postgres".`);
  }

  if (row.usr !== 'postgres') {
    throw new Error(`Refusing database user "${row.usr}"; required "postgres".`);
  }

  if (isLoopbackAddress(row.server_addr)) {
    throw new Error(`Refusing loopback PostgreSQL server address "${row.server_addr}".`);
  }

  return {
    db: row.db,
    usr: row.usr,
    server_addr: row.server_addr || 'session-pooler',
  };
}

const streamBuffers = new WeakMap();

/**
 * Shared character reader that preserves unconsumed bytes between visible and hidden prompts.
 */
function readFromStream(input, output, { echo = true, promptText = '' } = {}) {
  return new Promise((resolve, reject) => {
    if (echo && input.isTTY) {
      const rl = readline.createInterface({ input, output, terminal: true });
      rl.question(promptText, (answer) => {
        rl.close();
        resolve(answer);
      });
      return;
    }

    if (promptText) {
      output.write(promptText);
    }

    let chars = '';
    const wasRaw = Boolean(input.isRaw);
    const canRaw = !echo && input.isTTY && typeof input.setRawMode === 'function';

    const cleanup = () => {
      input.removeListener('data', onData);
      input.removeListener('end', onEnd);
      input.removeListener('error', onError);
      if (canRaw) {
        try {
          input.setRawMode(wasRaw);
        } catch {
          // Ignore restore errors on closing streams
        }
      }
      if (typeof input.pause === 'function') {
        input.pause();
      }
    };

    const consumeString = (chunkStr) => {
      for (let i = 0; i < chunkStr.length; i += 1) {
        const ch = chunkStr[i];
        if (ch === '\u0003') {
          cleanup();
          output.write('\n');
          reject(new Error('Cancelled by user.'));
          return true;
        }
        if (ch === '\r' || ch === '\n') {
          // Consume trailing \n of CRLF pair if present
          const nextIdx = ch === '\r' && chunkStr[i + 1] === '\n' ? i + 2 : i + 1;
          const remaining = chunkStr.slice(nextIdx);
          if (remaining.length > 0) {
            streamBuffers.set(input, remaining + (streamBuffers.get(input) || ''));
          }
          cleanup();
          if (!echo || !input.isTTY) {
            output.write('\n');
          }
          resolve(chars);
          return true;
        }
        if (ch === '\u0008' || ch === '\u007f') {
          chars = chars.slice(0, -1);
          continue;
        }
        chars += ch;
      }
      return false;
    };

    const buffered = streamBuffers.get(input);
    if (buffered) {
      streamBuffers.delete(input);
      if (consumeString(buffered)) return;
    }

    function onData(chunk) {
      consumeString(chunk.toString('utf8'));
    }

    function onEnd() {
      cleanup();
      if (chars.length > 0) {
        resolve(chars);
      } else {
        reject(new Error('Unexpected end of input.'));
      }
    }

    function onError(err) {
      cleanup();
      reject(err);
    }

    if (canRaw) {
      input.setRawMode(true);
    }
    if (typeof input.resume === 'function') {
      input.resume();
    }
    input.on('data', onData);
    input.on('end', onEnd);
    input.on('error', onError);
  });
}

function askVisible(promptText, { input = process.stdin, output = process.stdout } = {}) {
  return readFromStream(input, output, { echo: true, promptText });
}

function askHidden(promptText, { input = process.stdin, output = process.stdout } = {}) {
  return readFromStream(input, output, { echo: false, promptText });
}

/**
 * Connect using existing backend DB config (or explicit CA-pinned Pool when DATABASE_SSL_CA is set).
 */
function openTargetDb(env = process.env) {
  if (env.DATABASE_SSL_CA) {
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: parseInt(env.DB_POOL_MAX || '10', 10) || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: {
        rejectUnauthorized: true,
        ca: fs.readFileSync(env.DATABASE_SSL_CA, 'utf8'),
      },
    });
    return {
      getClient: () => pool.connect(),
      end: () => pool.end(),
    };
  }

  // Reuse existing backend/conf/db.config.js pool & SSL configuration
  const dbConfig = require('../conf/db.config');
  return {
    getClient: () => dbConfig.getClient(),
    end: () => dbConfig.pool.end(),
  };
}

async function createAdmin(options = {}) {
  const env = options.env || process.env;
  const argv = options.argv || process.argv.slice(2);
  const input = options.input || process.stdin;
  const output = options.output || process.stdout;
  const promptVisible = options.askVisible || ((q) => askVisible(q, { input, output }));
  const promptHidden = options.askHidden || ((q) => askHidden(q, { input, output }));

  const cliArgs = parseArgs(argv);
  const connMeta = validateTargetConnectionString(env.DATABASE_URL, env);

  const db = options.db || openTargetDb(env);
  const client = await db.getClient();

  try {
    const identity = await verifyDatabaseIdentity(client);
    output.write(
      `[Verify] Connected to database="${identity.db}" user="${identity.usr}" host="${connMeta.host}" port=${connMeta.port} server_addr="${identity.server_addr}"\n`
    );

    const { rows: preAdminRows } = await client.query(
      "SELECT COUNT(*)::int AS active_admins FROM public.users WHERE role = 'admin' AND is_active = true"
    );
    if ((preAdminRows[0]?.active_admins || 0) > 0) {
      throw new Error('An active administrator already exists in public.users; refusing duplicate creation.');
    }

    const fullName = (cliArgs.full_name || await promptVisible('Full name: ')).trim();
    const email = (cliArgs.email || await promptVisible('Email: ')).trim().toLowerCase();
    const username = (cliArgs.username || await promptVisible('Username: ')).trim();
    const phoneInput = cliArgs.phone !== undefined
      ? cliArgs.phone
      : await promptVisible('Phone (optional, press Enter to skip): ');
    const phone = phoneInput && String(phoneInput).trim() ? String(phoneInput).trim() : null;

    if (!fullName || !email || !username) {
      throw new Error('All fields (full_name, email, username) are required.');
    }

    const password = await promptHidden('Password (min 8 chars, hidden): ');
    const confirmPassword = await promptHidden('Confirm password (hidden): ');

    if (!password || password.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
    if (password !== confirmPassword) {
      throw new Error('Passwords do not match.');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    let createdUser;
    let verifiedUser;
    await client.query('BEGIN');
    try {
      await verifyDatabaseIdentity(client);
      await client.query('LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE');

      const { rows: txAdminRows } = await client.query(
        "SELECT COUNT(*)::int AS active_admins FROM public.users WHERE role = 'admin' AND is_active = true"
      );
      if ((txAdminRows[0]?.active_admins || 0) > 0) {
        throw new Error('An active administrator already exists in public.users; refusing duplicate creation.');
      }

      const insertRes = await client.query(
        `INSERT INTO public.users (full_name, email, username, password, role, phone, is_active, must_change_password)
         VALUES ($1, $2, $3, $4, 'admin', $5, true, true)
         RETURNING user_id, full_name, email, username, role, is_active, must_change_password, created_at`,
        [fullName, email, username, passwordHash, phone]
      );
      createdUser = insertRes.rows[0];

      const verifyRes = await client.query(
        `SELECT user_id, full_name, email, username, role, is_active, must_change_password, created_at
         FROM public.users
         WHERE user_id = $1`,
        [createdUser.user_id]
      );
      verifiedUser = verifyRes.rows[0];
      if (!verifiedUser || verifiedUser.role !== 'admin' || !verifiedUser.is_active || !verifiedUser.must_change_password) {
        throw new Error('Post-insert administrator verification failed.');
      }

      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK').catch(() => {});
      throw txErr;
    }

    output.write('\nAdmin created and verified:\n');
    output.write(`  user_id:              ${verifiedUser.user_id}\n`);
    output.write(`  full_name:            ${verifiedUser.full_name}\n`);
    output.write(`  email:                ${verifiedUser.email}\n`);
    output.write(`  username:             ${verifiedUser.username}\n`);
    output.write(`  role:                 ${verifiedUser.role}\n`);
    output.write(`  is_active:            ${verifiedUser.is_active}\n`);
    output.write(`  must_change_password: ${verifiedUser.must_change_password}\n`);
    output.write(`  created_at:           ${verifiedUser.created_at}\n`);

    return verifiedUser;
  } finally {
    if (typeof client.release === 'function') {
      client.release();
    }
    if (typeof db.end === 'function') {
      await db.end();
    }
  }
}

if (require.main === module) {
  createAdmin().catch((err) => {
    if (err && err.code === '23505') {
      console.error('Error: A user with that email or username already exists.');
    } else if (err && err.code === '42P01') {
      console.error('Error: public.users table not found. Run migrations first.');
    } else {
      console.error('Error:', err.message);
    }
    process.exit(1);
  });
}

module.exports = {
  BCRYPT_ROUNDS,
  BLOCKED_DATABASES,
  DEFAULT_PROJECT_REF,
  askHidden,
  askVisible,
  createAdmin,
  isLoopbackAddress,
  parseArgs,
  validateTargetConnectionString,
  verifyDatabaseIdentity,
};
