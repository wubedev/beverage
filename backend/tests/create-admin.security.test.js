'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('stream');
const bcrypt = require('bcrypt');

const {
  BLOCKED_DATABASES,
  askHidden,
  createAdmin,
  parseArgs,
  validateTargetConnectionString,
  verifyDatabaseIdentity,
} = require('../scripts/create-admin');

const VALID_POOLER_URL =
  'postgresql://postgres.coktogmqtujraqieiwpe:DummyPass123@aws-0-eu-west-1.pooler.supabase.com:5432/postgres';

function createBufferOutput() {
  let text = '';
  const stream = new PassThrough();
  stream.on('data', (chunk) => {
    text += chunk.toString('utf8');
  });
  return {
    stream,
    getText: () => text,
  };
}

function createMockDb({
  dbName = 'postgres',
  dbUser = 'postgres',
  serverAddr = '10.20.30.40',
  activeAdminsBefore = 0,
  activeAdminsInTx = 0,
} = {}) {
  const queries = [];
  let insertedRow = null;
  let released = false;
  let ended = false;

  const client = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      queries.push({ sql: normalized, params });

      if (normalized.startsWith('SELECT current_database()')) {
        return { rows: [{ db: dbName, usr: dbUser, server_addr: serverAddr }] };
      }
      if (normalized.includes('COUNT(*)::int AS active_admins')) {
        const inTx = queries.some((q) => q.sql === 'BEGIN');
        return { rows: [{ active_admins: inTx ? activeAdminsInTx : activeAdminsBefore }] };
      }
      if (normalized.startsWith('INSERT INTO public.users')) {
        insertedRow = {
          user_id: 1,
          full_name: params[0],
          email: params[1],
          username: params[2],
          password: params[3],
          role: 'admin',
          phone: params[4],
          is_active: true,
          must_change_password: true,
          created_at: '2026-12-13T06:30:00.000Z',
        };
        const safeRow = { ...insertedRow };
        delete safeRow.password;
        return { rows: [safeRow] };
      }
      if (normalized.startsWith('SELECT user_id, full_name, email, username, role, is_active, must_change_password, created_at FROM public.users')) {
        if (!insertedRow) return { rows: [] };
        const safeRow = { ...insertedRow };
        delete safeRow.password;
        return { rows: [safeRow] };
      }
      return { rows: [] };
    },
    release() {
      released = true;
    },
  };

  return {
    db: {
      async getClient() {
        return client;
      },
      async end() {
        ended = true;
      },
    },
    queries,
    getInsertedRow: () => insertedRow,
    getState: () => ({ released, ended }),
  };
}

describe('Hardened create-admin.js security guards', () => {
  test('accepts valid Supabase Session Pooler connection string with DATABASE_SSL=true', () => {
    const res = validateTargetConnectionString(VALID_POOLER_URL, { DATABASE_SSL: 'true' });
    assert.equal(res.dbName, 'postgres');
    assert.equal(res.port, '5432');
    assert.equal(res.host, 'aws-0-eu-west-1.pooler.supabase.com');
    assert.equal(res.projectRef, 'coktogmqtujraqieiwpe');
  });

  test('refuses blocked local/test databases and requires DATABASE_SSL=true', () => {
    for (const blocked of ['wube_db', 'wube_db_test', 'beverage_db', 'beverage_test']) {
      assert.equal(BLOCKED_DATABASES.has(blocked), true);
      assert.throws(
        () =>
          validateTargetConnectionString(
            `postgresql://postgres.coktogmqtujraqieiwpe:x@aws-0-eu-west-1.pooler.supabase.com:5432/${blocked}`,
            { DATABASE_SSL: 'true' }
          ),
        /Refusing blocked/i
      );
    }

    assert.throws(
      () => validateTargetConnectionString(VALID_POOLER_URL, { DATABASE_SSL: 'false' }),
      /DATABASE_SSL=true/i
    );

    assert.throws(
      () => validateTargetConnectionString(VALID_POOLER_URL, { DATABASE_SSL: 'true', NODE_ENV: 'test' }),
      /NODE_ENV=test/i
    );
  });

  test('refuses localhost, unintended remote hosts, direct hosts, wrong project ref, and transaction pooler port 6543', () => {
    assert.throws(
      () =>
        validateTargetConnectionString(
          'postgresql://postgres.coktogmqtujraqieiwpe:x@127.0.0.1:5432/postgres',
          { DATABASE_SSL: 'true' }
        ),
      /local PostgreSQL host/i
    );
    assert.throws(
      () =>
        validateTargetConnectionString(
          'postgresql://postgres.coktogmqtujraqieiwpe:x@db.coktogmqtujraqieiwpe.supabase.co:5432/postgres',
          { DATABASE_SSL: 'true' }
        ),
      /Session Pooler/i
    );
    assert.throws(
      () =>
        validateTargetConnectionString(
          'postgresql://postgres.coktogmqtujraqieiwpe:x@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
          { DATABASE_SSL: 'true' }
        ),
      /port 5432/i
    );
    assert.throws(
      () =>
        validateTargetConnectionString(
          'postgresql://postgres.otherprojectref12345:x@aws-0-eu-west-1.pooler.supabase.com:5432/postgres',
          { DATABASE_SSL: 'true' }
        ),
      /Refusing database username/i
    );
  });

  test('refuses insecure --password CLI flag', () => {
    assert.throws(
      () => parseArgs(['--email', 'admin@example.com', '--password', 'PlainSecret99']),
      /prohibited/i
    );
  });

  test('refuses when live current_database(), current_user, or inet_server_addr() fails verification', async () => {
    const wrongDbMock = createMockDb({ dbName: 'wube_db' });
    await assert.rejects(
      () => verifyDatabaseIdentity({ query: (...args) => wrongDbMock.db.getClient().then((c) => c.query(...args)) }),
      /Refusing target database/i
    );

    const out = createBufferOutput();
    await assert.rejects(
      () =>
        createAdmin({
          db: wrongDbMock.db,
          env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
          argv: [],
          output: out.stream,
          input: new PassThrough(),
        }),
      /Refusing target database/i
    );
    assert.equal(wrongDbMock.getInsertedRow(), null);

    const wrongUserMock = createMockDb({ dbName: 'postgres', dbUser: 'wube_user' });
    await assert.rejects(
      () =>
        createAdmin({
          db: wrongUserMock.db,
          env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
          argv: [],
          output: createBufferOutput().stream,
          input: new PassThrough(),
        }),
      /Refusing database user/i
    );
    assert.equal(wrongUserMock.getInsertedRow(), null);

    const loopbackMock = createMockDb({ dbName: 'postgres', dbUser: 'postgres', serverAddr: '127.0.0.1' });
    await assert.rejects(
      () =>
        createAdmin({
          db: loopbackMock.db,
          env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
          argv: [],
          output: createBufferOutput().stream,
          input: new PassThrough(),
        }),
      /loopback/i
    );
    assert.equal(loopbackMock.getInsertedRow(), null);
  });

  test('refuses when an active administrator already exists', async () => {
    const preDupMock = createMockDb({ activeAdminsBefore: 1 });
    await assert.rejects(
      () =>
        createAdmin({
          db: preDupMock.db,
          env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
          argv: [],
          output: createBufferOutput().stream,
          input: new PassThrough(),
        }),
      /already exists/i
    );
    assert.equal(preDupMock.getInsertedRow(), null);

    const txInput = new PassThrough();
    txInput.write('Staging Admin\nadmin@beveraflow.test\nstaging_admin\n\nSecretPass#2026\nSecretPass#2026\n');
    const txDupMock = createMockDb({ activeAdminsBefore: 0, activeAdminsInTx: 1 });
    await assert.rejects(
      () =>
        createAdmin({
          db: txDupMock.db,
          env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
          argv: [],
          output: createBufferOutput().stream,
          input: txInput,
        }),
      /already exists/i
    );
    assert.equal(txDupMock.getInsertedRow(), null);
    assert.ok(txDupMock.queries.some((q) => q.sql === 'ROLLBACK'));
  });

  test('hidden password prompt does not echo password characters and handles backspace', async () => {
    const input = new PassThrough();
    const out = createBufferOutput();
    const secret = 'SuperSecret#42';

    const promptPromise = askHidden('Enter password: ', { input, output: out.stream });
    input.write(`SuperX\u007fSecret#42\r\n`);
    const result = await promptPromise;

    assert.equal(result, secret);
    const printed = out.getText();
    assert.equal(printed.includes('Enter password: '), true);
    assert.equal(printed.includes(secret), false);
    assert.equal(printed.includes('Super'), false);
  });

  test('creates one active admin transactionally with bcrypt cost 12, must_change_password=true, and zero secret output', async () => {
    const secret = 'AdminStage#2026!';
    const input = new PassThrough();
    const out = createBufferOutput();
    const mock = createMockDb();

    input.write(`Wube Staging Admin\nAdmin.Staging@wube.test\nwube_stage_admin\n0911000001\n${secret}\n${secret}\n`);

    const verified = await createAdmin({
      db: mock.db,
      env: { DATABASE_URL: VALID_POOLER_URL, DATABASE_SSL: 'true' },
      argv: [],
      input,
      output: out.stream,
    });

    assert.equal(verified.role, 'admin');
    assert.equal(verified.is_active, true);
    assert.equal(verified.must_change_password, true);
    assert.equal(verified.email, 'admin.staging@wube.test');
    assert.equal(verified.username, 'wube_stage_admin');

    const inserted = mock.getInsertedRow();
    assert.ok(inserted);
    assert.match(inserted.password, /^\$2[aby]\$12\$/);
    assert.equal(await bcrypt.compare(secret, inserted.password), true);

    assert.ok(mock.queries.some((q) => q.sql === 'BEGIN'));
    assert.ok(mock.queries.some((q) => q.sql === 'LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE'));
    assert.ok(mock.queries.some((q) => q.sql === 'COMMIT'));
    assert.equal(mock.queries.some((q) => q.sql === 'ROLLBACK'), false);

    const printed = out.getText();
    assert.equal(printed.includes('Admin created and verified:'), true);
    assert.equal(printed.includes('must_change_password: true'), true);
    assert.equal(printed.includes(secret), false);
    assert.equal(printed.includes('$2b$12$'), false);
    assert.equal(printed.includes('DummyPass123'), false);
    assert.deepEqual(mock.getState(), { released: true, ended: true });
  });
});
