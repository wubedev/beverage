import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { filterOfficialDrivers, getOrderAssignmentState } from './driverAssignment.js';

describe('Order Driver Assignment UI helpers', () => {
  test('filterOfficialDrivers keeps only active Seid and Biniyam profiles and excludes test drivers', () => {
    const input = [
      { company_driver_id: 1, full_name: 'Seid', suggested_username: 'seid_driver', phone: '0911223322', vehicle_label: 'Company Car 1', is_active: true },
      { company_driver_id: 2, full_name: 'Biniyam', suggested_username: 'biniyam_driver', phone: '0988776655', vehicle_label: 'Company Car 2', is_active: true },
      { company_driver_id: 3, full_name: 'Test Driver 99', suggested_username: 'test_driver_99', phone: '0900000000', vehicle_label: 'Fake Car', is_active: true },
      { company_driver_id: 4, full_name: 'Rogue', suggested_username: null, is_active: true },
    ];
    const result = filterOfficialDrivers(input);
    assert.equal(result.length, 2);
    assert.deepEqual(result.map((d) => d.full_name), ['Seid', 'Biniyam']);
  });

  test('getOrderAssignmentState enforces eligible Company Car vs Own Transport, payment, stock-left dispatch lock, cancelled, and admin rules', () => {
    const eligiblePaidPreDispatch = {
      delivery_type: 'owner_delivery',
      transport_option: 'company_vehicle',
      payment_status: 'paid',
      sale_status: 'pending',
      stock_left: false,
      status: 'confirmed',
    };
    assert.equal(getOrderAssignmentState(eligiblePaidPreDispatch, 'admin').isPaidVerified, true);
    assert.equal(getOrderAssignmentState(eligiblePaidPreDispatch, 'admin').canAdminAssign, true);
    assert.equal(getOrderAssignmentState(eligiblePaidPreDispatch, 'manager').canAdminAssign, false);
    assert.match(getOrderAssignmentState(eligiblePaidPreDispatch, 'manager').unavailableReason, /Only Admin/i);

    const assignedBeforeStockLeaves = { ...eligiblePaidPreDispatch, status: 'assigned', driver_id: 1 };
    assert.equal(getOrderAssignmentState(assignedBeforeStockLeaves, 'admin').canAdminAssign, true);

    const dispatchedStockLeft = { ...eligiblePaidPreDispatch, sale_status: 'completed', stock_left: true, status: 'dispatched', driver_id: 1 };
    assert.equal(getOrderAssignmentState(dispatchedStockLeft, 'admin').isStockDispatched, true);
    assert.equal(getOrderAssignmentState(dispatchedStockLeft, 'admin').canAdminAssign, false);
    assert.match(getOrderAssignmentState(dispatchedStockLeft, 'admin').unavailableReason, /left stock/i);

    const unpaid = { ...eligiblePaidPreDispatch, payment_status: 'unpaid', sale_status: 'pending' };
    assert.equal(getOrderAssignmentState(unpaid, 'admin').canAdminAssign, false);
    assert.match(getOrderAssignmentState(unpaid, 'admin').unavailableReason, /payment/i);

    const ownTransport = { delivery_type: 'pickup', transport_option: 'own_transport', payment_status: 'paid', sale_status: 'pending', status: 'pending' };
    assert.equal(getOrderAssignmentState(ownTransport, 'admin').isOwnTransport, true);
    assert.equal(getOrderAssignmentState(ownTransport, 'admin').canAdminAssign, false);

    const delivered = { ...eligiblePaidPreDispatch, sale_status: 'completed', stock_left: true, status: 'delivered', driver_id: 1 };
    assert.equal(getOrderAssignmentState(delivered, 'admin').canAdminAssign, false);
    assert.match(getOrderAssignmentState(delivered, 'admin').unavailableReason, /Delivered/i);

    const cancelled = { ...eligiblePaidPreDispatch, sale_status: 'voided', status: 'cancelled' };
    assert.equal(getOrderAssignmentState(cancelled, 'admin').canAdminAssign, false);
    assert.match(getOrderAssignmentState(cancelled, 'admin').unavailableReason, /cancelled/i);
  });
});
