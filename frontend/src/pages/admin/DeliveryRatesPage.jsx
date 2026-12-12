import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  listDeliveryRates,
  createZoneDeliveryRate,
  updateZoneDeliveryRate,
  listCategories,
} from '../../services/api.service';
import { formatETB } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';

export default function DeliveryRatesPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [zoneName, setZoneName] = useState('');
  const [ratePerUnit, setRatePerUnit] = useState('');
  const [editingZone, setEditingZone] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [rRes, cRes] = await Promise.all([
        listDeliveryRates(),
        listCategories({ activeOnly: true }),
      ]);
      if (rRes?.success) {
        setItems(rRes.data || []);
      } else {
        setError(rRes?.message || t('deliveryRates.loadFailed', 'Failed to load delivery rates'));
      }
      if (cRes?.success) {
        setCategories((cRes.data || []).filter((c) => c.is_active !== false));
      } else if (rRes?.success) {
        setError(cRes?.message || t('products.loadCategoriesFailed', 'Failed to load categories'));
      }
    } catch (err) {
      setError(err.message || t('deliveryRates.networkError', 'Network error loading delivery rates'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const zonesSummary = useMemo(() => {
    const map = new Map();
    for (const r of items) {
      const key = String(r.zone || '').trim();
      if (!key) continue;
      const unitFee = Number(r.fee_per_unit ?? r.fee_per_crate ?? 0);
      if (!map.has(key)) {
        map.set(key, {
          zone: key,
          rows: [],
          rate: unitFee,
          minRate: unitFee,
          maxRate: unitFee,
          is_active: r.is_active !== false,
          origin_qebele: r.origin_qebele || 'Qebele 02',
        });
      }
      const entry = map.get(key);
      entry.rows.push(r);
      entry.minRate = Math.min(entry.minRate, unitFee);
      entry.maxRate = Math.max(entry.maxRate, unitFee);
      entry.is_active = entry.is_active || r.is_active !== false;
    }

    return Array.from(map.values())
      .map((z) => {
        const configuredCatIds = new Set(z.rows.map((r) => Number(r.category_id)));
        const missingCategories = categories
          .filter((c) => !configuredCatIds.has(Number(c.category_id)))
          .map((c) => c.name);
        return { ...z, missingCategories };
      })
      .sort((a, b) => a.zone.localeCompare(b.zone, undefined, { numeric: true }));
  }, [items, categories]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const cleanZone = zoneName.trim();
    const numericRate = Number(ratePerUnit);
    if (!cleanZone) {
      setError(t('deliveryRates.zoneRequired', 'Destination Qebele name is required'));
      return;
    }
    if (!Number.isFinite(numericRate) || numericRate < 0) {
      setError(t('deliveryRates.rateNonNegative', 'Rate per Crate/Dozen must be 0 or greater'));
      return;
    }

    setSaving(true);
    try {
      const res = editingZone
        ? await updateZoneDeliveryRate(editingZone, {
            new_zone: cleanZone,
            fee_per_unit: numericRate,
          })
        : await createZoneDeliveryRate({
            zone: cleanZone,
            fee_per_unit: numericRate,
            is_active: true,
          });

      if (res?.success) {
        setSuccessMsg(
          editingZone
            ? t('deliveryRates.updatedZoneRateMsg', 'Updated delivery rate for {{zone}} to {{rate}} per Crate/Dozen.', { zone: cleanZone, rate: formatETB(numericRate) })
            : t('deliveryRates.addedZoneRateMsg', 'Added delivery zone {{zone}} at {{rate}} per Crate/Dozen.', { zone: cleanZone, rate: formatETB(numericRate) })
        );
        setShowForm(false);
        setEditingZone(null);
        setZoneName('');
        setRatePerUnit('');
        await load();
      } else {
        setError(res?.message || t('deliveryRates.saveFailed', 'Failed to save delivery rate'));
      }
    } catch (err) {
      setError(err.message || t('deliveryRates.networkSaveError', 'Network error saving delivery rate'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (zoneObj) => {
    setError('');
    setSuccessMsg('');
    try {
      const res = await updateZoneDeliveryRate(zoneObj.zone, {
        is_active: !zoneObj.is_active,
      });
      if (res?.success) {
        setSuccessMsg(
          !zoneObj.is_active
            ? t('deliveryRates.zoneNowActive', '{{zone}} is now Active.', { zone: zoneObj.zone })
            : t('deliveryRates.zoneNowInactive', '{{zone}} is now Inactive.', { zone: zoneObj.zone })
        );
        await load();
      } else {
        setError(res?.message || t('deliveryRates.statusUpdateFailed', 'Failed to update zone status'));
      }
    } catch (err) {
      setError(err.message || t('deliveryRates.statusUpdateFailed', 'Failed to update zone status'));
    }
  };

  const openEdit = (zoneObj) => {
    setEditingZone(zoneObj.zone);
    setZoneName(zoneObj.zone);
    setRatePerUnit(String(zoneObj.rate));
    setShowForm(true);
    setError('');
    setSuccessMsg('');
  };

  return (
    <AdminPageShell accent="#f97316">
      <PageHeader
        title={t('deliveryRates.pageTitle', 'Qebele Delivery Rates')}
        subtitle={t('deliveryRates.pageSubtitle', 'Configure per-Crate / per-Dozen delivery pricing from our fixed warehouse')}
        fallbackTo="/admin"
        action={
          <button
            type="button"
            onClick={() => {
              setShowForm(!showForm);
              setEditingZone(null);
              setZoneName('');
              setRatePerUnit('');
              setError('');
            }}
            className={
              showForm
                ? 'bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]'
                : 'bg-red-600 hover:bg-red-500 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]'
            }
          >
            {showForm ? t('common.cancel', 'Cancel') : `+ ${t('deliveryRates.addQebeleZone', 'Add Qebele Zone')}`}
          </button>
        }
      />

      {/* Fixed Distributor Reference Location Banner */}
      <div className="mb-5 p-4 rounded-2xl bg-slate-900/80 border border-orange-500/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wider font-bold text-orange-400">
            {t('deliveryRates.fixedOriginHeader', 'Fixed Distributor / Warehouse Location')}
          </p>
          <p className="text-base font-bold text-white mt-0.5">
            {t('deliveryRates.originQebeleTitle', 'Qebele 02 — Reference Origin for All Deliveries')}
          </p>
          <p className="text-xs text-slate-400 mt-0.5">
            {t('deliveryRates.formulaNote', 'Delivery Fee = Sum of (Item Quantity × Destination Rate per Crate/Dozen). Soft Drinks use Crate; Water & Juice use Dozen.')}
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">
          {t('deliveryRates.activeZonesCount', '{{count}} Active Zones', { count: zonesSummary.filter((z) => z.is_active).length })}
        </span>
      </div>

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm mb-4">
          {successMsg}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-slate-900/60 border border-white/10 p-5 mb-6 shadow-xl flex flex-col sm:flex-row flex-wrap items-stretch sm:items-end gap-3"
        >
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              {t('deliveryRates.destinationQebele', 'Destination Qebele')} *
            </label>
            <input
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              placeholder={t('deliveryRates.zonePlaceholder', 'e.g. Qebele 05')}
              required
              className="w-full bg-slate-800/60 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
            />
          </div>

          <div className="w-full sm:w-56">
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
              {t('deliveryRates.ratePerUnitLabel', 'Rate per Crate / Dozen (ETB)')} *
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={ratePerUnit}
              onChange={(e) => setRatePerUnit(e.target.value)}
              placeholder={t('deliveryRates.ratePlaceholder', 'e.g. 30')}
              required
              className="w-full bg-slate-800/60 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-orange-500"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white keep-white px-5 py-2 rounded-lg text-sm font-semibold transition min-h-[40px]"
          >
            {saving ? t('common.saving', 'Saving...') : editingZone ? t('deliveryRates.updateZoneRate', 'Update Zone Rate') : t('deliveryRates.saveZoneRate', 'Save Zone Rate')}
          </button>
        </form>
      )}

      <div className="rounded-2xl bg-slate-900/60 border border-white/5 shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-950/80 border-b border-white/5 text-xs uppercase text-slate-400">
              <tr>
                <th className="py-3.5 px-4">{t('deliveryRates.destinationQebele', 'Destination Qebele')}</th>
                <th className="py-3.5 px-4">{t('deliveryRates.origin', 'Origin')}</th>
                <th className="py-3.5 px-4 text-right">{t('deliveryRates.etbPerUnit', 'ETB per Crate / Dozen')}</th>
                <th className="py-3.5 px-4 text-center">{t('deliveryRates.coverage', 'Coverage')}</th>
                <th className="py-3.5 px-4 text-center">{t('common.status', 'Status')}</th>
                <th className="py-3.5 px-4 text-right">{t('common.actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {loading ? (
                <tr>
                  <td colSpan="6" className="py-10 text-center text-slate-400">
                    {t('deliveryRates.loadingZones', 'Loading delivery zones...')}
                  </td>
                </tr>
              ) : zonesSummary.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-10 text-center text-slate-500">
                    {error ? t('deliveryRates.couldNotLoadZones', 'Delivery zones could not be loaded.') : t('deliveryRates.noZonesConfigured', 'No delivery zones configured yet.')}
                  </td>
                </tr>
              ) : (
                zonesSummary.map((z) => (
                  <tr key={z.zone} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-semibold text-white">{z.zone}</td>
                    <td className="py-3.5 px-4 text-slate-400 text-xs">{z.origin_qebele}</td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-white">
                      {z.minRate === 0 && z.maxRate === 0 ? (
                        <span className="text-emerald-400">{t('deliveryRates.freeRate', 'ETB 0.00 (Free)')}</span>
                      ) : z.minRate === z.maxRate ? (
                        formatETB(z.rate)
                      ) : (
                        `${formatETB(z.minRate)} - ${formatETB(z.maxRate)}`
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center text-xs">
                      {z.missingCategories.length === 0 ? (
                        <span className="text-emerald-400">{t('deliveryRates.allCategoriesCount', 'All {{count}} categories', { count: categories.length })}</span>
                      ) : (
                        <span className="text-amber-400">
                          {t('deliveryRates.missingLabel', 'Missing')}: {z.missingCategories.join(', ')}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                          z.is_active
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {z.is_active ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEdit(z)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
                      >
                        {t('deliveryRates.editRate', 'Edit Rate')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(z)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                          z.is_active
                            ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {z.is_active ? t('common.deactivate', 'Deactivate') : t('common.activate', 'Activate')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPageShell>
  );
}
