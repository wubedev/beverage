'use strict';

/**
 * Centralized Disposable Test Database Guard
 * ------------------------------------------
 * Queries SELECT current_database() on the actual PostgreSQL connection before any
 * destructive setup, cleanup, or integration test execution.
 *
 * Strictly allows ONLY explicitly approved disposable databases and fails closed
 * on wube_db, wube_db_test, beverage_db, beverage_test, unknown databases, or errors.
 */

const APPROVED_DISPOSABLE_DBS = new Set([
  'wube_restore_check',
  'wube_rehearsal',
  'wube_status_zero',
  'wube_status_clone',
  'wube_restore_final',
]);

const PROTECTED_DATABASES = new Set([
  'wube_db',
  'wube_db_test',
  'beverage_db',
  'beverage_test',
  'postgres',
]);

async function assertDisposableDatabase(queryOrClient, { context = 'test operation' } = {}) {
  if (!queryOrClient || typeof queryOrClient.query !== 'function') {
    throw new Error(`[TestDbGuard] Fail-closed during ${context}: missing valid PostgreSQL query interface`);
  }

  let res;
  try {
    res = await queryOrClient.query('SELECT current_database() AS db, current_user AS usr');
  } catch (err) {
    throw new Error(`[TestDbGuard] Fail-closed during ${context}: unable to verify current_database() (${err?.message || err})`);
  }

  const dbName = String(res?.rows?.[0]?.db || '').trim();
  const dbUser = String(res?.rows?.[0]?.usr || '').trim();

  if (!dbName) {
    throw new Error(`[TestDbGuard] Fail-closed during ${context}: current_database() returned empty`);
  }

  if (PROTECTED_DATABASES.has(dbName)) {
    throw new Error(`[TestDbGuard] REFUSED ${context}: connected to protected database "${dbName}" (user: ${dbUser})`);
  }

  if (!APPROVED_DISPOSABLE_DBS.has(dbName)) {
    throw new Error(`[TestDbGuard] REFUSED ${context}: unapproved database "${dbName}". Allowed: ${[...APPROVED_DISPOSABLE_DBS].join(', ')}`);
  }

  return { database: dbName, user: dbUser };
}

module.exports = {
  APPROVED_DISPOSABLE_DBS,
  PROTECTED_DATABASES,
  assertDisposableDatabase,
};
