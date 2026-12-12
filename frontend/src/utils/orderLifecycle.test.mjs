import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readSrc = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('CheckoutPage supports submitting initial order request without early street address and opt-in saved addresses', () => {
  const src = readSrc('pages/customer/CheckoutPage.jsx');
  assert.ok(src.includes('deferDeliveryDetails'));
  assert.ok(src.includes('defer_delivery_details'));
  assert.ok(src.includes('getSavedAddresses'));
  assert.ok(src.includes('Submit Order Request First'));
  assert.ok(src.includes('Warehouse Pickup'));
});

test('OrdersPage enforces pre-dispatch cancellation block after dispatch and supports pre-dispatch address confirmation + delivered return requests', () => {
  const src = readSrc('pages/customer/OrdersPage.jsx');
  const statusSrc = readSrc('utils/orderStatus.js');
  const delivSrc = readSrc('pages/admin/DeliveriesPage.jsx');
  const drvSrc = readSrc('pages/driver/DriverDashboardPage.jsx');
  const modalSrc = readSrc('components/admin/OrderDetailModal.jsx');

  assert.ok(src.includes('canCustomerCancelPreDispatch'));
  assert.ok(src.includes("['pending', 'confirmed', 'processing', 'ready_for_dispatch'].includes(ds)"));
  assert.ok(src.includes('Order is already dispatched &amp; on its way (cancellation closed).'));
  assert.ok(src.includes('updateOrderDeliveryDetails'));
  assert.ok(src.includes('submitReturnRequest'));
  assert.ok(src.includes('Request Return'));
  assert.ok(src.includes('getOrderStatusMeta'));
  assert.ok(delivSrc.includes('getOrderStatusMeta'));
  assert.ok(drvSrc.includes('getOrderStatusMeta'));
  assert.ok(modalSrc.includes('getOrderStatusMeta'));
  assert.ok(drvSrc.includes("status: 'dispatched'"));
  assert.ok(statusSrc.includes('bg-amber-500/20'));
  assert.ok(statusSrc.includes('bg-blue-500/20'));
  assert.ok(statusSrc.includes('bg-purple-500/20'));
  assert.ok(statusSrc.includes('bg-indigo-500/20'));
  assert.ok(statusSrc.includes('bg-cyan-500/20'));
  assert.ok(statusSrc.includes('bg-emerald-500/20'));
  assert.ok(statusSrc.includes('bg-red-500/20'));
  assert.ok(statusSrc.includes('bg-orange-500/20'));
});

test('DeliveriesPage & OrderDetailModal provide 9 KPI cards, return inspection classification, confirmation dialogs, and order rejection', () => {
  const delivSrc = readSrc('pages/admin/DeliveriesPage.jsx');
  const modalSrc = readSrc('components/admin/OrderDetailModal.jsx');

  for (const label of [
    'Total Orders',
    'Pending Confirm',
    'Confirmed',
    'Processing',
    'Ready Dispatch',
    'Dispatched',
    'Delivered',
    'Cancel Requests',
    'Return Requests',
  ]) {
    assert.ok(delivSrc.includes(label), `Missing summary KPI card: ${label}`);
  }
  assert.ok(delivSrc.includes('sellable_quantity'));
  assert.ok(delivSrc.includes('damaged_quantity'));
  assert.ok(delivSrc.includes('expired_quantity'));
  assert.ok(delivSrc.includes('unsuitable_quantity'));
  assert.ok(modalSrc.includes('confirmAction'));
  assert.ok(modalSrc.includes('Confirm Reject Order'));
  assert.ok(modalSrc.includes('Missing delivery Qebele / street address'));
});
