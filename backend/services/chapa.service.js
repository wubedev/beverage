'use strict';

const { query } = require('../conf/db.config');
const AppError = require('../utils/AppError');
const crypto = require('crypto');

const CHAPA_SECRET = process.env.CHAPA_SECRET_KEY || 'CHASECK_TEST-placeholder';
const CHAPA_API = 'https://api.chapa.co/v1';

function generateTxRef() {
  return `wube-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

async function initializePayment(saleId, amount, email, firstName, lastName) {
  const txRef = generateTxRef();

  // Store transaction
  const { rows } = await query(
    `INSERT INTO chapa_transactions (sale_id, tx_ref, amount)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [saleId, txRef, amount]
  );

  // In test mode, return a mock checkout URL
  const checkoutUrl = `${CHAPA_API}/hosted/pay/${txRef}`;

  await query(
    'UPDATE chapa_transactions SET checkout_url = $1 WHERE chapa_id = $2',
    [checkoutUrl, rows[0].chapa_id]
  );

  return {
    ...rows[0],
    checkout_url: checkoutUrl,
    tx_ref: txRef,
  };
}

async function verifyPayment(txRef) {
  // Find the transaction
  const { rows: txns } = await query(
    'SELECT * FROM chapa_transactions WHERE tx_ref = $1',
    [txRef]
  );
  if (txns.length === 0) throw new AppError(404, 'NOT_FOUND', 'Transaction not found');

  const txn = txns[0];
  if (txn.status === 'success') {
    return txn; // Already verified — idempotent
  }

  // In test mode, simulate successful verification
  // In production, call: GET ${CHAPA_API}/transaction/verify/${txRef}
  const verified = true; // Simulated

  if (verified) {
    await query(
      `UPDATE chapa_transactions SET status = 'success', verified_at = NOW(), raw_response = $2
       WHERE tx_ref = $1`,
      [txRef, JSON.stringify({ status: 'success', simulated: true })]
    );

    // Record payment for the sale
    const { rows: existing } = await query(
      "SELECT 1 FROM payments WHERE reference = $1",
      [txRef]
    );
    if (existing.length === 0) {
      await query(
        `INSERT INTO payments (sale_id, retailer_id, amount, method, reference)
         VALUES ($1, (SELECT retailer_id FROM sales WHERE sale_id = $1), $2, 'chapa', $3)`,
        [txn.sale_id, txn.amount, txRef]
      );
    }

    return { ...txn, status: 'success' };
  }

  throw new AppError(422, 'BUSINESS_RULE', 'Payment verification failed');
}

async function handleCallback(txRef) {
  // Idempotent: if already verified, do nothing
  return verifyPayment(txRef);
}

module.exports = { initializePayment, verifyPayment, handleCallback };
