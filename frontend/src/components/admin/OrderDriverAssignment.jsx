import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { filterOfficialDrivers, getOrderAssignmentState } from '../../utils/driverAssignment';
import { getOrderStatusMeta } from '../../utils/orderStatus';

export default function OrderDriverAssignment({
  order,
  drivers = [],
  isAdmin = false,
  selectedDriverId = '',
  onSelectDriver,
  onAssignDriver,
  busy = false,
  compact = false,
}) {
  const { t } = useTranslation();
  const [isChanging, setIsChanging] = useState(false);

  const officialDrivers = filterOfficialDrivers(drivers);
  const {
    isOwnTransport,
    hasAssignedDriver,
    eligible,
    unavailableReason,
  } = getOrderAssignmentState(order, isAdmin ? 'admin' : 'non_admin');

  const currentCompanyDriverId =
    order?.company_driver_id ||
    officialDrivers.find((d) => d.user_id && Number(d.user_id) === Number(order?.driver_id))?.company_driver_id ||
    null;

  useEffect(() => {
    setIsChanging(false);
  }, [order?.sale_id, order?.driver_id, order?.driver_name]);

  const feeLabel = `ETB ${parseFloat(order?.delivery_fee || 0).toFixed(2)}`;
  const selectedNumeric = selectedDriverId ? Number(selectedDriverId) : null;
  const selectedProfile = selectedNumeric
    ? officialDrivers.find((d) => Number(d.company_driver_id) === selectedNumeric)
    : null;
  const isSameAsCurrent =
    hasAssignedDriver &&
    selectedNumeric !== null &&
    currentCompanyDriverId !== null &&
    Number(currentCompanyDriverId) === selectedNumeric;

  const handleConfirmAssign = async () => {
    if (!selectedNumeric || busy || !onAssignDriver || isSameAsCurrent) return;
    const ok = await onAssignDriver(order.sale_id, selectedNumeric);
    if (ok) {
      setIsChanging(false);
    }
  };

  if (isOwnTransport) {
    return (
      <div
        data-testid={`driver-assignment-card-${order?.sale_id}`}
        className={`rounded-xl bg-slate-950/60 border border-slate-800 ${compact ? 'p-2.5 space-y-1.5' : 'p-3.5 space-y-2'} text-xs`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t('deliveries.transportAndDriver', 'Transport & Driver Assignment')}
          </span>
          <span className="font-semibold text-white">{t('deliveries.feeLabel', 'Fee')}: {feeLabel}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
            {t('checkout.ownTransportFree', 'Own Transport (FREE)')}
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-medium">
            {t('deliveries.notRequired', 'Not Required')}
          </span>
        </div>
        <p className="text-[11px] text-slate-400">
          {t('deliveries.ownTransportNote', 'Customer collects order with own transport. No company driver required.')}
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid={`driver-assignment-card-${order?.sale_id}`}
      className={`rounded-xl bg-slate-950/75 border ${
        hasAssignedDriver ? 'border-cyan-500/35' : 'border-slate-800'
      } ${compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'} text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {t('deliveries.transportAndDriver', 'Transport & Driver Assignment')}
        </span>
        <span className="font-semibold text-white">{t('deliveries.feeLabel', 'Fee')}: {feeLabel}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold">
          {t('deliveries.companyCar', 'BeveraFlow Company Car')}
        </span>
        <span
          className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] border ${
            hasAssignedDriver
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
          }`}
        >
          {hasAssignedDriver ? t('deliveries.assigned', 'Assigned') : t('deliveries.unassigned', 'Unassigned')}
        </span>
        {order?.status && (
          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${getOrderStatusMeta(order).badgeClass}`}>
            {t(`orders.status.${getOrderStatusMeta(order).key}`, getOrderStatusMeta(order).label)}
          </span>
        )}
      </div>

      {hasAssignedDriver ? (
        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-cyan-500/25 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-white">{order.driver_name}</span>
            {order.driver_vehicle && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/30">
                {order.driver_vehicle}
              </span>
            )}
          </div>
          {order.driver_phone && (
            <p className="text-[11px]">
              <a
                href={`tel:${String(order.driver_phone).replace(/\s+/g, '')}`}
                className="text-emerald-300 font-semibold hover:underline"
              >
                {t('common.phone', 'Phone')}: {order.driver_phone}
              </a>
            </p>
          )}
          {eligible && isAdmin && !isChanging && (
            <div className="pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setIsChanging(true);
                  if (onSelectDriver) onSelectDriver(order.sale_id, '');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold disabled:opacity-50"
              >
                {t('deliveries.changeDriver', 'Change Driver')}
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-amber-300">{t('deliveries.noDriverAssigned', 'No company driver assigned yet.')}</p>
      )}

      {eligible && isAdmin && (!hasAssignedDriver || isChanging) && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex flex-col sm:flex-row gap-1.5">
            <select
              aria-label={t('deliveries.selectDriverAria', 'Select driver for Order #{{id}}', { id: order.sale_id })}
              value={selectedDriverId}
              disabled={busy}
              onChange={(e) => onSelectDriver && onSelectDriver(order.sale_id, e.target.value)}
              className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 min-h-[36px] text-xs text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="">{t('deliveries.selectOfficialDriver', 'Select official driver...')}</option>
              {officialDrivers.map((d) => (
                <option key={d.company_driver_id} value={String(d.company_driver_id)}>
                  {d.full_name} — {d.phone} — {d.vehicle_label}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5 shrink-0">
              <button
                type="button"
                disabled={busy || !selectedNumeric || isSameAsCurrent}
                onClick={handleConfirmAssign}
                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? t('deliveries.assigning', 'Assigning...') : hasAssignedDriver ? t('deliveries.saveDriver', 'Save Driver') : t('deliveries.assignDriver', 'Assign Driver')}
              </button>
              {isChanging && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setIsChanging(false);
                    if (onSelectDriver) onSelectDriver(order.sale_id, '');
                  }}
                  className="px-2.5 py-1.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
              )}
            </div>
          </div>
          {isSameAsCurrent && (
            <p className="text-[11px] text-amber-300">
              {t('deliveries.selectDifferentDriver', 'Select a different official driver to reassign this order.')}
            </p>
          )}
          {selectedProfile && !selectedProfile.has_login_account && (
            <p className="text-[11px] text-slate-400">
              {t('deliveries.driverAccountNote', "Note: Set {{name}}'s login credentials in the Fleet Bar above before they sign into the Driver Portal.", { name: selectedProfile.full_name })}
            </p>
          )}
        </div>
      )}

      {unavailableReason && (
        <p className="text-[11px] text-amber-300/90 font-medium">{unavailableReason}</p>
      )}
    </div>
  );
}
