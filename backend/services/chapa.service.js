'use strict';

const crypto = require('crypto');
const db = require('../conf/db.config');
const AppError = require('../utils/AppError');
const { money, formatMoney } = require('../utils/money');
const { normalizeEthiopianPhone } = require('../utils/phone');
const stockAvailability = require('./stockAvailability.service');
const { getOrderSchemaFlags } = require('../utils/deliverySchema');

const query = (...args) => db.query(...args);
const getClient = (...args) => db.getClient(...args);

function isOrderOwner(sale, actorUser) {
  if (!sale || !actorUser) return false;
  if (actorUser.retailer_id && sale.retailer_id && Number(sale.retailer_id) === Number(actorUser.retailer_id)) {
    return true;
  }
  if (actorUser.user_id && sale.customer_user_id && Number(sale.customer_user_id) === Number(actorUser.user_id)) {
    return true;
  }
  return false;
}

const REQUEST_TIMEOUT_MS = 25000;

function assertTestModeConfig() {
  const mode = (process.env.CHAPA_MODE || 'test').trim().toLowerCase();
  if (mode !== 'test') {
    throw new AppError(503, 'CHAPA_MODE_BLOCKED', 'Only Chapa Test Mode (CHAPA_MODE=test) is permitted');
  }
  const secretKey = (process.env.CHAPA_SECRET_KEY || '').trim();
  if (!secretKey || secretKey.includes('placeholder') || secretKey.includes('xxxxxxxx')) {
    throw new AppError(503, 'CHAPA_NOT_CONFIGURED', 'CHAPA_SECRET_KEY is not configured in backend environment');
  }

  const explicitVer = (process.env.CHAPA_API_VERSION || '').trim().toLowerCase();
  const isV1Key = secretKey.startsWith('CHASECK_TEST-') || secretKey.startsWith('CHASECK-');
  const apiVersion = explicitVer === 'v1' || explicitVer === 'v2'
    ? explicitVer
    : isV1Key
    ? 'v1'
    : 'v2';

  const baseUrl =
    apiVersion === 'v1'
      ? (process.env.CHAPA_V1_BASE_URL || 'https://api.chapa.co/v1').trim().replace(/\/+$/, '')
      : (process.env.CHAPA_BASE_URL || 'https://api.chapa.global').trim().replace(/\/+$/, '');

  return { secretKey, baseUrl, mode, apiVersion };
}

function generateMerchantReference(saleId) {
  const prefix = `WB${saleId}_`;
  const maxRandomChars = Math.max(4, 20 - prefix.length);
  const bytesNeeded = Math.ceil(maxRandomChars / 2);
  const hex = crypto.randomBytes(bytesNeeded).toString('hex').slice(0, maxRandomChars);
  return `${prefix}${hex}`.slice(0, 20);
}

function scrubPayload(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(scrubPayload);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const lk = k.toLowerCase();
    if (lk.includes('secret') || lk.includes('authorization') || lk.includes('signature') || lk.includes('password') || lk === 'token') {
      out[k] = '[REDACTED]';
    } else {
      out[k] = scrubPayload(v);
    }
  }
  return out;
}

function splitName(fullName) {
  const parts = String(fullName || 'Wube Customer').trim().split(/\s+/).filter(Boolean);
  return {
    first_name: (parts[0] || 'Wube').slice(0, 50),
    last_name: (parts.slice(1).join(' ') || 'Retailer').slice(0, 50),
  };
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies incoming Chapa webhook request against raw body HMAC-SHA256 signature
 * or configured HTTP Basic Auth. Fails closed on missing config or invalid proof.
 */
function verifyWebhookAuthentication(req) {
  const webhookSecret = (process.env.CHAPA_WEBHOOK_SECRET || '').trim();
  const basicUser = (process.env.CHAPA_WEBHOOK_BASIC_USER || '').trim();
  const basicPass = (process.env.CHAPA_WEBHOOK_BASIC_PASS || '').trim();

  if (!webhookSecret && !(basicUser && basicPass)) {
    throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'Chapa webhook authentication is not configured');
  }

  const sigHeader = req.get('x-chapa-signature') || req.get('chapa-signature');
  if (webhookSecret && sigHeader) {
    const rawBuf = Buffer.isBuffer(req.rawBody)
      ? req.rawBody
      : Buffer.from(typeof req.rawBody === 'string' ? req.rawBody : JSON.stringify(req.body || {}), 'utf8');
    const expectedHex = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBuf)
      .digest('hex');

    if (timingSafeEqualStr(sigHeader.trim().toLowerCase(), expectedHex.toLowerCase())) {
      return { method: 'x-chapa-signature' };
    }
    throw new AppError(401, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid webhook signature');
  }

  const authHeader = req.get('authorization');
  if (basicUser && basicPass && authHeader && authHeader.startsWith('Basic ')) {
    const expectedToken = Buffer.from(`${basicUser}:${basicPass}`).toString('base64');
    const providedToken = authHeader.slice(6).trim();
    if (timingSafeEqualStr(providedToken, expectedToken)) {
      return { method: 'basic' };
    }
    throw new AppError(401, 'INVALID_WEBHOOK_AUTH', 'Invalid webhook credentials');
  }

  throw new AppError(401, 'MISSING_WEBHOOK_AUTH', 'Missing webhook authentication credentials');
}

async function callChapaApi(url, options, fetchImpl = global.fetch) {
  let response;
  try {
    response = await fetchImpl(url, {
      ...options,
      signal: options.signal || AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new AppError(
      isTimeout ? 504 : 502,
      isTimeout ? 'CHAPA_TIMEOUT' : 'CHAPA_NETWORK_ERROR',
      `Chapa gateway request failed: ${err.message}`
    );
  }

  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const msg = body?.message || body?.detail || `Chapa returned HTTP ${response.status}`;
    throw new AppError(502, 'CHAPA_API_ERROR', typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  return body;
}

/**
 * Initialize Chapa API v2 Hosted Checkout for a pending, unpaid sale.
 * Enforces caller ownership, server-calculated minor units (santim), <= 20-char merchant_reference,
 * and Idempotency-Key without holding DB locks over the HTTP request.
 */
async function initializePayment(saleId, actorUser, overrides = {}, { fetchImpl = global.fetch } = {}) {
  const backendUrl = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');
  const frontendOrigin = (process.env.FRONTEND_ORIGIN || 'http://localhost:5174').replace(/\/+$/, '');

  const client = await getClient();
  let txnRecord = null;
  let sale = null;
  let retailer = null;
  let reusedUrl = null;

  try {
    await client.query('BEGIN');
    const flags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
    const customerUserExpr = flags.hasSalesCustomerUserId
      ? 'COALESCE(s.customer_user_id, s.sold_by)'
      : 's.sold_by';

    const { rows: saleRows } = await client.query(
      `SELECT s.*, r.business_name, r.phone AS retailer_phone,
              cu.full_name AS customer_account_name, cu.email AS customer_account_email
       FROM sales s
       LEFT JOIN retailers r ON r.retailer_id = s.retailer_id
       LEFT JOIN users cu ON cu.user_id = ${customerUserExpr}
       WHERE s.sale_id = $1
       FOR UPDATE OF s`,
      [saleId]
    );
    if (saleRows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Order not found');
    }
    sale = saleRows[0];

    const isAdminOrManager = ['admin', 'manager'].includes(actorUser?.role);
    if (!isAdminOrManager && !isOrderOwner(sale, actorUser)) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to initialize payment for this order');
    }

    // Validate Chapa Test Mode & key AFTER authorizing caller ownership
    assertTestModeConfig();

    if (sale.status === 'voided') {
      throw new AppError(422, 'ORDER_VOIDED', 'This order has expired or been cancelled');
    }
    if (sale.status === 'completed' || sale.payment_status === 'paid') {
      throw new AppError(422, 'ALREADY_PAID', 'This order is already paid');
    }

    // Expire overdue reservations first, then ensure active hold still exists
    await stockAvailability.expireStaleReservations(client, null);
    const { rows: activeResv } = await client.query(
      `SELECT reservation_id, expires_at
       FROM stock_reservations
       WHERE sale_id = $1 AND status = 'active' AND expires_at > NOW()
       LIMIT 1`,
      [saleId]
    );
    if (activeResv.length === 0) {
      // If a prior Chapa attempt failed/cancelled and released the reservation while the sale
      // is still pending & unpaid, re-lock stock and recreate a fresh reservation for retry.
      const { rows: priorFailed } = await client.query(
        `SELECT 1 FROM chapa_transactions
         WHERE sale_id = $1 AND status IN ('failed', 'cancelled')
         LIMIT 1`,
        [saleId]
      );
      if (priorFailed.length === 0) {
        throw new AppError(409, 'RESERVATION_EXPIRED', 'Order reservation expired. Please place a fresh order.');
      }
      const { rows: saleItems } = await client.query(
        `SELECT product_id, quantity, sale_unit FROM sale_items WHERE sale_id = $1`,
        [saleId]
      );
      if (saleItems.length === 0) {
        throw new AppError(409, 'RESERVATION_EXPIRED', 'Order has no items to reserve.');
      }
      await stockAvailability.lockAndCheckAvailability(client, saleItems, { excludeSaleId: saleId });
      const ttlMinutes = stockAvailability.DEFAULT_RESERVATION_TTL_MINUTES;
      for (const si of saleItems) {
        if (flags.hasStockResUserId) {
          await client.query(
            `INSERT INTO stock_reservations (product_id, quantity, retailer_id, user_id, sale_id, unit, status, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, 'active', NOW() + make_interval(mins => $7))`,
            [
              si.product_id,
              si.quantity,
              sale.retailer_id || null,
              sale.customer_user_id || actorUser?.user_id || sale.sold_by || null,
              saleId,
              si.sale_unit || 'Crate',
              ttlMinutes,
            ]
          );
        } else {
          await client.query(
            `INSERT INTO stock_reservations (product_id, quantity, retailer_id, sale_id, unit, status, expires_at)
             VALUES ($1, $2, $3, $4, $5, 'active', NOW() + make_interval(mins => $6))`,
            [
              si.product_id,
              si.quantity,
              sale.retailer_id || null,
              saleId,
              si.sale_unit || 'Crate',
              ttlMinutes,
            ]
          );
        }
      }
    }

    // Reuse active pending hosted checkout session if amount unchanged
    const { rows: pendingTxns } = await client.query(
      `SELECT *
       FROM chapa_transactions
       WHERE sale_id = $1
         AND status = 'pending'
         AND checkout_url IS NOT NULL
         AND amount = $2
       ORDER BY chapa_id DESC
       LIMIT 1`,
      [saleId, formatMoney(sale.total)]
    );

    if (pendingTxns.length > 0) {
      reusedUrl = pendingTxns[0];
      await client.query('COMMIT');
    } else {
      const merchantRef = generateMerchantReference(saleId);
      const idempotencyKey = crypto.randomUUID();
      const { rows: [inserted] } = await client.query(
        `INSERT INTO chapa_transactions (sale_id, tx_ref, amount, currency, status, idempotency_key)
         VALUES ($1, $2, $3, 'ETB', 'pending', $4)
         RETURNING *`,
        [saleId, merchantRef, formatMoney(sale.total), idempotencyKey]
      );
      txnRecord = inserted;
      retailer = {
        business_name: sale.business_name || sale.customer_account_name || sale.customer_name || 'Wube Customer',
        phone: sale.retailer_phone || sale.customer_phone || '',
      };
      await client.query('COMMIT');
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  if (reusedUrl) {
    return {
      chapa_id: reusedUrl.chapa_id,
      sale_id: reusedUrl.sale_id,
      tx_ref: reusedUrl.tx_ref,
      merchant_reference: reusedUrl.tx_ref,
      amount: reusedUrl.amount,
      currency: reusedUrl.currency,
      status: reusedUrl.status,
      checkout_url: reusedUrl.checkout_url,
      reused: true,
    };
  }

  const amountMinorUnits = Number(money(sale.total).times(100).toFixed(0));
  if (!Number.isInteger(amountMinorUnits) || amountMinorUnits < 100) {
    throw new AppError(422, 'INVALID_AMOUNT', 'Chapa payment total must be at least 1.00 ETB');
  }

  const fullName = overrides.customer_name || sale.customer_name || retailer.business_name || actorUser?.full_name || 'Wube Customer';
  const { first_name, last_name } = splitName(fullName);
  const rawEmail = (overrides.email || actorUser?.email || '').trim();
  const fallbackEmail = (process.env.CHAPA_FALLBACK_EMAIL || process.env.EXPIRY_ALERT_EMAIL || 'orders@gmail.com').trim();
  const email =
    /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(rawEmail) &&
    !/\.(local|test|invalid|example)$/i.test(rawEmail) &&
    !/@example\.(com|org|net)$/i.test(rawEmail)
      ? rawEmail
      : fallbackEmail;
  const phone = normalizeEthiopianPhone(overrides.phone || sale.customer_phone || retailer.phone || '');

  const { secretKey, baseUrl, apiVersion } = assertTestModeConfig();
  const returnUrl = `${frontendOrigin}/orders?payment=return&ref=${encodeURIComponent(txnRecord.tx_ref)}`;
  const callbackUrl = `${backendUrl}/api/chapa/callback`;
  const headers = {
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
  };

  let initUrl;
  let payload;
  if (apiVersion === 'v1') {
    initUrl = `${baseUrl}/transaction/initialize`;
    payload = {
      amount: formatMoney(sale.total),
      currency: 'ETB',
      email,
      first_name,
      last_name,
      ...(phone ? { phone_number: phone } : {}),
      tx_ref: txnRecord.tx_ref,
      callback_url: callbackUrl,
      return_url: returnUrl,
      customization: {
        title: 'Wube Beverage',
        description: `Order ${saleId}`,
      },
      meta: {
        sale_id: saleId,
        retailer_id: sale.retailer_id,
      },
    };
  } else {
    initUrl = `${baseUrl}/v2/payments/hosted`;
    headers['Idempotency-Key'] = txnRecord.idempotency_key;
    payload = {
      amount: amountMinorUnits,
      currency: 'ETB',
      merchant_reference: txnRecord.tx_ref,
      customer: {
        first_name,
        last_name,
        email,
        ...(phone ? { phone_number: phone } : {}),
      },
      callback_url: callbackUrl,
      return_url: returnUrl,
      customization: {
        title: 'Wube Beverage',
        description: `Order ${saleId}`,
      },
      meta: {
        sale_id: saleId,
        retailer_id: sale.retailer_id,
      },
    };
  }

  let gatewayData;
  try {
    gatewayData = await callChapaApi(
      initUrl,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      },
      fetchImpl
    );
  } catch (err) {
    await query(
      `UPDATE chapa_transactions SET last_error = $2 WHERE chapa_id = $1`,
      [txnRecord.chapa_id, err.message]
    ).catch(() => {});
    throw err;
  }

  const checkoutUrl = gatewayData?.data?.checkout_url;
  const chapaReference = gatewayData?.data?.chapa_reference || gatewayData?.data?.reference || null;
  if (!checkoutUrl) {
    await query(
      `UPDATE chapa_transactions SET last_error = $2, raw_response = $3 WHERE chapa_id = $1`,
      [txnRecord.chapa_id, 'Missing checkout_url from Chapa', JSON.stringify(scrubPayload(gatewayData))]
    ).catch(() => {});
    throw new AppError(502, 'CHAPA_INVALID_RESPONSE', 'Chapa did not return a hosted checkout URL');
  }

  const { rows: [updated] } = await query(
    `UPDATE chapa_transactions
     SET checkout_url = $2,
         chapa_reference = COALESCE($3, chapa_reference),
         raw_response = $4,
         last_error = NULL
     WHERE chapa_id = $1
     RETURNING *`,
    [txnRecord.chapa_id, checkoutUrl, chapaReference, JSON.stringify(scrubPayload(gatewayData))]
  );

  return {
    ...updated,
    merchant_reference: updated.tx_ref,
  };
}

/**
 * Verifies a payment with Chapa v2 `GET /v2/payments/{paymentReference}/verify`
 * outside DB locks, then atomically fulfills stock, sale completion, ledgers,
 * and delivery/pickup queue entry exactly once.
 */
async function verifyPayment(reference, actorUser = null, { fetchImpl = global.fetch } = {}) {
  const cleanRef = String(reference || '').trim();
  if (!cleanRef) {
    throw new AppError(400, 'BAD_INPUT', 'Payment reference is required');
  }

  const verifyFlags = await getOrderSchemaFlags(query);
  const verifyCustCol = verifyFlags.hasSalesCustomerUserId
    ? 's.customer_user_id'
    : 'NULL::integer AS customer_user_id';
  const { rows: foundRows } = await query(
    `SELECT ct.*, s.retailer_id, ${verifyCustCol}, s.total AS sale_total, s.status AS sale_status,
            s.payment_status AS sale_payment_status, s.delivery_type
     FROM chapa_transactions ct
     JOIN sales s ON s.sale_id = ct.sale_id
     WHERE ct.tx_ref = $1 OR ct.chapa_reference = $1
     ORDER BY ct.chapa_id DESC
     LIMIT 1`,
    [cleanRef]
  );

  if (foundRows.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Payment transaction not found');
  }

  const txn = foundRows[0];

  if (actorUser) {
    const isAdminOrManager = ['admin', 'manager'].includes(actorUser.role);
    if (!isAdminOrManager && !isOrderOwner(txn, actorUser)) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to verify this payment');
    }
  }

  // Fast idempotent exit when already fulfilled
  if (txn.fulfillment_completed_at) {
    return {
      ...txn,
      merchant_reference: txn.tx_ref,
      already_fulfilled: true,
      fulfilled: true,
    };
  }

  const { secretKey, baseUrl, apiVersion } = assertTestModeConfig();

  // Call Chapa verification OUTSIDE DB locks (v1 vs v2 endpoint cleanly supported)
  const verifyUrl =
    apiVersion === 'v1'
      ? `${baseUrl}/transaction/verify/${encodeURIComponent(txn.tx_ref)}`
      : `${baseUrl}/v2/payments/${encodeURIComponent(txn.tx_ref)}/verify`;

  let verifyRes;
  try {
    verifyRes = await callChapaApi(
      verifyUrl,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          Accept: 'application/json',
        },
      },
      fetchImpl
    );
  } catch (verifyErr) {
    // Chapa v1 returns 400/404 if customer abandoned hosted link before selecting a payment method
    if (apiVersion === 'v1' && verifyErr.code === 'CHAPA_API_ERROR') {
      return {
        ...txn,
        merchant_reference: txn.tx_ref,
        status: txn.status || 'pending',
        fulfilled: false,
        message: verifyErr.message,
      };
    }
    throw verifyErr;
  }

  const data = verifyRes?.data;
  if (!data || typeof data !== 'object') {
    throw new AppError(502, 'CHAPA_INVALID_RESPONSE', 'Invalid verify response from Chapa');
  }

  const remoteStatus = String(data.status || '').toUpperCase();
  const scrubbed = JSON.stringify(scrubPayload(verifyRes));

  if (remoteStatus === 'PENDING') {
    const { rows: [updatedPending] } = await query(
      `UPDATE chapa_transactions
       SET verification_count = verification_count + 1,
           raw_response = $2
       WHERE chapa_id = $1
       RETURNING *`,
      [txn.chapa_id, scrubbed]
    );
    return { ...updatedPending, merchant_reference: updatedPending.tx_ref, fulfilled: false };
  }

  const failureMap = {
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    CANCELED: 'cancelled',
    'FAILED/CANCELLED': 'failed',
    INCOMPLETE: 'incomplete',
    BLOCKED: 'blocked',
  };

  if (failureMap[remoteStatus]) {
    const mapped = failureMap[remoteStatus];
    const client = await getClient();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE chapa_transactions
         SET status = $2,
             chapa_reference = COALESCE($3, chapa_reference),
             verification_count = verification_count + 1,
             last_error = $4,
             raw_response = $5
         WHERE chapa_id = $1`,
        [txn.chapa_id, mapped, data.chapa_reference || data.reference || null, data.message || remoteStatus, scrubbed]
      );
      await client.query(
        `UPDATE stock_reservations
         SET status = 'cancelled'
         WHERE sale_id = $1 AND status = 'active'`,
        [txn.sale_id]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return {
      ...txn,
      merchant_reference: txn.tx_ref,
      status: mapped,
      fulfilled: false,
      message: data.message || `Payment ${mapped}`,
    };
  }

  if (remoteStatus !== 'SUCCESS') {
    throw new AppError(502, 'CHAPA_UNKNOWN_STATUS', `Unexpected Chapa payment status: ${remoteStatus}`);
  }

  // Strict currency, reference & amount validation (v2 uses integer santim; v1 uses major ETB)
  if (String(data.currency || '').toUpperCase() !== 'ETB') {
    throw new AppError(422, 'CURRENCY_MISMATCH', `Currency mismatch: expected ETB, got ${data.currency}`);
  }
  const remoteRef = data.merchant_reference || data.tx_ref;
  if (remoteRef && String(remoteRef) !== txn.tx_ref) {
    throw new AppError(422, 'REFERENCE_MISMATCH', 'Chapa reference does not match order transaction');
  }

  const expectedAmount = apiVersion === 'v1' ? money(txn.sale_total) : money(txn.sale_total).times(100);
  const actualAmount = money(data.amount);
  if (!actualAmount.equals(expectedAmount)) {
    await query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'CHAPA_AMOUNT_MISMATCH', 'sales', $2, $3)`,
      [
        actorUser?.user_id || null,
        txn.sale_id,
        JSON.stringify({
          tx_ref: txn.tx_ref,
          api_version: apiVersion,
          expected_amount: expectedAmount.toFixed(2),
          actual_amount: actualAmount.toFixed(2),
        }),
      ]
    ).catch(() => {});
    throw new AppError(
      422,
      'AMOUNT_MISMATCH',
      `Verified amount mismatch: expected ${expectedAmount.toFixed(2)}, received ${actualAmount.toFixed(2)}`
    );
  }

  // Atomic locked fulfillment transaction
  const client = await getClient();
  let stockExhaustedError = false;
  let voidedOrderReconcile = false;

  try {
    await client.query('BEGIN');

    const { rows: [lockedTxn] } = await client.query(
      `SELECT * FROM chapa_transactions WHERE chapa_id = $1 FOR UPDATE`,
      [txn.chapa_id]
    );
    const { rows: [lockedSale] } = await client.query(
      `SELECT * FROM sales WHERE sale_id = $1 FOR UPDATE`,
      [txn.sale_id]
    );

    // Triple idempotency check inside DB lock
    const { rows: allocRows } = await client.query(
      `SELECT 1
       FROM sale_allocations sa
       JOIN sale_items si ON si.item_id = sa.sale_item_id
       WHERE si.sale_id = $1
       LIMIT 1`,
      [txn.sale_id]
    );

    if (
      lockedTxn.fulfillment_completed_at ||
      lockedSale.payment_status === 'paid' ||
      lockedSale.status === 'completed' ||
      allocRows.length > 0
    ) {
      await client.query(
        `UPDATE chapa_transactions
         SET status = 'success',
             chapa_reference = COALESCE($2, chapa_reference),
             verified_at = COALESCE(verified_at, NOW()),
             fulfillment_completed_at = COALESCE(fulfillment_completed_at, NOW()),
             verification_count = verification_count + 1
         WHERE chapa_id = $1`,
        [txn.chapa_id, data.chapa_reference || data.reference || null]
      );
      await client.query('COMMIT');
      return {
        ...lockedTxn,
        merchant_reference: lockedTxn.tx_ref,
        status: 'success',
        already_fulfilled: true,
        fulfilled: true,
      };
    }

    await client.query(
      `UPDATE chapa_transactions SET fulfillment_attempted_at = NOW() WHERE chapa_id = $1`,
      [txn.chapa_id]
    );

    // Late payment after order expired & voided -> preserve payment evidence for manual admin reconciliation
    if (lockedSale.status === 'voided') {
      voidedOrderReconcile = true;
      await client.query(
        `UPDATE chapa_transactions
         SET status = 'success',
             chapa_reference = COALESCE($2, chapa_reference),
             verified_at = NOW(),
             verification_count = verification_count + 1,
             last_error = 'ORDER_EXPIRED_BEFORE_PAYMENT_NEEDS_MANUAL_RECONCILIATION',
             raw_response = $3
         WHERE chapa_id = $1`,
        [txn.chapa_id, data.chapa_reference || data.reference || null, scrubbed]
      );
      await client.query(
        `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
         VALUES ($1, 'CHAPA_LATE_PAYMENT_VOIDED_ORDER', 'sales', $2, $3)`,
        [actorUser?.user_id || lockedSale.sold_by, txn.sale_id, JSON.stringify({ tx_ref: txn.tx_ref, amount: lockedSale.total })]
      );
      await client.query('COMMIT');
    } else {
      // Protect active reservations first so expiration sweep cannot void this sale mid-verification
      await stockAvailability.protectOrderReservations(client, txn.sale_id);

      // Load sale_items & verify stock availability (physical stock stays reserved, NOT deducted until Dispatch)
      const { rows: saleItems } = await client.query(
        `SELECT product_id, quantity FROM sale_items WHERE sale_id = $1 ORDER BY item_id`,
        [txn.sale_id]
      );

      try {
        await stockAvailability.lockAndCheckAvailability(client, saleItems, {
          excludeSaleId: txn.sale_id,
        });
      } catch (availErr) {
        if (availErr.code === 'INSUFFICIENT_STOCK') {
          stockExhaustedError = true;
          await client.query('ROLLBACK');
        } else {
          throw availErr;
        }
      }

      if (!stockExhaustedError) {
        // Record payment verification without deducting physical FEFO stock (deduction occurs at Dispatch)
        const paymentActor = actorUser?.user_id || lockedSale.sold_by;
        const { rows: existingPay } = await client.query(
          `SELECT 1 FROM payments WHERE reference = $1`,
          [txn.tx_ref]
        );
        const payFlags = await getOrderSchemaFlags((sql, p) => client.query(sql, p));
        if (existingPay.length === 0) {
          if (payFlags.hasPaymentUserId) {
            await client.query(
              `INSERT INTO payments (sale_id, retailer_id, user_id, amount, method, reference, received_by)
               VALUES ($1, $2, $3, $4, 'chapa', $5, $6)`,
              [
                txn.sale_id,
                lockedSale.retailer_id || null,
                lockedSale.customer_user_id || lockedSale.sold_by || null,
                formatMoney(lockedSale.total),
                txn.tx_ref,
                paymentActor,
              ]
            );
          } else {
            await client.query(
              `INSERT INTO payments (sale_id, retailer_id, amount, method, reference, received_by)
               VALUES ($1, $2, $3, 'chapa', $4, $5)`,
              [
                txn.sale_id,
                lockedSale.retailer_id || null,
                formatMoney(lockedSale.total),
                txn.tx_ref,
                paymentActor,
              ]
            );
          }
        }

        const { rows: existingSalePay } = await client.query(
          `SELECT 1 FROM sale_payments WHERE sale_id = $1 AND reference = $2`,
          [txn.sale_id, txn.tx_ref]
        );
        if (existingSalePay.length === 0) {
          await client.query(
            `INSERT INTO sale_payments (sale_id, amount, method, reference, recorded_by)
             VALUES ($1, $2, 'chapa', $3, $4)`,
            [txn.sale_id, formatMoney(lockedSale.total), txn.tx_ref, paymentActor]
          );
        }

        await client.query(
          `UPDATE sales
           SET amount_paid = total,
               payment_status = 'paid'
           WHERE sale_id = $1`,
          [txn.sale_id]
        );

        // Queue order in deliveries table (covers both owner_delivery and warehouse pickup tracking)
        await client.query(
          `INSERT INTO deliveries (sale_id, status)
           VALUES ($1, 'pending')
           ON CONFLICT (sale_id) DO NOTHING`,
          [txn.sale_id]
        );

        const { rows: [doneTxn] } = await client.query(
          `UPDATE chapa_transactions
           SET status = 'success',
               chapa_reference = COALESCE($2, chapa_reference),
               verified_at = NOW(),
               fulfillment_completed_at = NOW(),
               verification_count = verification_count + 1,
               last_error = NULL,
               raw_response = $3
           WHERE chapa_id = $1
           RETURNING *`,
          [txn.chapa_id, data.chapa_reference || data.reference || null, scrubbed]
        );

        await client.query('COMMIT');
        return {
          ...doneTxn,
          merchant_reference: doneTxn.tx_ref,
          fulfilled: true,
        };
      }
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  // Handle late payment after stock exhaustion outside rolled-back TX so payment record is never lost
  if (stockExhaustedError) {
    await query(
      `UPDATE chapa_transactions
       SET status = 'success',
           chapa_reference = COALESCE($2, chapa_reference),
           verified_at = NOW(),
           verification_count = verification_count + 1,
           last_error = 'OUT_OF_STOCK_AFTER_EXPIRY_NEEDS_MANUAL_RECONCILIATION',
           raw_response = $3
       WHERE chapa_id = $1`,
      [txn.chapa_id, data.chapa_reference || data.reference || null, scrubbed]
    );
    await query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, details)
       VALUES ($1, 'CHAPA_LATE_PAYMENT_OUT_OF_STOCK', 'sales', $2, $3)`,
      [actorUser?.user_id || null, txn.sale_id, JSON.stringify({ tx_ref: txn.tx_ref, amount: txn.sale_total })]
    );
    return {
      ...txn,
      merchant_reference: txn.tx_ref,
      status: 'success',
      fulfilled: false,
      needs_manual_reconciliation: true,
      message: 'Payment succeeded at Chapa after stock reservation expired; flagged for manual admin reconciliation.',
    };
  }

  if (voidedOrderReconcile) {
    return {
      ...txn,
      merchant_reference: txn.tx_ref,
      status: 'success',
      fulfilled: false,
      needs_manual_reconciliation: true,
      message: 'Payment succeeded at Chapa after order expired; flagged for manual admin reconciliation.',
    };
  }
}

async function handleWebhook(req, options = {}) {
  verifyWebhookAuthentication(req);
  const body = req.body || {};
  const nested = body.data && typeof body.data === 'object' ? body.data : {};
  const ref =
    body.merchant_reference ||
    body.tx_ref ||
    body.chapa_reference ||
    body.trx_ref ||
    body.reference ||
    nested.merchant_reference ||
    nested.tx_ref ||
    nested.chapa_reference ||
    nested.reference;
  if (!ref) {
    throw new AppError(400, 'BAD_INPUT', 'Missing merchant_reference in webhook payload');
  }
  return verifyPayment(ref, null, options);
}

module.exports = {
  generateMerchantReference,
  verifyWebhookAuthentication,
  initializePayment,
  verifyPayment,
  handleWebhook,
};
