import { useState, useEffect, useMemo, useCallback, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from 'recharts';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { getProductImage } from '../../utils/productImages';
import { formatETB, formatDate, formatDateTime } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import { useChartTheme } from '../../utils/chartTheme';
import {
  getStockKpis, getStockByProduct, getStockByBatch,
  getExpiringBatches, getStockMovements,
  listDamageReports, createDamageReport, approveDamage, rejectDamage,
  listAlerts, markAlertRead, listCategories,
} from '../../services/api.service';

// ─── Constants ────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'overview',   labelKey: 'stock.tabs.overview',  fallback: 'Overview',   icon: '📊' },
  { id: 'stock',      labelKey: 'stock.tabs.stock',     fallback: 'Stock',      icon: '📦' },
  { id: 'batches',    labelKey: 'stock.tabs.batches',   fallback: 'Batches',    icon: '🗂️' },
  { id: 'expiry',     labelKey: 'stock.tabs.expiry',    fallback: 'Expiry',     icon: '⏰' },
  { id: 'damage',     labelKey: 'stock.tabs.damage',    fallback: 'Damage',     icon: '🔴' },
  { id: 'movements',  labelKey: 'stock.tabs.movements', fallback: 'Movements',  icon: '🔄' },
  { id: 'alerts',     labelKey: 'stock.tabs.alerts',    fallback: 'Alerts',     icon: '🔔' },
];

const CAT_COLORS = {
  Water:        '#0ea5e9',
  'Soft Drinks': '#ef4444',
  Juice:        '#f59e0b',
  default:      '#8b5cf6',
};

const MOVEMENT_TYPE_LABELS = {
  purchase:            { labelKey: 'stock.movements.purchase',           fallback: 'Purchase',      color: 'bg-sky-500/15 text-sky-300' },
  sale:                { labelKey: 'stock.movements.sale',               fallback: 'Sale',          color: 'bg-green-500/15 text-green-300' },
  void_sale:           { labelKey: 'stock.movements.voidSale',           fallback: 'Void Sale',     color: 'bg-orange-500/15 text-orange-300' },
  void_purchase:       { labelKey: 'stock.movements.voidPurchase',       fallback: 'Void Purchase', color: 'bg-orange-500/15 text-orange-300' },
  damage:              { labelKey: 'stock.movements.damage',             fallback: 'Damage',        color: 'bg-red-500/15 text-red-300' },
  adjustment:          { labelKey: 'stock.movements.adjustment',         fallback: 'Adjustment',    color: 'bg-purple-500/15 text-purple-300' },
  reservation:         { labelKey: 'stock.movements.reservation',        fallback: 'Reservation',   color: 'bg-yellow-500/15 text-yellow-300' },
  release_reservation: { labelKey: 'stock.movements.releaseReservation', fallback: 'Release Rsv.',  color: 'bg-slate-500/15 text-slate-300' },
};

const DAMAGE_STATUS_STYLES = {
  pending:  'bg-yellow-500/15 text-yellow-300 border-yellow-500/30',
  approved: 'bg-green-500/15 text-green-300 border-green-500/30',
  rejected: 'bg-red-500/15 text-red-300 border-red-500/30',
};

// ─── Small helpers ────────────────────────────────────────────────────────────

function catColor(name) {
  return CAT_COLORS[name] || CAT_COLORS.default;
}

function expiryTier(days, t) {
  if (days == null) return { label: t('stock.expiry.noDate', 'No date'), cls: 'text-slate-400' };
  if (days < 0)   return { label: t('stock.expiry.expiredAgo', 'Expired {{days}}d ago', { days: Math.abs(days) }), cls: 'text-red-400 font-semibold' };
  if (days <= 14) return { label: t('stock.expiry.criticalDays', '{{days}}d (Critical)', { days }), cls: 'text-red-400 font-semibold' };
  if (days <= 30) return { label: t('stock.expiry.warningDays', '{{days}}d (Warning)', { days }), cls: 'text-orange-400 font-semibold' };
  if (days <= 60) return { label: `${days}d`, cls: 'text-yellow-400' };
  return { label: `${days}d`, cls: 'text-green-400' };
}

function stockStatusBadge(qty, reorder, t) {
  if (qty === 0 || qty == null) {
    return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/15 text-red-400 border border-red-500/30">{t('stock.status.outOfStock', 'Out of Stock')}</span>;
  }
  if (reorder && qty < reorder) {
    return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-500/15 text-yellow-400 border border-yellow-500/30">{t('stock.status.lowStock', 'Low Stock')}</span>;
  }
  return <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/15 text-green-400 border border-green-500/30">{t('stock.status.healthy', 'Healthy')}</span>;
}

function catBadge(cat) {
  const color = catColor(cat);
  return (
    <span
      className="px-2 py-0.5 rounded-full text-xs font-medium border"
      style={{ background: `${color}18`, color, borderColor: `${color}40` }}
    >{cat}</span>
  );
}

// ─── Skeleton ────────────────────────────────────────────────────────────────

function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded bg-white/5 ${className}`} />;
}

// ─── Toast ───────────────────────────────────────────────────────────────────

function ToastContainer({ toasts }) {
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`pointer-events-auto px-4 py-3 rounded-xl shadow-2xl text-sm font-medium flex items-center gap-2 transition-all
            ${t.type === 'error'   ? 'bg-red-50 border border-red-300 text-red-900 dark:bg-red-900 dark:border-red-700 dark:text-red-100'
            : t.type === 'warning' ? 'bg-amber-50 border border-amber-300 text-amber-900 dark:bg-yellow-900 dark:border-yellow-700 dark:text-yellow-100'
            : 'bg-white border border-slate-300 text-slate-900 dark:bg-slate-800 dark:border-slate-600 dark:text-white'}`}
        >
          {t.type === 'error' ? '✗' : t.type === 'warning' ? '⚠' : '✓'} {t.msg}
        </div>
      ))}
    </div>
  );
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────

function ConfirmDialog({ open, message, detail, confirmLabel, destructive = false, onConfirm, onCancel }) {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl">
        <h3 className="text-white font-semibold text-lg mb-2">{t('common.confirmAction', 'Confirm Action')}</h3>
        <p className="text-slate-300 text-sm mb-1">{message}</p>
        {detail && <p className="text-slate-400 text-xs mt-1">{detail}</p>}
        <div className="flex gap-3 mt-6 justify-end">
          <button onClick={onCancel} className="px-4 py-2 rounded-lg text-sm bg-slate-700 text-slate-200 hover:bg-slate-600 transition">
            {t('common.cancel', 'Cancel')}
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition text-white keep-white
              ${destructive ? 'bg-red-600 hover:bg-red-500' : 'bg-blue-600 hover:bg-blue-500'}`}
          >
            {confirmLabel || t('common.confirm', 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({ label, value, sub, icon, accent = '#3b82f6', loading, onClick, active = false }) {
  const { t } = useTranslation();
  const interactive = typeof onClick === 'function';
  return (
    <div
      onClick={onClick}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onKeyDown={interactive ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      className={`rounded-xl border p-4 flex flex-col gap-1 transition-all duration-200 ${
        interactive ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg select-none' : ''
      } ${active ? 'ring-2 shadow-lg' : ''}`}
      style={{
        background: active ? `${accent}1c` : `${accent}0d`,
        borderColor: active ? accent : `${accent}30`,
        boxShadow: active ? `0 0 24px ${accent}25` : undefined,
        '--tw-ring-color': active ? accent : undefined,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-slate-400 text-xs font-medium uppercase tracking-wider">{label}</span>
        <span className="text-lg">{icon}</span>
      </div>
      {loading
        ? <Skeleton className="h-7 w-24 mt-1" />
        : <div className="text-2xl font-bold text-white mt-1" style={{ color: accent }}>{value ?? '—'}</div>
      }
      <div className="flex items-center justify-between gap-2 mt-0.5">
        {sub && <div className="text-xs text-slate-500">{sub}</div>}
        {interactive && (
          <span className="text-[11px] font-medium ml-auto" style={{ color: accent }}>
            {active ? t('stock.hideDetails', 'Hide details ▲') : t('stock.viewDetails', 'View details ▾')}
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Recharts Custom Tooltip ──────────────────────────────────────────────────

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-xl p-3 text-xs shadow-xl">
      <p className="text-slate-300 font-medium mb-1">{label}</p>
      {payload.map((p, i) => {
        const unit = p.payload?.unit ? ` ${p.payload.unit}` : '';
        return (
          <p key={i} style={{ color: p.fill || p.color }}>
            {p.name}: {p.value}{unit}
          </p>
        );
      })}
    </div>
  );
}

// ─── Damage Modal ─────────────────────────────────────────────────────────────

function DamageModal({ open, products, batches, onClose, onSubmit, loading }) {
  const { t } = useTranslation();
  const [selProduct, setSelProduct] = useState('');
  const [selBatch, setSelBatch]     = useState('');
  const [qty, setQty]               = useState('');
  const [reason, setReason]         = useState('');

  const availBatches = useMemo(() =>
    batches.filter(b => !selProduct || String(b.product_id) === selProduct && b.quantity_on_hand > 0),
    [batches, selProduct]
  );

  const selBatchData = batches.find(b => String(b.batch_id) === selBatch);
  const maxQty = selBatchData?.quantity_on_hand ?? 0;

  function handleSubmit(e) {
    e.preventDefault();
    if (!selBatch || !qty || !reason.trim()) return;
    onSubmit({
      batch_id:   parseInt(selBatch, 10),
      product_id: parseInt(selProduct || selBatchData?.product_id, 10),
      quantity:   parseInt(qty, 10),
      reason:     reason.trim(),
    });
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-md w-full mx-4 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-white font-semibold text-lg">{t('damages.reportDamage', 'Report Damage')}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-xl transition">✕</button>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Product select */}
          <div>
            <label className="block text-sm text-slate-400 mb-1">{t('products.productName', 'Product')}</label>
            <select
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-red-500"
              value={selProduct}
              onChange={e => { setSelProduct(e.target.value); setSelBatch(''); setQty(''); }}
            >
              <option value="">{t('stock.allProducts', 'All Products')}</option>
              {products.map(p => (
                <option key={p.product_id} value={p.product_id}>{p.product_name}</option>
              ))}
            </select>
          </div>
          {/* Batch select */}
          <div>
            <label className="block text-sm text-slate-400 mb-1">{t('stock.batchRequired', 'Batch *')}</label>
            <select
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-red-500"
              value={selBatch}
              onChange={e => { setSelBatch(e.target.value); setQty(''); }}
              required
            >
              <option value="">{t('stock.selectBatch', 'Select batch...')}</option>
              {availBatches.map(b => (
                <option key={b.batch_id} value={b.batch_id}>
                  {t('dashboard.batchNumber', 'Batch #{{id}}', { id: b.batch_id })} — {b.product_name} · {b.quantity_on_hand} {b.stock_unit} · {t('stock.expShort', 'Exp')}: {b.expiry_date ? formatDate(b.expiry_date) : t('common.na', 'N/A')}
                </option>
              ))}
            </select>
          </div>
          {/* Quantity */}
          <div>
            <label className="block text-sm text-slate-400 mb-1">
              {t('stock.quantityRequired', 'Quantity *')} {selBatchData ? <span className="text-xs text-slate-500">({t('stock.maxQtyHint', 'max {{max}} {{unit}}', { max: maxQty, unit: selBatchData.stock_unit })})</span> : null}
            </label>
            <input
              type="number" min="1" max={maxQty || undefined}
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-red-500"
              value={qty}
              onChange={e => setQty(e.target.value)}
              required
              disabled={!selBatch}
            />
          </div>
          {/* Reason */}
          <div>
            <label className="block text-sm text-slate-400 mb-1">{t('damages.reasonRequired', 'Reason *')}</label>
            <textarea
              className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-red-500 resize-none"
              rows={3}
              placeholder={t('damages.describeDamagePlaceholder', 'Describe the damage...')}
              value={reason}
              onChange={e => setReason(e.target.value)}
              required
            />
          </div>
          <div className="flex gap-3 justify-end mt-2">
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm bg-slate-700 text-slate-200 hover:bg-slate-600 transition">
              {t('common.cancel', 'Cancel')}
            </button>
            <button type="submit" disabled={loading}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-500 text-white keep-white transition disabled:opacity-50">
              {loading ? t('common.submitting', 'Submitting…') : t('damages.reportDamage', 'Report Damage')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function StockPage() {
  const { t } = useTranslation();
  const chartTheme = useChartTheme();
  const { user } = useAuth();
  const canViewCosts = user?.role !== 'staff';
  const canApproveDamages = user?.role !== 'staff';
  const [activeTab, setActiveTab] = useState('overview');
  const [toasts, setToasts]       = useState([]);
  const [confirm, setConfirm]     = useState(null); // { message, detail, label, destructive, onConfirm }

  // Data state
  const [kpis,       setKpis]       = useState(null);
  const [stockByPrd, setStockByPrd] = useState([]);
  const [batches,    setBatches]    = useState([]);
  const [expiring,   setExpiring]   = useState([]);
  const [movements,  setMovements]  = useState([]);
  const [damages,       setDamages]       = useState([]);
  const [alerts,        setAlerts]        = useState([]);
  const [allCategories, setAllCategories] = useState([
    { name: 'Water', category_unit: 'Dozen' },
    { name: 'Soft Drinks', category_unit: 'Crate' },
    { name: 'Juice', category_unit: 'Dozen' },
  ]);

  // Loading
  const [loadKpis,      setLoadKpis]      = useState(true);
  const [loadStock,     setLoadStock]     = useState(true);
  const [loadBatches,   setLoadBatches]   = useState(true);
  const [loadExpiring,  setLoadExpiring]  = useState(true);
  const [loadMovements, setLoadMovements] = useState(true);
  const [loadDamages,   setLoadDamages]   = useState(true);
  const [loadAlerts,    setLoadAlerts]    = useState(true);

  // UI filters
  const [stockSearch,       setStockSearch]       = useState('');
  const [stockCatFilter,    setStockCatFilter]     = useState('');
  const [batchSearch,       setBatchSearch]        = useState('');
  const [movTypeFilter,     setMovTypeFilter]      = useState('');
  const [movFromDate,       setMovFromDate]        = useState('');
  const [movToDate,         setMovToDate]          = useState('');
  const [damageStatusFilter, setDamageStatusFilter] = useState('');
  const [chartCatFilter,    setChartCatFilter]     = useState('');
  const [selectedCategory,  setSelectedCategory]   = useState(null);
  const [expandedBatch,     setExpandedBatch]      = useState(null);

  // Damage modal
  const [damageModal,  setDamageModal]  = useState(false);
  const [damageBusy,   setDamageBusy]  = useState(false);

  // Toast helper
  const toast = useCallback((msg, type = 'success') => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500);
  }, []);

  // ── Load data ──────────────────────────────────────────────────────────────

  async function loadKpisData() {
    setLoadKpis(true);
    try {
      const r = await getStockKpis();
      if (r.success) setKpis(r.data);
      else toast(r.message || t('stock.toast.loadKpisError', 'Failed to load KPIs'), 'error');
    } catch { toast(t('stock.toast.loadKpisError', 'Failed to load KPIs'), 'error'); }
    finally { setLoadKpis(false); }
  }

  async function loadStockData() {
    setLoadStock(true);
    try {
      const r = await getStockByProduct();
      if (r.success) setStockByPrd(r.data);
    } catch { toast(t('stock.toast.loadStockError', 'Failed to load stock'), 'error'); }
    finally { setLoadStock(false); }
  }

  async function loadBatchData() {
    setLoadBatches(true);
    try {
      const r = await getStockByBatch();
      if (r.success) setBatches(r.data);
    } catch { toast(t('stock.toast.loadBatchesError', 'Failed to load batches'), 'error'); }
    finally { setLoadBatches(false); }
  }

  async function loadExpiryData() {
    setLoadExpiring(true);
    try {
      const r = await getExpiringBatches(60);
      if (r.success) setExpiring(r.data);
    } catch { toast(t('stock.toast.loadExpiryError', 'Failed to load expiry data'), 'error'); }
    finally { setLoadExpiring(false); }
  }

  async function loadMovementsData() {
    setLoadMovements(true);
    try {
      const params = new URLSearchParams();
      if (movTypeFilter) params.append('movement_type', movTypeFilter);
      if (movFromDate)   params.append('from_date', movFromDate);
      if (movToDate)     params.append('to_date', movToDate);
      params.append('limit', '300');
      const r = await getStockMovements(params.toString());
      if (r.success) setMovements(r.data);
    } catch { toast(t('stock.toast.loadMovementsError', 'Failed to load movements'), 'error'); }
    finally { setLoadMovements(false); }
  }

  async function loadDamagesData() {
    setLoadDamages(true);
    try {
      const r = await listDamageReports(damageStatusFilter);
      if (r.success) setDamages(r.data);
    } catch { toast(t('stock.toast.loadDamagesError', 'Failed to load damage reports'), 'error'); }
    finally { setLoadDamages(false); }
  }

  async function loadAlertsData() {
    setLoadAlerts(true);
    try {
      const r = await listAlerts();
      if (r.success) setAlerts(r.data);
    } catch { toast(t('stock.toast.loadAlertsError', 'Failed to load alerts'), 'error'); }
    finally { setLoadAlerts(false); }
  }

  async function loadCategoriesData() {
    try {
      const r = await listCategories();
      if (r.success && Array.isArray(r.data) && r.data.length > 0) {
        setAllCategories(r.data);
      }
    } catch { /* keep fallback core categories */ }
  }

  // Initial load
  useEffect(() => {
    loadCategoriesData();
    loadKpisData();
    loadStockData();
    loadBatchData();
    loadExpiryData();
    loadDamagesData();
    loadAlertsData();
    loadMovementsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload movements on filter change
  useEffect(() => {
    if (activeTab === 'movements') loadMovementsData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movTypeFilter, movFromDate, movToDate, activeTab]);

  // Reload damages on filter change
  useEffect(() => {
    if (activeTab === 'damage') loadDamagesData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [damageStatusFilter, activeTab]);

  // ── Actions ────────────────────────────────────────────────────────────────

  async function handleApproveDamage(damageId, productName, qty, unit) {
    setConfirm({
      message: t('damages.confirmApproveMsg', 'Approve damage report for {{product}}?', { product: productName }),
      detail: t('damages.confirmApproveDetail', 'This will permanently deduct {{qty}} {{unit}} from the batch stock. This cannot be undone.', { qty, unit }),
      confirmLabel: t('damages.approveAndDeduct', 'Approve & Deduct'),
      destructive: true,
      onConfirm: async () => {
        setConfirm(null);
        try {
          const r = await approveDamage(damageId);
          if (r.success) {
            toast(t('damages.approvedSuccess', 'Damage approved. Stock deducted.'));
            loadDamagesData(); loadBatchData(); loadKpisData(); loadStockData();
          } else toast(r.message || t('damages.approvalFailed', 'Approval failed'), 'error');
        } catch { toast(t('damages.approvalFailed', 'Approval failed'), 'error'); }
      },
    });
  }

  async function handleRejectDamage(damageId) {
    setConfirm({
      message: t('damages.confirmRejectMsg', 'Reject this damage report?'),
      detail: t('damages.confirmRejectDetail', 'The report will be marked rejected. No stock will be deducted.'),
      confirmLabel: t('damages.reject', 'Reject'),
      destructive: false,
      onConfirm: async () => {
        setConfirm(null);
        try {
          const r = await rejectDamage(damageId);
          if (r.success) { toast(t('damages.rejectedSuccess', 'Damage report rejected.')); loadDamagesData(); }
          else toast(r.message || t('damages.rejectionFailed', 'Rejection failed'), 'error');
        } catch { toast(t('damages.rejectionFailed', 'Rejection failed'), 'error'); }
      },
    });
  }

  async function handleDamageSubmit(data) {
    setDamageBusy(true);
    try {
      const r = await createDamageReport(data);
      if (r.success) {
        toast(t('damages.createdSuccess', 'Damage report created. Awaiting approval.'));
        setDamageModal(false);
        loadDamagesData(); loadKpisData();
      } else toast(r.message || t('damages.createFailed', 'Failed to create report'), 'error');
    } catch { toast(t('damages.createFailed', 'Failed to create damage report'), 'error'); }
    finally { setDamageBusy(false); }
  }

  async function handleMarkAlertRead(alertId) {
    try {
      await markAlertRead(alertId);
      setAlerts(prev => prev.map(a => a.alert_id === alertId ? { ...a, is_read: true } : a));
    } catch { toast(t('stock.toast.markAlertError', 'Failed to mark alert as read'), 'error'); }
  }

  // ── Derived / filtered data ────────────────────────────────────────────────

  const categories = useMemo(() => {
    const set = new Set(allCategories.map(c => c.name).filter(Boolean));
    stockByPrd.forEach(p => { if (p.category_name) set.add(p.category_name); });
    return [...set];
  }, [allCategories, stockByPrd]);

  const filteredStock = useMemo(() => {
    return stockByPrd.filter(p => {
      const matchSearch = !stockSearch || p.product_name?.toLowerCase().includes(stockSearch.toLowerCase()) || p.brand_name?.toLowerCase().includes(stockSearch.toLowerCase());
      const matchCat    = !stockCatFilter || p.category_name === stockCatFilter;
      return matchSearch && matchCat;
    });
  }, [stockByPrd, stockSearch, stockCatFilter]);

  const filteredBatches = useMemo(() => {
    return batches.filter(b =>
      !batchSearch ||
      b.product_name?.toLowerCase().includes(batchSearch.toLowerCase()) ||
      b.purchase_reference?.toLowerCase().includes(batchSearch.toLowerCase()) ||
      b.supplier_name?.toLowerCase().includes(batchSearch.toLowerCase()) ||
      String(b.batch_id).includes(batchSearch)
    );
  }, [batches, batchSearch]);

  // Chart: stock by category (always includes Water, Soft Drinks, Juice)
  const stockByCatData = useMemo(() => {
    const agg = {};
    allCategories.forEach(c => {
      if (c.name) {
        agg[c.name] = {
          name: c.name,
          quantity: 0,
          value: 0,
          unit: c.category_unit || '',
          productCount: 0,
        };
      }
    });
    stockByPrd.forEach(p => {
      const cat = p.category_name || 'Unknown';
      if (!agg[cat]) agg[cat] = { name: cat, quantity: 0, value: 0, unit: p.unit || '', productCount: 0 };
      agg[cat].quantity     += Number(p.quantity_on_hand) || 0;
      agg[cat].value        += Number(p.total_stock_value) || 0;
      agg[cat].productCount += 1;
      if (!agg[cat].unit && p.unit) agg[cat].unit = p.unit;
    });
    return Object.values(agg);
  }, [allCategories, stockByPrd]);

  // Chart: stock by product (filtered by category, includes category color & unit)
  const stockByProductChartData = useMemo(() => {
    return stockByPrd
      .filter(p => !chartCatFilter || p.category_name === chartCatFilter)
      .map(p => ({
        name: p.product_name,
        qty: Number(p.quantity_on_hand) || 0,
        unit: p.unit || '',
        category: p.category_name || '',
      }))
      .slice(0, 20);
  }, [stockByPrd, chartCatFilter]);

  // Status distribution for pie
  const stockStatusData = useMemo(() => {
    let healthy = 0, low = 0, out = 0, nearExpiry = 0, expired = 0;
    stockByPrd.forEach(p => {
      const qty = Number(p.quantity_on_hand) || 0;
      if (qty === 0) { out++; return; }
      if (p.reorder_level && qty < p.reorder_level) { low++; return; }
      healthy++;
    });
    // Also factor expiring batches
    expiring.forEach(b => {
      if ((b.days_until_expiry ?? 999) < 0) expired++;
      else nearExpiry++;
    });
    return [
      { name: t('stock.status.healthy', 'Healthy'),       value: healthy,    color: '#22c55e' },
      { name: t('stock.status.lowStock', 'Low Stock'),    value: low,        color: '#eab308' },
      { name: t('stock.status.out', 'Out'),               value: out,        color: '#ef4444' },
      { name: t('stock.status.nearExpiry', 'Near Expiry'), value: nearExpiry, color: '#f97316' },
      { name: t('stock.status.expired', 'Expired'),       value: expired,    color: '#dc2626' },
    ].filter(d => d.value > 0);
  }, [stockByPrd, expiring, t]);

  // Unread alert count
  const unreadAlerts = alerts.filter(a => !a.is_read).length;
  const pendingDamages = damages.filter(d => d.status === 'pending').length;

  // Products list (deduplicated) for damage modal
  const productList = useMemo(() => {
    const seen = new Set();
    return batches
      .filter(b => { if (seen.has(b.product_id)) return false; seen.add(b.product_id); return true; })
      .map(b => ({ product_id: b.product_id, product_name: b.product_name }));
  }, [batches]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <AdminPageShell>
      <PageHeader
        title={t('stock.title', 'Stock Management')}
        subtitle={t('stock.subtitle', 'Inventory overview, batch tracking, expiry and damage management')}
      />

      {/* Tab Bar */}
      <div className="flex gap-1 overflow-x-auto pb-1 mb-6 border-b border-slate-700/60">
        {TABS.map(tab => {
          const badge =
            tab.id === 'alerts'   ? unreadAlerts  :
            tab.id === 'damage'   ? pendingDamages : 0;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-t-lg whitespace-nowrap transition relative
                ${activeTab === tab.id
                  ? 'bg-slate-800 text-white border-b-2 border-red-500'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'}`}
            >
              <span>{tab.icon}</span> {t(tab.labelKey, tab.fallback)}
              {badge > 0 && (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white keep-white leading-none">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Overview Tab ─────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              loading={loadKpis}
              label={t('stock.kpi.waterStock', 'Water Stock')}
              value={kpis ? `${kpis.water_dozens ?? 0} ${t('stock.unitDozen', 'Dozen')}` : null}
              icon="💧"
              accent="#0ea5e9"
              sub={t('stock.kpi.activeWaterBatches', 'Active Water batches')}
              active={selectedCategory === 'Water'}
              onClick={() => setSelectedCategory(prev => prev === 'Water' ? null : 'Water')}
            />
            <KpiCard
              loading={loadKpis}
              label={t('stock.kpi.softDrinks', 'Soft Drinks')}
              value={kpis ? `${kpis.soft_drinks_crates ?? 0} ${t('stock.unitCrate', 'Crate')}` : null}
              icon="🥤"
              accent="#ef4444"
              sub={t('stock.kpi.activeSoftDrinkBatches', 'Active Soft Drink batches')}
              active={selectedCategory === 'Soft Drinks'}
              onClick={() => setSelectedCategory(prev => prev === 'Soft Drinks' ? null : 'Soft Drinks')}
            />
            <KpiCard
              loading={loadKpis}
              label={t('stock.kpi.juiceStock', 'Juice Stock')}
              value={kpis ? `${kpis.juice_dozens ?? 0} ${t('stock.unitDozen', 'Dozen')}` : null}
              icon="🍹"
              accent="#f59e0b"
              sub={t('stock.kpi.activeJuiceBatches', 'Active Juice batches')}
              active={selectedCategory === 'Juice'}
              onClick={() => setSelectedCategory(prev => prev === 'Juice' ? null : 'Juice')}
            />
            {canViewCosts && (
              <KpiCard loading={loadKpis} label={t('stock.kpi.inventoryValue', 'Inventory Value')} value={kpis ? formatETB(kpis.total_inventory_value) : null} icon="💰" accent="#8b5cf6" sub={t('stock.kpi.costOfAllStock', 'Cost of all stock')} />
            )}
            <KpiCard loading={loadKpis} label={t('reports.activeProducts', 'Active Products')} value={kpis?.active_products} icon="📦" accent="#06b6d4" sub={t('stock.kpi.productVariants', 'Product variants')} />
            <KpiCard loading={loadKpis} label={t('stock.status.lowStock', 'Low Stock')} value={kpis?.low_stock_count} icon="⚠️" accent="#f59e0b" sub={t('stock.kpi.belowReorderLevel', 'Below reorder level')} />
            <KpiCard loading={loadKpis} label={t('stock.status.nearExpiry', 'Near Expiry')} value={kpis?.near_expiry_batches} icon="⏰" accent="#f97316" sub={t('stock.kpi.within60Days', 'Within 60 days')} />
            <KpiCard loading={loadKpis} label={t('stock.kpi.pendingDamages', 'Pending Damages')} value={kpis?.pending_damage_reports} icon="🔴" accent="#ef4444" sub={t('stock.kpi.awaitingApproval', 'Awaiting approval')} />
          </div>

          {/* Interactive Category Hierarchy Drill-Down */}
          {selectedCategory && (
            <CategoryHierarchyPanel
              categoryName={selectedCategory}
              categoryMeta={allCategories.find(c => c.name === selectedCategory)}
              products={stockByPrd.filter(p => p.category_name === selectedCategory)}
              batches={batches}
              onClose={() => setSelectedCategory(null)}
              onViewInStockTab={() => {
                setStockCatFilter(selectedCategory);
                setActiveTab('stock');
              }}
            />
          )}

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Stock by Category */}
            <div className="bg-slate-800/50 border border-slate-700/60 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h3 className="text-white font-semibold">{t('stock.chart.qtyByCategory', 'Stock Quantity by Category')}</h3>
                <span className="text-xs text-slate-400">{t('stock.chart.clickBarHierarchy', 'Click a bar to inspect hierarchy')}</span>
              </div>
              {loadStock
                ? <Skeleton className="h-56 w-full" />
                : stockByCatData.length === 0
                ? <div className="h-56 flex items-center justify-center text-slate-500 text-sm">{t('stock.noStockData', 'No stock data')}</div>
                : (
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart
                      data={stockByCatData}
                      margin={{ top: 0, right: 10, left: 0, bottom: 0 }}
                      onClick={(state) => {
                        const clicked = state?.activeLabel;
                        if (clicked) setSelectedCategory(prev => prev === clicked ? null : clicked);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                      <XAxis dataKey="name" tick={{ fill: chartTheme.axisFill, fontSize: 12 }} />
                      <YAxis tick={{ fill: chartTheme.axisFill, fontSize: 12 }} />
                      <ReTooltip content={<ChartTooltip />} />
                      <Bar dataKey="quantity" name={t('reports.qtyCol', 'Qty')} radius={[4, 4, 0, 0]} className="cursor-pointer">
                        {stockByCatData.map((e, i) => (
                          <Cell key={i} fill={catColor(e.name)} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )
              }
              <p className="text-xs text-slate-500 mt-2">{t('stock.chart.unitsFootnote', '* Units are category-specific: Water & Juice = Dozens, Soft Drinks = Crates')}</p>
            </div>

            {/* Stock Status Pie */}
            <div className="bg-slate-800/50 border border-slate-700/60 rounded-2xl p-5">
              <h3 className="text-white font-semibold mb-4">{t('stock.chart.statusDistribution', 'Stock Status Distribution')}</h3>
              {(loadStock || loadExpiring)
                ? <Skeleton className="h-56 w-full" />
                : stockStatusData.length === 0
                ? <div className="h-56 flex items-center justify-center text-slate-500 text-sm">{t('common.noData', 'No data')}</div>
                : (
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={stockStatusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name}: ${value}`}>
                        {stockStatusData.map((e, i) => <Cell key={i} fill={e.color} />)}
                      </Pie>
                      <Legend wrapperStyle={{ color: chartTheme.axisFill, fontSize: 12 }} />
                      <ReTooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                )
              }
            </div>
          </div>

          {/* Charts Row 2: Stock by Product */}
          <div className="bg-slate-800/50 border border-slate-700/60 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div>
                <h3 className="text-white font-semibold">{t('stock.chart.qtyByProduct', 'Stock Quantity by Product')}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {stockByCatData.map(c => `${c.name}: ${c.quantity} ${c.unit || ''} (${t('stock.productCountParens', '{{count}} products', { count: c.productCount })})`).join(' · ')}
                </p>
              </div>
              <select
                className="bg-slate-700 border border-slate-600 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none"
                value={chartCatFilter}
                onChange={e => setChartCatFilter(e.target.value)}
              >
                <option value="">{t('products.allCategories', 'All Categories')}</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {loadStock
              ? <Skeleton className="h-56 w-full" />
              : stockByProductChartData.length === 0
              ? (
                <div className="h-44 flex flex-col items-center justify-center text-slate-400 text-sm gap-1">
                  <span className="text-2xl">{chartCatFilter === 'Juice' ? '🍹' : chartCatFilter === 'Water' ? '💧' : '📦'}</span>
                  <span>
                    {chartCatFilter
                      ? t('stock.chart.noCategoryProducts', 'No products registered under {{category}} ({{unit}}) yet.', { category: chartCatFilter, unit: allCategories.find(c => c.name === chartCatFilter)?.category_unit || 'Dozen' })
                      : t('stock.chart.noProductStockData', 'No product stock data available')}
                  </span>
                </div>
              )
              : (
                <ResponsiveContainer width="100%" height={Math.max(220, stockByProductChartData.length * 32)}>
                  <BarChart data={stockByProductChartData} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fill: chartTheme.axisFill, fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" width={130} tick={{ fill: chartTheme.axisFill, fontSize: 11 }} />
                    <ReTooltip content={<ChartTooltip />} />
                    <Bar dataKey="qty" name={t('stock.chart.qtyOnHand', 'Qty on Hand')} radius={[0, 4, 4, 0]}>
                      {stockByProductChartData.map((e, i) => (
                        <Cell key={i} fill={catColor(e.category)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )
            }
          </div>
        </div>
      )}

      {/* ── Stock Tab ─────────────────────────────────────────────────────────── */}
      {activeTab === 'stock' && (
        <div className="space-y-5">
          {/* Filters */}
          <div className="flex flex-wrap gap-3 items-center">
            <input
              type="text"
              placeholder={t('stock.searchProductsBrands', 'Search products, brands…')}
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm w-56 focus:outline-none focus:border-red-500"
              value={stockSearch}
              onChange={e => setStockSearch(e.target.value)}
            />
            <select
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none"
              value={stockCatFilter}
              onChange={e => setStockCatFilter(e.target.value)}
            >
              <option value="">{t('products.allCategories', 'All Categories')}</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <span className="text-slate-500 text-sm">{t('stock.productsCount', '{{count}} products', { count: filteredStock.length })}</span>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-700/60">
            <table className="w-full text-sm">
              <thead className="bg-slate-800/80">
                <tr>
                  {[
                    t('products.productName', 'Product'),
                    t('products.category', 'Category'),
                    t('products.brand', 'Brand'),
                    t('stock.sizeContainer', 'Size / Container'),
                    t('stock.unitCol', 'Unit'),
                    t('stock.onHandCol', 'On Hand'),
                    t('stock.reorderCol', 'Reorder'),
                    t('common.status', 'Status'),
                    t('stock.valueCol', 'Value'),
                  ].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {loadStock
                  ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 9 }).map((__, j) => (
                        <td key={j} className="px-4 py-3"><Skeleton className="h-4 w-20" /></td>
                      ))}
                    </tr>
                  ))
                  : filteredStock.length === 0
                  ? (
                    <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-500">{t('products.noProductsFound', 'No products found')}</td></tr>
                  )
                  : filteredStock.map(p => (
                    <tr key={p.product_id} className="hover:bg-slate-700/20 transition">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={getProductImage(p.product_name, p.category_name, p.image_url)}
                            alt={p.product_name}
                            className="w-8 h-8 rounded-lg object-cover bg-slate-700 flex-shrink-0"
                            onError={e => { e.target.style.display = 'none'; }}
                          />
                          <span className="text-white font-medium">{p.product_name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">{catBadge(p.category_name)}</td>
                      <td className="px-4 py-3 text-slate-300">{p.brand_name}</td>
                      <td className="px-4 py-3 text-slate-300">{[p.size, p.container].filter(Boolean).join(' / ') || '—'}</td>
                      <td className="px-4 py-3 text-slate-300">{p.unit || '—'}</td>
                      <td className="px-4 py-3 text-white font-semibold">{p.quantity_on_hand ?? 0}</td>
                      <td className="px-4 py-3 text-slate-400">{p.reorder_level ?? '—'}</td>
                      <td className="px-4 py-3">{stockStatusBadge(p.quantity_on_hand, p.reorder_level, t)}</td>
                      <td className="px-4 py-3 text-slate-300">{p.total_stock_value ? formatETB(p.total_stock_value) : '—'}</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Batches Tab ───────────────────────────────────────────────────────── */}
      {activeTab === 'batches' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 items-center">
            <input
              type="text"
              placeholder={t('stock.searchBatchPlaceholder', 'Search product, supplier, batch #, ref…')}
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm w-72 focus:outline-none focus:border-red-500"
              value={batchSearch}
              onChange={e => setBatchSearch(e.target.value)}
            />
            <span className="text-slate-500 text-sm">{t('stock.batchesCount', '{{count}} batches', { count: filteredBatches.length })}</span>
            <button
              onClick={loadBatchData}
              className="ml-auto px-3 py-2 rounded-lg text-sm bg-slate-700 text-slate-200 hover:bg-slate-600 transition"
            >↺ {t('common.refresh', 'Refresh')}</button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700/60">
            <table className="w-full text-sm">
              <thead className="bg-slate-800/80">
                <tr>
                  {(canViewCosts
                    ? [
                        t('stock.col.batch', 'Batch'),
                        t('products.productName', 'Product'),
                        t('products.category', 'Category'),
                        t('stock.col.purchaseRef', 'Purchase Ref'),
                        t('suppliers.supplierCol', 'Supplier'),
                        t('stock.col.expiry', 'Expiry'),
                        t('stock.col.received', 'Received'),
                        t('stock.col.sold', 'Sold'),
                        t('stock.col.damaged', 'Damaged'),
                        t('stock.onHandCol', 'On Hand'),
                        t('stock.col.unitCost', 'Unit Cost'),
                        t('stock.valueCol', 'Value'),
                        t('common.status', 'Status'),
                      ]
                    : [
                        t('stock.col.batch', 'Batch'),
                        t('products.productName', 'Product'),
                        t('products.category', 'Category'),
                        t('stock.col.purchaseRef', 'Purchase Ref'),
                        t('suppliers.supplierCol', 'Supplier'),
                        t('stock.col.expiry', 'Expiry'),
                        t('stock.col.received', 'Received'),
                        t('stock.col.sold', 'Sold'),
                        t('stock.col.damaged', 'Damaged'),
                        t('stock.onHandCol', 'On Hand'),
                        t('common.status', 'Status'),
                      ]
                  ).map(h => (
                    <th key={h} className="px-3 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {loadBatches
                  ? Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: canViewCosts ? 13 : 11 }).map((__, j) => (
                        <td key={j} className="px-3 py-3"><Skeleton className="h-4 w-16" /></td>
                      ))}
                    </tr>
                  ))
                  : filteredBatches.length === 0
                  ? <tr><td colSpan={canViewCosts ? 13 : 11} className="px-4 py-10 text-center text-slate-500">{t('stock.noBatchesFound', 'No batches found')}</td></tr>
                  : filteredBatches.map(b => {
                    const exp = expiryTier(b.days_to_expiry, t);
                    const isExpanded = expandedBatch === b.batch_id;
                    return (
                      <Fragment key={b.batch_id}>
                        <tr
                          className={`hover:bg-slate-700/20 transition cursor-pointer ${isExpanded ? 'bg-slate-700/10' : ''}`}
                          onClick={() => setExpandedBatch(isExpanded ? null : b.batch_id)}
                        >
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5">
                              <span className="text-white font-mono font-semibold">#{b.batch_id}</span>
                              <span className="text-slate-500 text-xs">{isExpanded ? '▲' : '▼'}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{b.product_name}</td>
                          <td className="px-3 py-3">{catBadge(b.category_name)}</td>
                          <td className="px-3 py-3 text-slate-300 font-mono text-xs">{b.purchase_reference || '—'}</td>
                          <td className="px-3 py-3">
                            <div className="text-slate-200">{b.supplier_name || '—'}</div>
                            {b.supplier_phone && <div className="text-slate-500 text-xs">{b.supplier_phone}</div>}
                          </td>
                          <td className="px-3 py-3">
                            <div className={exp.cls}>{b.expiry_date ? formatDate(b.expiry_date) : '—'}</div>
                            <div className={`text-xs ${exp.cls}`}>{exp.label}</div>
                          </td>
                          <td className="px-3 py-3 text-slate-300">{b.quantity_received}</td>
                          <td className="px-3 py-3 text-green-400">{b.sold_qty ?? 0}</td>
                          <td className="px-3 py-3 text-red-400">{b.approved_damaged_qty ?? 0}</td>
                          <td className="px-3 py-3 text-white font-semibold">{b.quantity_on_hand}</td>
                          {canViewCosts && (
                            <>
                              <td className="px-3 py-3 text-slate-300">{b.unit_cost ? formatETB(b.unit_cost) : '—'}</td>
                              <td className="px-3 py-3 text-slate-300">{b.batch_value ? formatETB(b.batch_value) : '—'}</td>
                            </>
                          )}
                          <td className="px-3 py-3">
                            {b.days_to_expiry < 0
                              ? <span className="px-2 py-0.5 rounded-full text-xs bg-red-500/15 text-red-400 border border-red-500/30">{t('stock.status.expired', 'Expired')}</span>
                              : b.days_to_expiry <= 30
                              ? <span className="px-2 py-0.5 rounded-full text-xs bg-orange-500/15 text-orange-400 border border-orange-500/30">{t('stock.status.nearExpiry', 'Near Expiry')}</span>
                              : <span className="px-2 py-0.5 rounded-full text-xs bg-green-500/15 text-green-400 border border-green-500/30">{t('stock.status.fresh', 'Fresh')}</span>
                            }
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-800/30">
                            <td colSpan={canViewCosts ? 13 : 11} className="px-6 py-4">
                              <div className="text-xs text-slate-400 grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div><span className="text-slate-500">{t('stock.purchaseDateLabel', 'Purchase Date:')}</span> <span className="text-slate-200">{b.purchase_date ? formatDate(b.purchase_date) : '—'}</span></div>
                                <div><span className="text-slate-500">{t('stock.unitLabel', 'Unit:')}</span> <span className="text-slate-200">{b.stock_unit}</span></div>
                                <div><span className="text-slate-500">{t('stock.supplierLabel', 'Supplier:')}</span> <span className="text-slate-200">{b.supplier_name || '—'}</span></div>
                                <div><span className="text-slate-500">{t('stock.phoneLabel', 'Phone:')}</span> <span className="text-slate-200">{b.supplier_phone || '—'}</span></div>
                              </div>
                              <button
                                className="mt-3 text-xs text-blue-400 hover:text-blue-300 transition"
                                onClick={e => { e.stopPropagation(); setActiveTab('movements'); }}
                              >→ {t('stock.viewBatchMovements', 'View stock movements for this batch')}</button>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })
                }
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Expiry Tab ────────────────────────────────────────────────────────── */}
      {activeTab === 'expiry' && (
        <div className="space-y-6">
          {loadExpiring
            ? <Skeleton className="h-48 w-full rounded-xl" />
            : (
              <>
                {/* Expired */}
                {expiring.filter(b => (b.days_until_expiry ?? 1) < 0).length > 0 && (
                  <div>
                    <h3 className="text-red-400 font-semibold mb-3 flex items-center gap-2">
                      <span>🚨</span> {t('stock.expiry.expiredTitle', 'Expired Batches with Remaining Stock')}
                    </h3>
                    <ExpiryTable rows={expiring.filter(b => (b.days_until_expiry ?? 1) < 0)} />
                  </div>
                )}

                {/* Critical (≤14 days) */}
                {expiring.filter(b => (b.days_until_expiry ?? 999) >= 0 && b.days_until_expiry <= 14).length > 0 && (
                  <div>
                    <h3 className="text-red-300 font-semibold mb-3 flex items-center gap-2">
                      <span>🔴</span> {t('stock.expiry.criticalTitle', 'Critical — Expiring in ≤14 Days')}
                    </h3>
                    <ExpiryTable rows={expiring.filter(b => (b.days_until_expiry ?? 999) >= 0 && b.days_until_expiry <= 14)} />
                  </div>
                )}

                {/* Warning (15–30 days) */}
                {expiring.filter(b => b.days_until_expiry > 14 && b.days_until_expiry <= 30).length > 0 && (
                  <div>
                    <h3 className="text-orange-400 font-semibold mb-3 flex items-center gap-2">
                      <span>🟠</span> {t('stock.expiry.warningTitle', 'Warning — Expiring in 15–30 Days')}
                    </h3>
                    <ExpiryTable rows={expiring.filter(b => b.days_until_expiry > 14 && b.days_until_expiry <= 30)} />
                  </div>
                )}

                {/* Notice (31–60 days) */}
                {expiring.filter(b => b.days_until_expiry > 30 && b.days_until_expiry <= 60).length > 0 && (
                  <div>
                    <h3 className="text-yellow-400 font-semibold mb-3 flex items-center gap-2">
                      <span>🟡</span> {t('stock.expiry.noticeTitle', 'Notice — Expiring in 31–60 Days')}
                    </h3>
                    <ExpiryTable rows={expiring.filter(b => b.days_until_expiry > 30 && b.days_until_expiry <= 60)} />
                  </div>
                )}

                {expiring.length === 0 && (
                  <div className="rounded-xl border border-slate-700/60 p-12 text-center text-slate-500">
                    <div className="text-4xl mb-3">✅</div>
                    <div className="font-medium text-slate-300">{t('stock.expiry.noneTitle', 'No expiring batches in the next 60 days')}</div>
                    <div className="text-sm mt-1">{t('stock.expiry.noneSub', 'All stock is fresh')}</div>
                  </div>
                )}
              </>
            )
          }
        </div>
      )}

      {/* ── Damage Tab ────────────────────────────────────────────────────────── */}
      {activeTab === 'damage' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 items-center">
            {/* Status filter buttons */}
            {['', 'pending', 'approved', 'rejected'].map(s => (
              <button
                key={s}
                onClick={() => setDamageStatusFilter(s)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition
                  ${damageStatusFilter === s
                    ? 'bg-red-600 text-white keep-white'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}
              >
                {s === '' ? t('common.all', 'All') : t(`damages.status.${s}`, s.charAt(0).toUpperCase() + s.slice(1))}
              </button>
            ))}
            <button
              onClick={() => setDamageModal(true)}
              className="ml-auto px-4 py-2 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-500 text-white keep-white transition flex items-center gap-2"
            >
              <span>+</span> {t('damages.reportDamage', 'Report Damage')}
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700/60">
            <table className="w-full text-sm">
              <thead className="bg-slate-800/80">
                <tr>
                  {[
                    t('products.productName', 'Product'),
                    t('products.category', 'Category'),
                    t('stock.col.batchNum', 'Batch #'),
                    t('stock.col.purchaseRef', 'Purchase Ref'),
                    t('suppliers.supplierCol', 'Supplier'),
                    t('reports.qtyCol', 'Qty'),
                    t('damages.reasonCol', 'Reason'),
                    t('common.status', 'Status'),
                    t('damages.reportedByCol', 'Reported By'),
                    t('common.date', 'Date'),
                    t('common.actions', 'Actions'),
                  ].map(h => (
                    <th key={h} className="px-3 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {loadDamages
                  ? Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 11 }).map((__, j) => <td key={j} className="px-3 py-3"><Skeleton className="h-4 w-16" /></td>)}
                    </tr>
                  ))
                  : damages.length === 0
                  ? <tr><td colSpan={11} className="px-4 py-10 text-center text-slate-500">{t('damages.noneFound', 'No damage reports found')}</td></tr>
                  : damages.map(d => (
                    <tr key={d.damage_id} className="hover:bg-slate-700/20 transition">
                      <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{d.product_name}</td>
                      <td className="px-3 py-3">{catBadge(d.category_name)}</td>
                      <td className="px-3 py-3 text-slate-300 font-mono">#{d.batch_id}</td>
                      <td className="px-3 py-3 text-slate-300 font-mono text-xs">{d.purchase_reference || '—'}</td>
                      <td className="px-3 py-3">
                        <div className="text-slate-200">{d.supplier_name || '—'}</div>
                        {d.supplier_phone && <div className="text-slate-500 text-xs">{d.supplier_phone}</div>}
                      </td>
                      <td className="px-3 py-3 text-white font-semibold">
                        {d.quantity} <span className="text-slate-500 text-xs font-normal">{d.batch_unit || d.category_unit}</span>
                      </td>
                      <td className="px-3 py-3 text-slate-300 max-w-[160px] truncate" title={d.reason}>{d.reason}</td>
                      <td className="px-3 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${DAMAGE_STATUS_STYLES[d.status] || ''}`}>
                          {t(`damages.status.${String(d.status || '').toLowerCase()}`, d.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-slate-300 text-xs">{d.reporter_name || '—'}</td>
                      <td className="px-3 py-3 text-slate-400 text-xs whitespace-nowrap">{formatDate(d.created_at)}</td>
                      <td className="px-3 py-3">
                        {d.status === 'pending' && canApproveDamages && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleApproveDamage(d.damage_id, d.product_name, d.quantity, d.batch_unit || d.category_unit)}
                              className="px-2 py-1 rounded text-xs bg-green-600/20 text-green-400 border border-green-600/30 hover:bg-green-600/30 transition"
                            >{t('damages.approve', 'Approve')}</button>
                            <button
                              onClick={() => handleRejectDamage(d.damage_id)}
                              className="px-2 py-1 rounded text-xs bg-red-600/20 text-red-400 border border-red-600/30 hover:bg-red-600/30 transition"
                            >{t('damages.reject', 'Reject')}</button>
                          </div>
                        )}
                        {d.status === 'pending' && !canApproveDamages && (
                          <span className="text-xs text-slate-400 italic">{t('damages.awaitingApproval', 'Awaiting approval')}</span>
                        )}
                        {d.status !== 'pending' && d.approver_name && (
                          <span className="text-xs text-slate-500">{t('damages.byApprover', 'By {{name}}', { name: d.approver_name })}</span>
                        )}
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Movements Tab ─────────────────────────────────────────────────────── */}
      {activeTab === 'movements' && (
        <div className="space-y-5">
          {/* Filters */}
          <div className="flex flex-wrap gap-3 items-center">
            <select
              className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none"
              value={movTypeFilter}
              onChange={e => setMovTypeFilter(e.target.value)}
            >
              <option value="">{t('stock.allTypes', 'All Types')}</option>
              {Object.entries(MOVEMENT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{t(v.labelKey, v.fallback)}</option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-sm">{t('reports.fromLabel', 'From:')}</label>
              <input type="date" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none dark:[color-scheme:dark]"
                value={movFromDate} onChange={e => setMovFromDate(e.target.value)} />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-400 text-sm">{t('reports.toLabel', 'To:')}</label>
              <input type="date" className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none dark:[color-scheme:dark]"
                value={movToDate} onChange={e => setMovToDate(e.target.value)} />
            </div>
            <span className="text-slate-500 text-sm">{t('stock.recordsCount', '{{count}} records', { count: movements.length })}</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-700/60">
            <table className="w-full text-sm">
              <thead className="bg-slate-800/80">
                <tr>
                  {[
                    t('common.date', 'Date'),
                    t('products.productName', 'Product'),
                    t('products.category', 'Category'),
                    t('stock.col.batchNum', 'Batch #'),
                    t('common.type', 'Type'),
                    t('reports.qtyCol', 'Qty'),
                    t('stock.unitCol', 'Unit'),
                    t('stock.col.reference', 'Reference'),
                    t('stock.col.user', 'User'),
                  ].map(h => (
                    <th key={h} className="px-3 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40">
                {loadMovements
                  ? Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 9 }).map((__, j) => <td key={j} className="px-3 py-3"><Skeleton className="h-4 w-16" /></td>)}
                    </tr>
                  ))
                  : movements.length === 0
                  ? <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-500">{t('stock.noMovementsFound', 'No movements found')}</td></tr>
                  : movements.map(m => {
                    const typeMeta = MOVEMENT_TYPE_LABELS[m.movement_type] || null;
                    return (
                      <tr key={m.movement_id} className="hover:bg-slate-700/20 transition">
                        <td className="px-3 py-3 text-slate-400 whitespace-nowrap text-xs">{formatDateTime(m.created_at)}</td>
                        <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{m.product_name}</td>
                        <td className="px-3 py-3">{catBadge(m.category_name)}</td>
                        <td className="px-3 py-3 text-slate-300 font-mono text-xs">#{m.batch_id}</td>
                        <td className="px-3 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${typeMeta?.color || 'bg-slate-500/15 text-slate-300'}`}>
                            {typeMeta ? t(typeMeta.labelKey, typeMeta.fallback) : m.movement_type}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-white font-semibold">{m.quantity}</td>
                        <td className="px-3 py-3 text-slate-400 text-xs">{m.unit}</td>
                        <td className="px-3 py-3 text-slate-300 text-xs font-mono">
                          {m.reference_type && m.reference_id ? `${m.reference_type} #${m.reference_id}` : '—'}
                        </td>
                        <td className="px-3 py-3 text-slate-400 text-xs">{m.created_by_name || '—'}</td>
                      </tr>
                    );
                  })
                }
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Alerts Tab ────────────────────────────────────────────────────────── */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <span className="text-slate-900 dark:text-white font-semibold">{t('stock.unreadAlertsCount', '{{count}} unread', { count: unreadAlerts })}</span>
              <span className="text-slate-600 dark:text-slate-400 text-sm ml-2">{t('stock.totalAlertsSuffix', 'of {{count}} total alerts', { count: alerts.length })}</span>
            </div>
            <button onClick={loadAlertsData} className="px-3 py-2 rounded-lg text-sm bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-600 transition">
              ↺ {t('common.refresh', 'Refresh')}
            </button>
          </div>

          {loadAlerts
            ? <Skeleton className="h-48 w-full rounded-xl" />
            : alerts.length === 0
            ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700/60 bg-white dark:bg-slate-900/40 p-12 text-center text-slate-600 dark:text-slate-400">
                <div className="text-4xl mb-3">🔔</div>
                <div className="font-medium text-slate-900 dark:text-slate-300">{t('stock.noAlertsTitle', 'No alerts')}</div>
                <div className="text-sm mt-1">{t('stock.noAlertsSub', 'System is running normally')}</div>
              </div>
            )
            : (
              <div className="space-y-2">
                {alerts.map(a => (
                  <div
                    key={a.alert_id}
                    className={`flex items-start gap-4 p-4 rounded-xl border transition
                      ${a.is_read
                        ? 'bg-slate-50 border-slate-200 opacity-60 dark:bg-slate-800/20 dark:border-slate-700/40'
                        : 'bg-white border-slate-200 dark:bg-slate-800/60 dark:border-slate-700/60'}`}
                  >
                    <div className="text-xl flex-shrink-0">
                      {a.alert_type === 'low_stock'   ? '📦'
                      : a.alert_type === 'expiring'   ? '⏰'
                      : a.alert_type === 'expired'    ? '🚨'
                      : a.alert_type === 'payment_due' ? '💳'
                      : '🔔'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-slate-900 dark:text-slate-200 text-sm font-medium">{a.message}</div>
                      <div className="text-slate-500 dark:text-slate-400 text-xs mt-1">{formatDateTime(a.created_at)}</div>
                    </div>
                    {!a.is_read && (
                      <button
                        onClick={() => handleMarkAlertRead(a.alert_id)}
                        className="flex-shrink-0 px-2 py-1 rounded text-xs bg-slate-100 border border-slate-300 text-slate-800 hover:bg-slate-200 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-600 transition"
                      >{t('stock.markRead', 'Mark read')}</button>
                    )}
                    {a.is_read && <span className="flex-shrink-0 text-xs text-slate-500 dark:text-slate-400">{t('stock.readBadge', 'Read')}</span>}
                  </div>
                ))}
              </div>
            )
          }
        </div>
      )}

      {/* Modals & Overlays */}
      <DamageModal
        open={damageModal}
        products={productList}
        batches={batches}
        onClose={() => setDamageModal(false)}
        onSubmit={handleDamageSubmit}
        loading={damageBusy}
      />
      <ConfirmDialog
        open={!!confirm}
        message={confirm?.message}
        detail={confirm?.detail}
        confirmLabel={confirm?.confirmLabel}
        destructive={confirm?.destructive}
        onConfirm={confirm?.onConfirm}
        onCancel={() => setConfirm(null)}
      />
      <ToastContainer toasts={toasts} />
    </AdminPageShell>
  );
}

// ─── Expiry Table (extracted to avoid repetition) ─────────────────────────────

function ExpiryTable({ rows }) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-700/60">
      <table className="w-full text-sm">
        <thead className="bg-slate-800/80">
          <tr>
            {[
              t('stock.col.batchNum', 'Batch #'),
              t('products.productName', 'Product'),
              t('products.category', 'Category'),
              t('products.brand', 'Brand'),
              t('reports.qtyCol', 'Qty'),
              t('stock.unitCol', 'Unit'),
              t('reports.expiryDateCol', 'Expiry Date'),
              t('stock.col.days', 'Days'),
              t('suppliers.supplierCol', 'Supplier'),
              t('common.phone', 'Phone'),
              t('stock.col.purchaseRef', 'Purchase Ref'),
            ].map(h => (
              <th key={h} className="px-3 py-3 text-left text-xs font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/40">
          {rows.map(b => {
            const exp = expiryTier(b.days_until_expiry, t);
            return (
              <tr key={b.batch_id} className="hover:bg-slate-700/20 transition">
                <td className="px-3 py-3 text-white font-mono font-semibold">#{b.batch_id}</td>
                <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{b.product_name}</td>
                <td className="px-3 py-3">{catBadge(b.category_name)}</td>
                <td className="px-3 py-3 text-slate-300">{b.brand_name}</td>
                <td className="px-3 py-3 text-white font-semibold">{b.quantity_on_hand}</td>
                <td className="px-3 py-3 text-slate-400 text-xs">{b.stock_unit}</td>
                <td className="px-3 py-3 text-slate-200">{b.expiry_date ? formatDate(b.expiry_date) : '—'}</td>
                <td className={`px-3 py-3 text-xs font-semibold ${exp.cls}`}>{exp.label}</td>
                <td className="px-3 py-3 text-slate-300">{b.supplier_name || '—'}</td>
                <td className="px-3 py-3 text-slate-400 text-xs">{b.supplier_phone || '—'}</td>
                <td className="px-3 py-3 text-slate-300 font-mono text-xs">{b.purchase_reference || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


// ─── Category Hierarchy Drill-Down Panel ──────────────────────────────────────

function CategoryHierarchyPanel({ categoryName, categoryMeta, products, batches, onClose, onViewInStockTab }) {
  const { t } = useTranslation();
  const accent = catColor(categoryName);
  const unit = categoryMeta?.category_unit || products[0]?.unit || (categoryName === 'Soft Drinks' ? 'Crate' : 'Dozen');
  const icon = categoryName === 'Water' ? '💧' : categoryName === 'Soft Drinks' ? '🥤' : categoryName === 'Juice' ? '🍹' : '📦';

  // Group products by brand_name
  const brandGroups = useMemo(() => {
    const map = {};
    products.forEach(p => {
      const brand = p.brand_name || 'Unbranded';
      if (!map[brand]) {
        map[brand] = { brandName: brand, items: [], totalQty: 0, totalValue: 0 };
      }
      const qty = Number(p.quantity_on_hand) || 0;
      const val = Number(p.total_stock_value) || 0;
      map[brand].items.push(p);
      map[brand].totalQty += qty;
      map[brand].totalValue += val;
    });
    return Object.values(map).sort((a, b) => b.totalQty - a.totalQty || a.brandName.localeCompare(b.brandName));
  }, [products]);

  const [collapsedBrands, setCollapsedBrands] = useState({});
  const [expandedProductId, setExpandedProductId] = useState(null);

  const totalQty = products.reduce((s, p) => s + (Number(p.quantity_on_hand) || 0), 0);
  const totalValue = products.reduce((s, p) => s + (Number(p.total_stock_value) || 0), 0);

  const toggleBrand = (brandName) => {
    setCollapsedBrands(prev => ({ ...prev, [brandName]: !prev[brandName] }));
  };

  return (
    <div
      className="rounded-2xl border bg-slate-900/80 p-5 shadow-2xl transition-all"
      style={{ borderColor: `${accent}55`, boxShadow: `0 0 32px ${accent}14` }}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-700/60">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl flex-shrink-0 border"
            style={{ background: `${accent}18`, borderColor: `${accent}40` }}
          >
            {icon}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-bold text-white">{categoryName} {t('stock.hierarchyWord', 'Hierarchy')}</h3>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-semibold border"
                style={{ background: `${accent}18`, color: accent, borderColor: `${accent}40` }}
              >
                {t('stock.unitLabel', 'Unit:')} {unit}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {t('stock.hierarchyBreadcrumb', 'Category → Brand → Product Variants → Active Batches')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs">
            <span className="text-slate-400">{t('stock.onHandColon', 'On Hand:')} </span>
            <span className="text-white font-bold">{totalQty} {unit}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs">
            <span className="text-slate-400">{t('stock.brandsColon', 'Brands:')} </span>
            <span className="text-white font-bold">{brandGroups.length}</span>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs">
            <span className="text-slate-400">{t('stock.valueColon', 'Value:')} </span>
            <span className="text-white font-bold">{formatETB(totalValue)}</span>
          </div>
          <button
            onClick={onViewInStockTab}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 transition"
          >
            {t('stock.openInStockTab', 'Open in Stock Tab →')}
          </button>
          <button
            onClick={onClose}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition"
            aria-label={t('stock.closeHierarchy', 'Close category hierarchy')}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Hierarchy Body */}
      {brandGroups.length === 0 ? (
        <div className="py-10 text-center">
          <div className="text-3xl mb-2">{icon}</div>
          <div className="text-slate-200 font-medium">
            {t('stock.noProductsInCategory', 'No products registered under {{category}} yet', { category: categoryName })}
          </div>
          <div className="text-slate-400 text-xs mt-1">
            {t('stock.categoryUnitTrackHint', '{{category}} tracks inventory in {{unit}}. Add products in Catalogue or record a Purchase to see brands and batches here.', { category: categoryName, unit })}
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {brandGroups.map(group => {
            const isCollapsed = !!collapsedBrands[group.brandName];
            return (
              <div
                key={group.brandName}
                className="rounded-xl border border-slate-700/70 bg-slate-800/40 overflow-hidden"
              >
                {/* Brand Header */}
                <button
                  type="button"
                  onClick={() => toggleBrand(group.brandName)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-slate-800/70 hover:bg-slate-800 transition text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-1.5 h-6 rounded-full flex-shrink-0" style={{ background: accent }} />
                    <span className="text-white font-semibold text-sm sm:text-base truncate">
                      {group.brandName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs bg-slate-700 text-slate-300">
                      {group.items.length} {group.items.length === 1 ? t('stock.productSingular', 'product') : t('stock.productPlural', 'products')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0 text-xs sm:text-sm">
                    <span className="font-bold" style={{ color: accent }}>
                      {group.totalQty} {unit}
                    </span>
                    <span className="hidden sm:inline text-slate-400">
                      {formatETB(group.totalValue)}
                    </span>
                    <span className="text-slate-400 text-xs">{isCollapsed ? '▼' : '▲'}</span>
                  </div>
                </button>

                {/* Product Variants inside Brand */}
                {!isCollapsed && (
                  <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {group.items.map(p => {
                      const prodBatches = batches.filter(b => b.product_id === p.product_id && b.quantity_on_hand > 0);
                      const isProdExpanded = expandedProductId === p.product_id;
                      const qty = Number(p.quantity_on_hand) || 0;
                      return (
                        <div
                          key={p.product_id}
                          className="rounded-xl border border-slate-700/60 bg-slate-900/70 p-3.5 flex flex-col gap-2.5 hover:border-slate-500/70 transition"
                        >
                          <div className="flex items-start gap-3">
                            <img
                              src={getProductImage(p.product_name, p.category_name, p.image_url)}
                              alt={p.product_name}
                              className="w-11 h-11 rounded-lg object-cover bg-slate-800 flex-shrink-0"
                              onError={e => { e.target.style.display = 'none'; }}
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-white font-semibold text-sm truncate">{p.product_name}</span>
                                {stockStatusBadge(qty, p.reorder_level, t)}
                              </div>
                              <div className="text-xs text-slate-400 mt-0.5">
                                {[p.size, p.container].filter(Boolean).join(' · ') || t('reports.standardSize', 'Standard')}
                                {p.reorder_level ? ` · ${t('stock.reorderBelow', 'Reorder < {{level}}', { level: p.reorder_level })}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                            <div>
                              <span className="text-slate-400">{t('stock.stockColon', 'Stock:')} </span>
                              <span className="text-white font-bold text-sm">{qty}</span>{' '}
                              <span className="text-slate-400">{p.unit || unit}</span>
                            </div>
                            <div className="text-slate-300 font-medium">
                              {formatETB(p.total_stock_value || 0)}
                            </div>
                          </div>

                          {/* Batch Toggle */}
                          {prodBatches.length > 0 ? (
                            <div>
                              <button
                                type="button"
                                onClick={() => setExpandedProductId(isProdExpanded ? null : p.product_id)}
                                className="w-full text-left text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-300 flex items-center justify-between transition"
                              >
                                <span>{t('stock.activeBatchesCount', '{{count}} active batch(es)', { count: prodBatches.length })}</span>
                                <span>{isProdExpanded ? t('stock.hideArrow', 'Hide ▲') : t('stock.showBatchesArrow', 'Show batches ▾')}</span>
                              </button>
                              {isProdExpanded && (
                                <div className="mt-2 space-y-1.5">
                                  {prodBatches.map(b => {
                                    const exp = expiryTier(b.days_to_expiry, t);
                                    return (
                                      <div key={b.batch_id} className="rounded-lg bg-slate-800/60 border border-slate-700/50 px-2.5 py-2 text-[11px] flex flex-col gap-0.5">
                                        <div className="flex items-center justify-between">
                                          <span className="text-white font-mono font-semibold">
                                            {t('dashboard.batchNumber', 'Batch #{{id}}', { id: b.batch_id })} {b.purchase_reference ? `(${b.purchase_reference})` : ''}
                                          </span>
                                          <span className="text-white font-bold">{b.quantity_on_hand} {b.stock_unit}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-slate-400">
                                          <span className="truncate">{b.supplier_name || t('stock.unknownSupplier', 'Unknown supplier')}</span>
                                          <span className={exp.cls}>{b.expiry_date ? formatDate(b.expiry_date) : t('stock.noExpiry', 'No expiry')}</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 px-1">{t('stock.noActiveBatches', 'No active batches in stock')}</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
