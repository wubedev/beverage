import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  listDamageReports,
  getDamageSummary,
  createDamageReport,
  approveDamage,
  rejectDamage,
  getStockByBatch,
  listProducts,
  listCategories,
  listBrands,
} from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import { formatETB, formatDateTime, formatDate } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';

// Approved Category-Brand mapping rules
const APPROVED_CATEGORY_BRANDS = {
  'Water': ['Dega', 'One', 'Delta'],
  'Soft Drinks': ['Mirinda', 'Coca'],
  'Juice': ['Alang', 'KK'],
};

const APPROVED_SIZES = ['0.25L', '0.5L', '1L', '2L'];

const REASON_OPTIONS = [
  'Broken',
  'Leaking',
  'Expired',
  'Spoiled',
  'Contaminated',
  'Handling damage',
  'Other',
];

export default function DamagesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canApprove = ['admin', 'manager', 'owner'].includes(user?.role);

  // Core Data States
  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Catalogue & Stock Data (for the recording workflow)
  const [allProducts, setAllProducts] = useState([]);
  const [allBatches, setAllBatches] = useState([]);
  const [allCategories, setAllCategories] = useState([]);
  const [allBrands, setAllBrands] = useState([]);

  // Filtering States
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [search, setSearch] = useState('');

  // Modals & Action States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null); // Detail modal
  const [rejectingReport, setRejectingReport] = useState(null); // Reject modal
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  // -------------------------------------------------------------
  // HIERARCHICAL DAMAGE REPORT FORM STATE
  // Order: Category -> Brand -> Product -> Size (if applicable) -> Batch -> Qty & Unit -> Optional Details
  // -------------------------------------------------------------
  const [formCategory, setFormCategory] = useState('Soft Drinks');
  const [formBrand, setFormBrand] = useState('Mirinda');
  const [formProductId, setFormProductId] = useState('');
  const [formSize, setFormSize] = useState('');
  const [formBatchId, setFormBatchId] = useState('');
  const [formDamageUnit, setFormDamageUnit] = useState('Crate');
  const [formQuantity, setFormQuantity] = useState('1');
  const [formReason, setFormReason] = useState(''); // Optional!
  const [formDescription, setFormDescription] = useState(''); // Optional!
  const [formEvidenceUrl, setFormEvidenceUrl] = useState(''); // Optional!

  // Load Reports & Summary
  const loadReportsData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [sumRes, repRes] = await Promise.all([
        getDamageSummary(),
        listDamageReports({
          status: activeTab === 'all' ? undefined : activeTab,
          search: search.trim() || undefined,
        }),
      ]);

      if (sumRes?.success) setSummary(sumRes.data);
      if (repRes?.success && Array.isArray(repRes.data)) {
        setReports(repRes.data);
      } else {
        setReports([]);
      }
    } catch (err) {
      setError(err.message || t('damages.loadError', 'Failed to load damage reports'));
    } finally {
      setLoading(false);
    }
  }, [activeTab, search, t]);

  // Load Catalogue Data once for the form
  const loadCatalogueData = useCallback(async () => {
    try {
      const [prodRes, batchRes, catRes, brandRes] = await Promise.all([
        listProducts(),
        getStockByBatch(),
        listCategories(),
        listBrands(),
      ]);

      if (prodRes?.success && Array.isArray(prodRes.data)) {
        setAllProducts(prodRes.data.filter(p => p.is_active !== false));
      }
      if (batchRes?.success && Array.isArray(batchRes.data)) {
        setAllBatches(batchRes.data);
      }
      if (catRes?.success && Array.isArray(catRes.data)) {
        setAllCategories(catRes.data);
      }
      if (brandRes?.success && Array.isArray(brandRes.data)) {
        setAllBrands(brandRes.data);
      }
    } catch (err) {
      console.error('Failed to load catalogue / batch data:', err);
    }
  }, []);

  useEffect(() => {
    loadReportsData();
  }, [loadReportsData]);

  useEffect(() => {
    loadCatalogueData();
  }, [loadCatalogueData]);

  // -------------------------------------------------------------
  // HIERARCHICAL SELECTION HELPERS
  // -------------------------------------------------------------

  // 1. Available Categories
  const categoryOptions = useMemo(() => {
    return ['Soft Drinks', 'Water', 'Juice'];
  }, []);

  // 2. Available Brands for selected category
  const availableBrands = useMemo(() => {
    const allowedBrandNames = APPROVED_CATEGORY_BRANDS[formCategory] || [];
    return allBrands.filter(b => {
      const matchesAllowed = allowedBrandNames.some(name => name.toLowerCase() === b.name.toLowerCase());
      const matchesCategory = b.category_name ? b.category_name.toLowerCase() === formCategory.toLowerCase() : true;
      return matchesAllowed && matchesCategory;
    });
  }, [allBrands, formCategory]);

  // 3. Products matching selected Category & Brand
  const matchingProducts = useMemo(() => {
    if (!formBrand) return [];
    return allProducts.filter(p => {
      const catMatch = (p.category_name || '').toLowerCase() === formCategory.toLowerCase();
      const brandMatch = (p.brand_name || '').toLowerCase() === formBrand.toLowerCase();
      return catMatch && brandMatch;
    });
  }, [allProducts, formCategory, formBrand]);

  // Available sizes for Water / Juice under matching products
  const availableSizes = useMemo(() => {
    if (formCategory === 'Soft Drinks') return [];
    const sizesInDb = matchingProducts.map(p => p.size).filter(Boolean);
    const uniqueSizes = [...new Set(sizesInDb)];
    return uniqueSizes.length > 0 ? uniqueSizes : APPROVED_SIZES;
  }, [formCategory, matchingProducts]);

  // Selected Product Record
  const selectedProduct = useMemo(() => {
    if (formCategory === 'Soft Drinks') {
      return allProducts.find(p => String(p.product_id) === String(formProductId)) || null;
    } else {
      // Water or Juice: match by selected size or product ID
      if (formProductId) {
        return allProducts.find(p => String(p.product_id) === String(formProductId)) || null;
      }
      if (formSize) {
        return matchingProducts.find(p => p.size === formSize) || null;
      }
      return null;
    }
  }, [allProducts, formCategory, formProductId, formSize, matchingProducts]);

  // 4. Available Stock Batches for the selected product
  const availableBatches = useMemo(() => {
    if (!selectedProduct) return [];
    return allBatches.filter(b => {
      const isProductMatch = String(b.product_id) === String(selectedProduct.product_id);
      const hasStock = Number(b.quantity_on_hand || 0) > 0 || Number(b.loose_units || 0) > 0;
      return isProductMatch && hasStock;
    });
  }, [allBatches, selectedProduct]);

  // Currently Selected Batch
  const selectedBatch = useMemo(() => {
    if (!formBatchId) return null;
    return availableBatches.find(b => String(b.batch_id) === String(formBatchId)) || null;
  }, [availableBatches, formBatchId]);

  // Packaging conversions & unit options for selected product
  const piecesPerUnit = selectedProduct?.pieces_per_unit || selectedBatch?.pieces_per_unit || null;
  const packageUnit = formCategory === 'Soft Drinks' ? 'Crate' : 'Dozen';

  const unitOptions = useMemo(() => {
    const list = [{ value: packageUnit, label: `${packageUnit} (${t('damages.fullPackage', 'Full Package')})` }];
    if (piecesPerUnit && piecesPerUnit > 0) {
      list.push({ value: 'Bottle', label: t('damages.bottleUnitOption', 'Bottle ({{count}} bottles / {{unit}})', { count: piecesPerUnit, unit: packageUnit }) });
    }
    return list;
  }, [packageUnit, piecesPerUnit, t]);

  // Live Calculations (Equivalent Packages & Estimated Loss)
  const formCalculations = useMemo(() => {
    if (!selectedBatch) return { maxAllowed: 0, pkgEquiv: 0, estimatedLoss: 0 };
    const qty = parseInt(formQuantity, 10) || 0;
    const unitCost = Number(selectedBatch.unit_cost || 0);
    const onHand = Number(selectedBatch.quantity_on_hand || 0);
    const loose = Number(selectedBatch.loose_units || 0);

    if (formDamageUnit === 'Bottle') {
      const maxAllowed = piecesPerUnit ? (onHand * piecesPerUnit + loose) : loose;
      const pkgEquiv = piecesPerUnit ? Number((qty / piecesPerUnit).toFixed(4)) : 0;
      const estimatedLoss = piecesPerUnit ? Number(((unitCost / piecesPerUnit) * qty).toFixed(2)) : 0;
      return { maxAllowed, pkgEquiv, estimatedLoss };
    } else {
      const maxAllowed = onHand;
      const pkgEquiv = qty;
      const estimatedLoss = Number((unitCost * qty).toFixed(2));
      return { maxAllowed, pkgEquiv, estimatedLoss };
    }
  }, [selectedBatch, formDamageUnit, formQuantity, piecesPerUnit]);

  // Reset form hierarchy on category change
  const handleCategorySelect = (cat) => {
    setFormCategory(cat);
    const defaultBrand = (APPROVED_CATEGORY_BRANDS[cat] || [])[0] || '';
    setFormBrand(defaultBrand);
    setFormProductId('');
    setFormSize(cat === 'Soft Drinks' ? '' : '0.5L');
    setFormBatchId('');
    setFormDamageUnit(cat === 'Soft Drinks' ? 'Crate' : 'Dozen');
    setFormQuantity('1');
  };

  // Reset form hierarchy on brand change
  const handleBrandSelect = (brandName) => {
    setFormBrand(brandName);
    setFormProductId('');
    setFormBatchId('');
    setFormQuantity('1');
  };

  // Reset batch on product/size change
  const handleProductSelect = (prodId) => {
    setFormProductId(prodId);
    setFormBatchId('');
    setFormQuantity('1');
  };

  const handleSizeSelect = (size) => {
    setFormSize(size);
    setFormProductId('');
    setFormBatchId('');
    setFormQuantity('1');
  };

  // Auto-select batch if only 1 exists
  useEffect(() => {
    if (availableBatches.length === 1 && !formBatchId) {
      setFormBatchId(String(availableBatches[0].batch_id));
    }
  }, [availableBatches, formBatchId]);

  // Auto-select default product if soft drink
  useEffect(() => {
    if (formCategory === 'Soft Drinks' && matchingProducts.length > 0 && !formProductId) {
      setFormProductId(String(matchingProducts[0].product_id));
    }
  }, [formCategory, matchingProducts, formProductId]);

  // -------------------------------------------------------------
  // SUBMISSION HANDLERS
  // -------------------------------------------------------------
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setActionSuccess('');

    if (!selectedBatch) {
      setError(t('damages.selectBatchErr', 'Please select an active stock batch.'));
      return;
    }

    const qty = parseInt(formQuantity, 10);
    if (!qty || qty <= 0) {
      setError(t('damages.qtyMinErr', 'Damage quantity must be at least 1.'));
      return;
    }

    if (qty > formCalculations.maxAllowed) {
      setError(t('damages.qtyMaxErr', 'Damage quantity ({{qty}}) exceeds available stock in this batch (max {{max}}).', { qty, max: formCalculations.maxAllowed }));
      return;
    }

    try {
      setSubmittingAction(true);
      const payload = {
        batch_id: selectedBatch.batch_id,
        product_id: selectedProduct ? selectedProduct.product_id : selectedBatch.product_id,
        damage_unit: formDamageUnit,
        quantity: qty,
        reason: formReason.trim() ? formReason.trim() : null,
        description: formDescription.trim() ? formDescription.trim() : null,
        evidence_url: formEvidenceUrl.trim() ? formEvidenceUrl.trim() : null,
      };

      const res = await createDamageReport(payload);
      if (res?.success) {
        setActionSuccess(t('damages.submitSuccessPending', 'Damage report submitted successfully and marked as Pending.'));
        setShowCreateModal(false);
        // Reset form
        setFormQuantity('1');
        setFormReason('');
        setFormDescription('');
        setFormEvidenceUrl('');
        // Reload list and summary
        await loadReportsData();
        await loadCatalogueData();
      } else {
        setError(res?.message || t('damages.submitFailed', 'Failed to submit damage report'));
      }
    } catch (err) {
      setError(err.message || t('damages.submitError', 'Error submitting damage report'));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleApprove = async (damageId) => {
    if (!window.confirm(t('damages.confirmApprovePrompt', 'Approve damage report #{{id}}? This will deduct inventory and record financial loss atomically.', { id: damageId }))) {
      return;
    }
    setError('');
    setActionSuccess('');
    try {
      setSubmittingAction(true);
      const res = await approveDamage(damageId);
      if (res?.success) {
        setActionSuccess(t('damages.approvedIdSuccess', 'Damage report #{{id}} approved and stock deducted.', { id: damageId }));
        if (selectedReport?.damage_id === damageId) setSelectedReport(null);
        await loadReportsData();
        await loadCatalogueData();
      } else {
        setError(res?.message || t('damages.approvalFailed', 'Approval failed'));
      }
    } catch (err) {
      setError(err.message || t('damages.approvalNetworkError', 'Approval network error'));
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!rejectionReason.trim()) {
      setError(t('damages.rejectionReasonRequired', 'Please provide a rejection reason'));
      return;
    }
    setError('');
    setActionSuccess('');
    try {
      setSubmittingAction(true);
      const res = await rejectDamage(rejectingReport.damage_id, {
        rejection_reason: rejectionReason.trim(),
      });
      if (res?.success) {
        setActionSuccess(t('damages.rejectedIdSuccess', 'Damage report #{{id}} rejected.', { id: rejectingReport.damage_id }));
        setRejectingReport(null);
        if (selectedReport?.damage_id === rejectingReport.damage_id) setSelectedReport(null);
        await loadReportsData();
      } else {
        setError(res?.message || t('damages.rejectionFailed', 'Rejection failed'));
      }
    } catch (err) {
      setError(err.message || t('damages.rejectionNetworkError', 'Rejection network error'));
    } finally {
      setSubmittingAction(false);
    }
  };

  // Filtered reports displayed in table
  const displayedReports = useMemo(() => {
    return reports;
  }, [reports]);

  return (
    <AdminPageShell>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">{t('damages.title', 'Damage Management')}</h1>
            <p className="text-sm text-slate-400 mt-1">
              {t('damages.subtitle', 'Record, track, and manage stock write-offs with batch-level traceability and approval workflow.')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setShowCreateModal(true);
                setError('');
                setActionSuccess('');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white keep-white font-medium shadow-lg shadow-red-600/20 transition-all text-sm"
            >
              <span className="text-lg leading-none">+</span>
              {t('damages.reportDamagedStock', 'Report Damaged Stock')}
            </button>
            <button
              onClick={() => {
                loadReportsData();
                loadCatalogueData();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/5 transition-all text-sm"
              title={t('damages.refreshReports', 'Refresh reports')}
            >
              <span className={loading ? 'animate-spin' : ''}>↻</span>
              {t('common.refresh', 'Refresh')}
            </button>
          </div>
        </div>

        {/* Global Notifications */}
        {actionSuccess && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm flex items-center justify-between">
            <span>✓ {actionSuccess}</span>
            <button onClick={() => setActionSuccess('')} className="text-emerald-400/60 hover:text-emerald-300">✕</button>
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm flex items-center justify-between">
            <span>⚠ {error}</span>
            <button onClick={() => setError('')} className="text-rose-400/60 hover:text-rose-300">✕</button>
          </div>
        )}

        {/* 4 Small Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-white/5 rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t('damages.totalReports', 'Total Reports')}</div>
            <div className="text-2xl sm:text-3xl font-bold text-white mt-2">
              {summary?.total_reports ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">{t('damages.allTimeRecorded', 'All time recorded')}</div>
          </div>
          <div className="bg-slate-900 border border-amber-500/20 rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">{t('damages.pendingReview', 'Pending Review')}</div>
            <div className="text-2xl sm:text-3xl font-bold text-amber-400 mt-2">
              {summary?.pending_reports ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">{t('damages.awaitingInspection', 'Awaiting inspection')}</div>
          </div>
          <div className="bg-slate-900 border border-emerald-500/20 rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">{t('damages.approvedWriteOffs', 'Approved Write-Offs')}</div>
            <div className="text-2xl sm:text-3xl font-bold text-emerald-400 mt-2">
              {summary?.approved_reports ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">{t('damages.stockDeducted', 'Stock deducted')}</div>
          </div>
          <div className="bg-slate-900 border border-rose-500/20 rounded-2xl p-4 sm:p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-rose-400">{t('damages.status.rejected', 'Rejected')}</div>
            <div className="text-2xl sm:text-3xl font-bold text-rose-400 mt-2">
              {summary?.rejected_reports ?? 0}
            </div>
            <div className="text-xs text-slate-500 mt-1">{t('damages.disallowedClaims', 'Disallowed claims')}</div>
          </div>
        </div>

        {/* Search & Status Filters */}
        <div className="bg-slate-900 border border-white/5 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            {/* Status Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {[
                { id: 'all', label: t('damages.allReports', 'All Reports'), count: summary?.total_reports },
                { id: 'pending', label: t('damages.status.pending', 'Pending'), count: summary?.pending_reports, highlight: 'amber' },
                { id: 'approved', label: t('damages.status.approved', 'Approved'), count: summary?.approved_reports, highlight: 'emerald' },
                { id: 'rejected', label: t('damages.status.rejected', 'Rejected'), count: summary?.rejected_reports, highlight: 'rose' },
              ].map(tab => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all flex items-center gap-2 ${
                      isActive
                        ? 'bg-red-600 text-white keep-white shadow-md shadow-red-600/20'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        isActive ? 'bg-white/20 text-white keep-white' : 'bg-slate-700 text-slate-300'
                      }`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative min-w-[240px] sm:w-80">
              <input
                type="text"
                placeholder={t('damages.searchPlaceholder', 'Search product, supplier, or PO...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full px-3.5 py-2 pl-9 bg-slate-800/90 border border-white/10 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500/50"
              />
              <span className="absolute left-3 top-2.5 text-slate-500 text-xs">🔍</span>
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300 text-xs"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Damage Records Table */}
          <div className="overflow-x-auto rounded-xl border border-white/5">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-800/60 text-xs uppercase text-slate-400 font-semibold border-b border-white/5">
                <tr>
                  <th className="px-4 py-3">{t('damages.col.reportDate', 'Report Date')}</th>
                  <th className="px-4 py-3">{t('products.productName', 'Product')}</th>
                  <th className="px-4 py-3">{t('damages.col.categorySize', 'Category & Size')}</th>
                  <th className="px-4 py-3">{t('damages.col.batchPoRef', 'Batch / PO Ref')}</th>
                  <th className="px-4 py-3">{t('suppliers.supplierCol', 'Supplier')}</th>
                  <th className="px-4 py-3">{t('damages.col.damagedQty', 'Damaged Qty')}</th>
                  <th className="px-4 py-3">{t('damages.reasonCol', 'Reason')}</th>
                  <th className="px-4 py-3">{t('common.status', 'Status')}</th>
                  <th className="px-4 py-3 text-right">{t('common.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {loading ? (
                  <tr>
                    <td colSpan="9" className="px-4 py-8 text-center text-slate-400">
                      <div className="inline-flex items-center gap-2">
                        <span className="animate-spin">↻</span> {t('damages.loadingRecords', 'Loading damage records...')}
                      </div>
                    </td>
                  </tr>
                ) : displayedReports.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="px-4 py-12 text-center text-slate-400">
                      <div className="max-w-sm mx-auto text-center space-y-2">
                        <div className="text-2xl">📦</div>
                        <div className="text-base font-semibold text-slate-200">{t('damages.noneFound', 'No damage reports found')}</div>
                        <p className="text-xs text-slate-400">
                          {search
                            ? t('damages.noSearchMatches', 'No records matching "{{query}}". Try searching for another product, supplier, or purchase reference.', { query: search })
                            : activeTab !== 'all'
                            ? t('damages.noStatusRecords', 'No {{status}} damage records currently on file.', { status: t(`damages.status.${activeTab}`, activeTab) })
                            : t('damages.noneYetHint', 'No damage write-offs have been reported yet. Click "+ Report Damaged Stock" to record damage.')}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedReports.map(report => {
                    const isPending = report.status === 'pending';
                    const isApproved = report.status === 'approved';
                    const isRejected = report.status === 'rejected';

                    return (
                      <tr key={report.damage_id} className="hover:bg-slate-800/40 transition-colors">
                        {/* Report Date */}
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-400">
                          {formatDateTime(report.created_at)}
                        </td>

                        {/* Product */}
                        <td className="px-4 py-3 font-medium text-white">
                          <div className="flex items-center gap-1.5">
                            <span>{report.product_name}</span>
                            {report.brand_name && (
                              <span className="text-xs text-slate-400">({report.brand_name})</span>
                            )}
                          </div>
                        </td>

                        {/* Category & Size */}
                        <td className="px-4 py-3 whitespace-nowrap text-xs">
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium mr-1.5">
                            {report.category_name}
                          </span>
                          {report.size && (
                            <span className="text-slate-400 font-mono text-[11px]">{report.size}</span>
                          )}
                        </td>

                        {/* Batch / PO Reference */}
                        <td className="px-4 py-3 whitespace-nowrap text-xs">
                          <div className="font-mono text-slate-200">
                            {t('dashboard.batchNumber', 'Batch #{{id}}', { id: report.batch_id })}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {report.purchase_reference || `PO-${report.purchase_id || '—'}`}
                          </div>
                        </td>

                        {/* Supplier */}
                        <td className="px-4 py-3 text-xs text-slate-300">
                          {report.supplier_name || '—'}
                        </td>

                        {/* Damaged Quantity & Unit */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-semibold text-white">
                            {report.quantity} {report.damage_unit || t('damages.packageWord', 'package')}
                          </div>
                          {report.package_equivalent && report.damage_unit === 'Bottle' && (
                            <div className="text-[11px] text-slate-400">
                              ≈ {Number(report.package_equivalent).toFixed(4)} {report.batch_stock_unit || t('damages.pkgShort', 'pkg')}
                            </div>
                          )}
                          {Number(report.damage_value || 0) > 0 && (
                            <div className="text-[11px] text-red-400 font-mono">
                              {formatETB(report.damage_value)}
                            </div>
                          )}
                        </td>

                        {/* Reason */}
                        <td className="px-4 py-3 text-xs">
                          <span className="text-slate-300">
                            {report.reason || t('dashboard.unspecifiedReason', 'Unspecified')}
                          </span>
                          {report.description && (
                            <p className="text-[11px] text-slate-500 truncate max-w-[140px]" title={report.description}>
                              {report.description}
                            </p>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isPending && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse"></span>
                              {t('damages.status.pending', 'Pending')}
                            </span>
                          )}
                          {isApproved && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              ✓ {t('damages.status.approved', 'Approved')}
                            </span>
                          )}
                          {isRejected && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                              ✕ {t('damages.status.rejected', 'Rejected')}
                            </span>
                          )}
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-2">
                            {isPending && canApprove && (
                              <>
                                <button
                                  onClick={() => handleApprove(report.damage_id)}
                                  disabled={submittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white keep-white text-xs font-medium transition-all"
                                  title={t('damages.approveWriteOffHint', 'Approve write-off and deduct inventory')}
                                >
                                  {t('damages.approve', 'Approve')}
                                </button>
                                <button
                                  onClick={() => {
                                    setRejectingReport(report);
                                    setRejectionReason('');
                                  }}
                                  disabled={submittingAction}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white keep-white text-xs font-medium transition-all"
                                  title={t('damages.rejectClaimHint', 'Reject damage claim')}
                                >
                                  {t('damages.reject', 'Reject')}
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => setSelectedReport(report)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-all"
                              title={t('damages.viewDetailsHint', 'View batch traceability and audit details')}
                            >
                              {t('common.details', 'Details')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* REPORT DAMAGED STOCK MODAL (Product Hierarchy Workflow) */}
        {/* ------------------------------------------------------------- */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-4 sm:p-6 flex items-start sm:items-center justify-center">
            <div className="relative w-full max-w-2xl bg-slate-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden my-4 sm:my-8 max-h-[90vh] flex flex-col">
              {/* Modal Header */}
              <div className="px-6 py-4 bg-slate-800/80 border-b border-white/5 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-lg font-bold text-white">{t('damages.reportDamagedStock', 'Report Damaged Stock')}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {t('damages.createModalSubtitle', 'Select product from catalogue, choose the physical batch, and enter damage details.')}
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                >
                  ✕
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={handleCreateSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
                {/* 1. Category Selection */}
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-2">
                    {t('damages.step1Category', '1. Select Category *')}
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {categoryOptions.map(cat => {
                      const isSelected = formCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => handleCategorySelect(cat)}
                          className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all border ${
                            isSelected
                              ? 'bg-red-600 text-white keep-white border-red-500 shadow-md shadow-red-600/20'
                              : 'bg-slate-800 text-slate-300 border-white/5 hover:bg-slate-750 hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Brand Selection */}
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-2">
                    {t('damages.step2Brand', '2. Select Brand *')}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {availableBrands.map(b => {
                      const isSelected = formBrand.toLowerCase() === b.name.toLowerCase();
                      return (
                        <button
                          key={b.brand_id}
                          type="button"
                          onClick={() => handleBrandSelect(b.name)}
                          className={`py-1.5 px-3.5 rounded-xl text-xs font-medium transition-all border ${
                            isSelected
                              ? 'bg-red-600 text-white keep-white border-red-500 font-semibold'
                              : 'bg-slate-800 text-slate-300 border-white/5 hover:bg-slate-700'
                          }`}
                        >
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3 & 4. Product / Flavor & Size Selection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Product Dropdown */}
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                      {t('damages.step3Product', '3. Select Product / Flavor *')}
                    </label>
                    <select
                      value={formProductId}
                      onChange={(e) => handleProductSelect(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50"
                      required
                    >
                      <option value="">{t('damages.chooseProductOption', '-- Choose product --')}</option>
                      {matchingProducts.map(p => (
                        <option key={p.product_id} value={p.product_id}>
                          {p.name} {p.size ? `(${p.size})` : ''}
                        </option>
                      ))}
                    </select>
                    {matchingProducts.length === 0 && (
                      <p className="text-[11px] text-amber-400 mt-1">
                        {t('damages.noBrandProducts', 'No active products configured for {{brand}}.', { brand: formBrand })}
                      </p>
                    )}
                  </div>

                  {/* Size Dropdown (Only for Water and Juice) */}
                  {formCategory !== 'Soft Drinks' && (
                    <div>
                      <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                        {t('damages.step4Size', '4. Container Size *')}
                      </label>
                      <select
                        value={formSize}
                        onChange={(e) => handleSizeSelect(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50"
                      >
                        <option value="">{t('damages.chooseSizeOption', '-- Choose size --')}</option>
                        {availableSizes.map(sz => (
                          <option key={sz} value={sz}>{sz}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* 5. Physical Stock Batch Selection */}
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                    {t('damages.step5Batch', '5. Select Physical Stock Batch *')}
                  </label>
                  {availableBatches.length === 0 ? (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs">
                      ⚠ {t('damages.noBatchesWarning', 'No stock batches with available quantity found for this product. Make sure inventory has been received via Purchases.')}
                    </div>
                  ) : (
                    <select
                      value={formBatchId}
                      onChange={(e) => setFormBatchId(e.target.value)}
                      className="w-full px-3 py-2.5 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50"
                      required
                    >
                      <option value="">{t('damages.chooseBatchOption', '-- Choose physical batch where damage occurred --')}</option>
                      {availableBatches.map(b => {
                        const poRef = b.purchase_reference || `PO-${b.purchase_id || '—'}`;
                        const onHandStr = `${b.quantity_on_hand} ${b.stock_unit || packageUnit}`;
                        const looseStr = b.loose_units ? ` + ${b.loose_units} ${t('damages.looseWord', 'loose')}` : '';
                        const expStr = b.expiry_date ? formatDate(b.expiry_date) : t('stock.noExpiry', 'No exp');
                        const costStr = formatETB(b.unit_cost);
                        return (
                          <option key={b.batch_id} value={b.batch_id}>
                            {t('dashboard.batchNumber', 'Batch #{{id}}', { id: b.batch_id })} · {poRef} · {t('stock.supplierLabel', 'Supplier:')} {b.supplier_name || '—'} · {t('stock.stockColon', 'Stock:')} {onHandStr}{looseStr} · {t('damages.costLabel', 'Cost:')} {costStr} · {t('stock.expShort', 'Exp')}: {expStr}
                          </option>
                        );
                      })}
                    </select>
                  )}
                </div>

                {/* Selected Batch Context Card */}
                {selectedBatch && (
                  <div className="p-3.5 bg-slate-800/60 rounded-xl border border-white/5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">{t('suppliers.supplierCol', 'Supplier')}</span>
                      <span className="text-white font-medium">{selectedBatch.supplier_name || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">{t('stock.col.purchaseRef', 'Purchase Ref')}</span>
                      <span className="text-white font-mono">{selectedBatch.purchase_reference || `PO-${selectedBatch.purchase_id}`}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">{t('damages.batchUnitCost', 'Batch Unit Cost')}</span>
                      <span className="text-emerald-400 font-mono">{formatETB(selectedBatch.unit_cost)} / {packageUnit}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px] uppercase">{t('damages.availableStock', 'Available Stock')}</span>
                      <span className="text-white font-semibold">
                        {selectedBatch.quantity_on_hand} {packageUnit}
                        {selectedBatch.loose_units > 0 && ` (${selectedBatch.loose_units} ${t('damages.looseWord', 'loose')})`}
                      </span>
                    </div>
                  </div>
                )}

                {/* 6. Damage Quantity and Unit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                      {t('damages.step6Unit', '6. Damage Unit *')}
                    </label>
                    <select
                      value={formDamageUnit}
                      onChange={(e) => setFormDamageUnit(e.target.value)}
                      disabled={!selectedBatch}
                      className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50 disabled:opacity-50"
                    >
                      {unitOptions.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    {!piecesPerUnit && (
                      <p className="text-[11px] text-amber-400 mt-1">
                        ℹ {t('damages.bottleDisabledHint', 'Bottle selection disabled: packaging conversion not configured.')}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                      {t('damages.damageQuantityRequired', 'Damage Quantity *')}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={formCalculations.maxAllowed || 9999}
                      value={formQuantity}
                      onChange={(e) => setFormQuantity(e.target.value)}
                      disabled={!selectedBatch}
                      className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50 disabled:opacity-50 font-mono"
                      required
                    />
                    {selectedBatch && (
                      <p className="text-[11px] text-slate-400 mt-1">
                        {t('damages.maxAvailable', 'Max available: {{max}} {{unit}}s', { max: formCalculations.maxAllowed, unit: formDamageUnit })}
                      </p>
                    )}
                  </div>
                </div>

                {/* Real-time Calculation Preview Card */}
                {selectedBatch && (
                  <div className="p-3.5 bg-slate-800/40 rounded-xl border border-red-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-slate-400">{t('damages.inventoryPackageEqColon', 'Inventory Package Equivalent:')} </span>
                      <span className="font-semibold text-white font-mono">
                        {formCalculations.pkgEquiv} {packageUnit}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">{t('damages.estimatedFinancialLossColon', 'Estimated Financial Loss:')} </span>
                      <span className="font-semibold text-red-400 font-mono text-sm">
                        {formatETB(formCalculations.estimatedLoss)}
                      </span>
                    </div>
                  </div>
                )}

                {/* 7. Optional Details */}
                <div className="space-y-3 pt-2 border-t border-white/5">
                  <div className="text-xs font-semibold uppercase text-slate-400">
                    {t('damages.step7AdditionalInfo', '7. Additional Information (Optional)')}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        {t('damages.damageReasonOptional', 'Damage Reason (Optional)')}
                      </label>
                      <select
                        value={formReason}
                        onChange={(e) => setFormReason(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50"
                      >
                        <option value="">{t('damages.noneSelectReason', '-- None / Select reason --')}</option>
                        {REASON_OPTIONS.map(r => (
                          <option key={r} value={r}>{t(`damages.reasons.${r.toLowerCase().replace(/\s+/g, '_')}`, r)}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        {t('damages.evidenceReferenceOptional', 'Photo / Evidence Reference (Optional)')}
                      </label>
                      <input
                        type="text"
                        placeholder={t('damages.evidencePlaceholder', 'https://... or photo reference ID')}
                        value={formEvidenceUrl}
                        onChange={(e) => setFormEvidenceUrl(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      {t('damages.incidentDescriptionOptional', 'Incident Description / Notes (Optional)')}
                    </label>
                    <textarea
                      rows="2"
                      placeholder={t('damages.incidentPlaceholder', 'Brief details about where or how the damage occurred...')}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50 resize-none"
                    />
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium transition-colors"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingAction || !selectedBatch || availableBatches.length === 0}
                    className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white keep-white text-sm font-semibold transition-all disabled:opacity-50 shadow-lg shadow-red-600/20"
                  >
                    {submittingAction ? t('common.submitting', 'Submitting...') : t('damages.submitReport', 'Submit Report')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* DETAIL & BATCH TRACEABILITY MODAL */}
        {/* ------------------------------------------------------------- */}
        {selectedReport && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-sm p-4 sm:p-6 flex items-start sm:items-center justify-center">
            <div className="relative w-full max-w-lg bg-slate-900 border border-white/10 rounded-2xl shadow-2xl overflow-hidden my-4 sm:my-8 max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 bg-slate-800/80 border-b border-white/5 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="text-base font-bold text-white">
                    {t('damages.reportNumberTitle', 'Damage Report #{{id}}', { id: selectedReport.damage_id })}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {t('damages.loggedOnBy', 'Logged on {{date}} by {{name}}', {
                      date: formatDateTime(selectedReport.created_at),
                      name: selectedReport.reported_by_name || t('damages.staffDefault', 'Staff'),
                    })}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedReport(null)}
                  className="w-8 h-8 rounded-lg bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-colors"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs overflow-y-auto flex-1">
                {/* Product & Batch Summary */}
                <div className="p-3 bg-slate-800/50 rounded-xl border border-white/5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('products.productName', 'Product')}:</span>
                    <span className="text-white font-medium">{selectedReport.product_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.brandCategoryColon', 'Brand & Category:')}</span>
                    <span className="text-slate-300">{selectedReport.brand_name} · {selectedReport.category_name}</span>
                  </div>
                  {selectedReport.size && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('products.size', 'Size')}:</span>
                      <span className="text-slate-300 font-mono">{selectedReport.size}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('reports.batchId', 'Batch ID')}:</span>
                    <span className="text-slate-200 font-mono">{t('dashboard.batchNumber', 'Batch #{{id}}', { id: selectedReport.batch_id })}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.purchaseReferenceColon', 'Purchase Reference:')}</span>
                    <span className="text-slate-200 font-mono">{selectedReport.purchase_reference || `PO-${selectedReport.purchase_id}`}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('stock.supplierLabel', 'Supplier:')}</span>
                    <span className="text-slate-300">{selectedReport.supplier_name || '—'}</span>
                  </div>
                  {selectedReport.batch_expiry_date && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('reports.expiryDateCol', 'Expiry Date')}:</span>
                      <span className="text-slate-300">{formatDate(selectedReport.batch_expiry_date)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.batchUnitCost', 'Batch Unit Cost')}:</span>
                    <span className="text-emerald-400 font-mono">{formatETB(selectedReport.unit_cost)}</span>
                  </div>
                </div>

                {/* Damage & Financial Loss */}
                <div className="p-3 bg-slate-800/50 rounded-xl border border-white/5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.damagedQuantityColon', 'Damaged Quantity:')}</span>
                    <span className="text-white font-semibold">
                      {selectedReport.quantity} {selectedReport.damage_unit || t('damages.packageWord', 'package')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.packageEquivalentColon', 'Package Equivalent:')}</span>
                    <span className="text-slate-300 font-mono">
                      {Number(selectedReport.package_equivalent || selectedReport.quantity).toFixed(4)} {selectedReport.batch_stock_unit || t('damages.packagesWord', 'packages')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.financialLossColon', 'Financial Loss:')}</span>
                    <span className="text-red-400 font-mono font-semibold">
                      {formatETB(selectedReport.damage_value)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('damages.reasonCol', 'Reason')}:</span>
                    <span className="text-slate-200 font-medium">{selectedReport.reason || t('dashboard.unspecifiedReason', 'Unspecified')}</span>
                  </div>
                  {selectedReport.description && (
                    <div className="pt-1 text-slate-300">
                      <span className="text-slate-500 block text-[10px] uppercase">{t('common.notes', 'Notes')}:</span>
                      {selectedReport.description}
                    </div>
                  )}
                  {selectedReport.evidence_url && (
                    <div className="pt-1 text-slate-300 truncate">
                      <span className="text-slate-500 block text-[10px] uppercase">{t('damages.evidenceWord', 'Evidence:')}</span>
                      {/^https?:\/\//i.test(selectedReport.evidence_url) ? (
                        <a
                          href={selectedReport.evidence_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-red-400 hover:underline"
                        >
                          {selectedReport.evidence_url}
                        </a>
                      ) : (
                        <span className="text-slate-400 font-mono text-xs">
                          {selectedReport.evidence_url}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Approval / Rejection Audit Trail */}
                <div className="p-3 bg-slate-800/50 rounded-xl border border-white/5 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">{t('common.status', 'Status')}:</span>
                    <span className={`font-semibold capitalize px-2 py-0.5 rounded text-[11px] ${
                      selectedReport.status === 'approved'
                        ? 'bg-emerald-500/10 text-emerald-400'
                        : selectedReport.status === 'rejected'
                        ? 'bg-rose-500/10 text-rose-400'
                        : 'bg-amber-500/10 text-amber-400'
                    }`}>
                      {t(`damages.status.${String(selectedReport.status || '').toLowerCase()}`, selectedReport.status)}
                    </span>
                  </div>
                  {selectedReport.approved_by_name && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('damages.processedByColon', 'Processed by:')}</span>
                      <span className="text-slate-200">{selectedReport.approved_by_name}</span>
                    </div>
                  )}
                  {selectedReport.approved_at && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">{t('damages.processedAtColon', 'Processed at:')}</span>
                      <span className="text-slate-300">{formatDateTime(selectedReport.approved_at)}</span>
                    </div>
                  )}
                  {selectedReport.rejection_reason && (
                    <div className="pt-1 text-rose-400">
                      <span className="text-slate-500 block text-[10px] uppercase">{t('damages.rejectionReasonColon', 'Rejection Reason:')}</span>
                      {selectedReport.rejection_reason}
                    </div>
                  )}
                </div>
              </div>

              {/* Detail Footer Actions */}
              <div className="px-6 py-3 bg-slate-800/80 border-t border-white/5 flex items-center justify-between shrink-0">
                <div>
                  {selectedReport.status === 'pending' && canApprove && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleApprove(selectedReport.damage_id)}
                        disabled={submittingAction}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-xs font-semibold"
                      >
                        {t('damages.approveWriteOff', 'Approve Write-Off')}
                      </button>
                      <button
                        onClick={() => {
                          setRejectingReport(selectedReport);
                          setRejectionReason('');
                        }}
                        disabled={submittingAction}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold"
                      >
                        {t('damages.reject', 'Reject')}
                      </button>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setSelectedReport(null)}
                  className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  {t('common.close', 'Close')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* REJECT MODAL (Mandatory Reason) */}
        {/* ------------------------------------------------------------- */}
        {rejectingReport && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className="relative w-full max-w-md bg-slate-900 border border-white/10 rounded-2xl shadow-2xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  {t('damages.rejectReportTitle', 'Reject Damage Report #{{id}}', { id: rejectingReport.damage_id })}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {t('damages.rejectModalHint', 'Please provide a clear reason for disallowing this write-off. No stock will be deducted.')}
                </p>
              </div>

              <form onSubmit={handleRejectSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1.5">
                    {t('damages.rejectionReasonRequiredLabel', 'Rejection Reason *')}
                  </label>
                  <textarea
                    rows="3"
                    placeholder={t('damages.rejectionPlaceholder', 'e.g. Broken during retailer transit after handover; supplier accepted replacement credit note...')}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-white/10 rounded-xl text-sm text-slate-100 focus:outline-none focus:border-red-500/50 resize-none"
                    required
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setRejectingReport(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={submittingAction || !rejectionReason.trim()}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold disabled:opacity-50"
                  >
                    {submittingAction ? t('damages.rejecting', 'Rejecting...') : t('damages.confirmRejection', 'Confirm Rejection')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminPageShell>
  );
}
