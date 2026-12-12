'use strict';

const path = require('path');
const crypto = require('crypto');
process.env.NODE_ENV = 'test';
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { pool, query } = require('../conf/db.config');
const { assertDisposableDatabase } = require('./helpers/testDbGuard');

describe('Wube Beverage — Role Protections, Owner Exclusivity, Admin Signup & Phone Normalization', () => {
  let server;
  let baseUrl;
  let ownerUser;
  let ownerToken;
  let secondAdminUser;
  let secondAdminToken;
  let managerUser;
  let managerToken;
  let staffUser;
  let staffToken;
  let driverUser;
  let driverToken;
  let protectedDevUser;
  const createdCompanyDriverIds = [];
  const createdUserIds = [];
  const createdSupplierIds = [];

  function sign(u) {
    return jwt.sign(
      { userId: u.user_id, role: u.role, tv: u.token_version ?? 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
  }

  before(async () => {
    await assertDisposableDatabase({ query }, { context: 'user-role-security-cleanup.test.js' });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const { rows: [owner] } = await query(
      `SELECT user_id, username, email, full_name, role, token_version FROM users WHERE user_id = 1`
    );
    assert.ok(owner && owner.email === 'admin@wube.com' && owner.role === 'admin');
    ownerUser = owner;
    ownerToken = sign(owner);

    let { rows: [dev] } = await query(
      `SELECT user_id, username, email, full_name, role FROM users WHERE LOWER(email) = 'wubedev21@gmail.com'`
    );
    if (!dev) {
      const pwDev = await bcrypt.hash(`Dev_${crypto.randomBytes(6).toString('hex')}!9`, 10);
      const insDev = await query(
        `INSERT INTO users (username, email, password, full_name, role, is_active, must_change_password, token_version)
         VALUES ('wubedev21', 'wubedev21@gmail.com', $1, 'Wube Dev', 'admin', true, false, 1)
         RETURNING user_id, username, email, full_name, role`,
        [pwDev]
      );
      dev = insDev.rows[0];
      createdUserIds.push(dev.user_id);
    }
    assert.ok(dev);
    protectedDevUser = dev;

    const ts = Date.now();
    const pwHash = await bcrypt.hash(`Sec_${crypto.randomBytes(6).toString('hex')}!9`, 10);
    const ins = async (role, tag) => {
      const { rows: [u] } = await query(
        `INSERT INTO users (username, email, password, full_name, role, is_active, must_change_password, token_version)
         VALUES ($1, $2, $3, $4, $5, true, false, 1)
         RETURNING user_id, username, email, full_name, role, token_version`,
        [`${tag}_${ts}`, `${tag}_${ts}@wube.test`, pwHash, `Test ${tag}`, role]
      );
      createdUserIds.push(u.user_id);
      return u;
    };

    secondAdminUser = await ins('admin', 'sec_adm2');
    managerUser = await ins('manager', 'sec_mgr');
    staffUser = await ins('staff', 'sec_stf');
    driverUser = await ins('driver', 'sec_drv');

    secondAdminToken = sign(secondAdminUser);
    managerToken = sign(managerUser);
    staffToken = sign(staffUser);
    driverToken = sign(driverUser);
  });

  after(async () => {
    try {
      if (createdCompanyDriverIds.length > 0) {
        await query(`DELETE FROM company_drivers WHERE company_driver_id = ANY($1::int[])`, [createdCompanyDriverIds]).catch(() => {});
      }
      if (createdSupplierIds.length > 0) {
        await query(`UPDATE suppliers SET is_active = false WHERE supplier_id = ANY($1::int[])`, [createdSupplierIds]).catch(() => {});
      }
      if (createdUserIds.length > 0) {
        await query(`UPDATE users SET is_active = false WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {});
      }
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  });

  test('1. Public /api/auth/register rejects role selection / admin signup and validates Ethiopian phone', async () => {
    const ts = Date.now();
    const roleInject = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `pub_adm_${ts}`,
        email: `pub_adm_${ts}@wube.test`,
        password: 'StrongPassword#9',
        full_name: 'Rogue Admin',
        role: 'admin',
      }),
    });
    assert.equal(roleInject.status, 400);

    const badPhone = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `pub_badph_${ts}`,
        email: `pub_badph_${ts}@wube.test`,
        password: 'StrongPassword#9',
        full_name: 'Bad Phone Ret',
        phone: '12345',
      }),
    });
    assert.equal(badPhone.status, 400);

    const tail = String(ts).slice(-7);
    const retPhone = `091${tail}`;
    const validRet = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `pub_ret_${ts}`,
        email: `pub_ret_${ts}@wube.test`,
        password: 'StrongPassword#9',
        full_name: 'Clean Retailer',
        phone: `+251${retPhone.slice(1)}`,
      }),
    });
    const retBody = await validRet.json();
    assert.equal(validRet.status, 201, JSON.stringify(retBody));
    assert.equal(retBody.data.role, 'retailer');
    assert.equal(retBody.data.phone, retPhone);
    if (retBody.data?.user_id) createdUserIds.push(retBody.data.user_id);
  });

  test('2. Manager, Staff, and Driver are strictly blocked from user management routes', async () => {
    for (const [label, tok] of [['manager', managerToken], ['staff', staffToken], ['driver', driverToken]]) {
      const listRes = await fetch(`${baseUrl}/api/auth/users`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.equal(listRes.status, 403, `${label} must not list users`);

      const createRes = await fetch(`${baseUrl}/api/auth/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({
          username: `deny_${label}_${Date.now()}`,
          email: `deny_${label}_${Date.now()}@wube.test`,
          full_name: 'Denied',
          role: 'staff',
          generate_temporary_password: true,
        }),
      });
      assert.equal(createRes.status, 403, `${label} must not create users`);

      const modRes = await fetch(`${baseUrl}/api/auth/users/${ownerUser.user_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ full_name: 'Hacked' }),
      });
      assert.equal(modRes.status, 403, `${label} must not modify owner`);
    }
  });

  test('3. Non-owner Admin cannot create Admins, modify Owner, modify another Admin, modify Managers, or modify Wube Dev', async () => {
    const ts = Date.now();
    // Cannot create admin
    const createAdm = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({
        username: `no_adm_${ts}`,
        email: `no_adm_${ts}@wube.test`,
        full_name: 'Unauthorized Admin',
        role: 'admin',
        generate_temporary_password: true,
      }),
    });
    assert.equal(createAdm.status, 403);

    // Cannot promote staff to admin
    const promoAdm = await fetch(`${baseUrl}/api/auth/users/${staffUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(promoAdm.status, 403);

    // Cannot modify / demote / deactivate Owner
    const modOwner = await fetch(`${baseUrl}/api/auth/users/${ownerUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ role: 'staff', is_active: false }),
    });
    assert.equal(modOwner.status, 403);

    // Cannot modify Protected Wube Dev
    const modDev = await fetch(`${baseUrl}/api/auth/users/${protectedDevUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(modDev.status, 403);

    // Cannot modify Manager
    const modMgr = await fetch(`${baseUrl}/api/auth/users/${managerUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ role: 'staff', is_active: false }),
    });
    assert.equal(modMgr.status, 403);

    // Owner cannot modify or demote another Admin or Manager either (role/cross-admin guard)
    const ownerModAdm = await fetch(`${baseUrl}/api/auth/users/${secondAdminUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ role: 'staff' }),
    });
    assert.equal(ownerModAdm.status, 403);

    const ownerModMgr = await fetch(`${baseUrl}/api/auth/users/${managerUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(ownerModMgr.status, 403);
  });

  test('4. Owner can create Admin; Admin can create Staff/Driver, change Staff/Driver role, deactivate, and audit logs record actions', async () => {
    const ts = Date.now();
    const tail = String(ts).slice(-7);
    const admPhone = `092${tail}`;
    const drvPhone = `093${tail}`;
    // Owner creates new Admin cleanly
    const ownerCreateAdm = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({
        username: `own_adm_${ts}`,
        email: `own_adm_${ts}@wube.test`,
        full_name: 'Owner Created Admin',
        role: 'admin',
        phone: `+251${admPhone.slice(1)}`,
        generate_temporary_password: true,
      }),
    });
    const ownAdmBody = await ownerCreateAdm.json();
    assert.equal(ownerCreateAdm.status, 201, JSON.stringify(ownAdmBody));
    assert.equal(ownAdmBody.data.phone, admPhone);
    if (ownAdmBody.data?.user_id) createdUserIds.push(ownAdmBody.data.user_id);

    // Admin creates new Driver -> also registered in company_drivers for delivery assignment
    const createDrv = await fetch(`${baseUrl}/api/auth/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({
        username: `new_drv_${ts}`,
        email: `new_drv_${ts}@wube.test`,
        full_name: 'Dawit Driver',
        role: 'driver',
        phone: drvPhone,
        vehicle_label: 'Company Car 3',
        generate_temporary_password: true,
      }),
    });
    const drvBody = await createDrv.json();
    assert.equal(createDrv.status, 201, JSON.stringify(drvBody));
    if (drvBody.data?.user_id) createdUserIds.push(drvBody.data.user_id);

    const { rows: cdRows } = await query(
      `SELECT company_driver_id, vehicle_label, is_active FROM company_drivers WHERE user_id = $1`,
      [drvBody.data.user_id]
    );
    assert.equal(cdRows.length, 1);
    assert.equal(cdRows[0].vehicle_label, 'Company Car 3');
    createdCompanyDriverIds.push(cdRows[0].company_driver_id);

    // Authorized role change (staff -> driver) writes ROLE_CHANGE audit entry
    const roleChg = await fetch(`${baseUrl}/api/auth/users/${staffUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ role: 'driver' }),
    });
    assert.equal(roleChg.status, 200);

    const { rows: roleAudit } = await query(
      `SELECT action, details FROM audit_log WHERE entity = 'users' AND entity_id = $1 AND action = 'ROLE_CHANGE'`,
      [staffUser.user_id]
    );
    assert.equal(roleAudit.length, 1);
    assert.equal(roleAudit[0].details.previous_role, 'staff');
    assert.equal(roleAudit[0].details.new_role, 'driver');

    // Authorized deactivation writes DEACTIVATE_USER audit entry
    const deact = await fetch(`${baseUrl}/api/auth/users/${staffUser.user_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secondAdminToken}` },
      body: JSON.stringify({ is_active: false }),
    });
    assert.equal(deact.status, 200);

    const { rows: deactAudit } = await query(
      `SELECT action FROM audit_log WHERE entity = 'users' AND entity_id = $1 AND action = 'DEACTIVATE_USER'`,
      [staffUser.user_id]
    );
    assert.equal(deactAudit.length, 1);
  });

  test('5. Supplier phone validation and normalization works when updating empty/unknown suppliers', async () => {
    const ts = Date.now();
    const supPhone = `094${String(ts).slice(-7)}`;
    const { rows: [sup] } = await query(
      `INSERT INTO suppliers (name, phone, email, address, is_active)
       VALUES ($1, $2, NULL, NULL, true)
       RETURNING supplier_id`,
      [`Sec Sup ${ts}`, `unknown-${ts}`]
    );
    assert.ok(sup);
    createdSupplierIds.push(sup.supplier_id);

    const badSup = await fetch(`${baseUrl}/api/suppliers/${sup.supplier_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ phone: '123' }),
    });
    assert.equal(badSup.status, 400);

    const okSup = await fetch(`${baseUrl}/api/suppliers/${sup.supplier_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ phone: `+251${supPhone.slice(1)}`, email: '', address: 'Addis Ababa' }),
    });
    const okSupBody = await okSup.json();
    assert.equal(okSup.status, 200, JSON.stringify(okSupBody));
    assert.equal(okSupBody.data.phone, supPhone);
    assert.equal(okSupBody.data.email, null);
  });
});
