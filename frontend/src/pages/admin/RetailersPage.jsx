import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  listRetailers,
  createRetailer,
  approveRetailer,
  getRetailerSummary,
  toggleRetailerStatus
} from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import ToastContainer from '../../components/common/ToastContainer';
import ModalPortal from '../../components/common/ModalPortal';
import { useAuth } from '../../context/AuthContext';

export default function RetailersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canManageRetailers = ['admin', 'manager'].includes(user?.role);
  const [retailers, setRetailers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [pagination, setPagination] = useState({ total: 0, page: 1, page_size: 20, total_pages: 1 });
  const [loading, setLoading] = useState(true);

  // Backend Filters & Search
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // all, active, inactive
  const [creditFilter, setCreditFilter] = useState('all'); // all, approved, cash_only
  const [standingFilter, setStandingFilter] = useState('all'); // all, fully_settled, partially_settled, unpaid_credit, no_orders
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortOption, setSortOption] = useState('created_at:desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Form modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({ business_name: '', phone: '', address: '', zone: '' });
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [confirmToggleRetailer, setConfirmToggleRetailer] = useState(null);

  // Quick Credit Modal
  const [creditModalRetailer, setCreditModalRetailer] = useState(null);
  const [quickCreditLimit, setQuickCreditLimit] = useState('');

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((type, message, title = '', duration) => {
    if (!message) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, message, duration }]);
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const oRes = await getRetailerSummary();
      if (oRes?.success) {
        setSummary(oRes.data);
      } else if (oRes?.message) {
        pushToast('warning', oRes.message, t('retailers.summaryWarning', 'Summary Warning'));
      }
    } catch {
      pushToast('warning', t('retailers.summaryRefreshFailed', 'Unable to refresh retailer KPI summary right now.'), t('retailers.summaryWarning', 'Summary Warning'));
    }
  }, [pushToast, t]);

  const loadRetailers = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError('');
      if (fromDate && toDate && fromDate > toDate) {
        const msg = t('retailers.invalidDateRangeMsg', 'Start registration date cannot be after the end date.');
        setLoadError(msg);
        pushToast('warning', msg, t('retailers.invalidDateRangeTitle', 'Invalid Date Range'));
        setLoading(false);
        return;
      }
      const [sort_by, sort_dir] = sortOption.split(':');
      const params = new URLSearchParams();
      params.set('exclude_walkin', 'true');
      params.set('page', String(page));
      params.set('page_size', String(pageSize));
      params.set('sort_by', sort_by);
      params.set('sort_dir', sort_dir);
      if (search.trim()) params.set('search', search.trim());
      if (activeFilter === 'active') params.set('is_active', 'true');
      if (activeFilter === 'inactive') params.set('is_active', 'false');
      if (creditFilter === 'approved') params.set('is_approved', 'true');
      if (creditFilter === 'cash_only') params.set('is_approved', 'false');
      if (standingFilter !== 'all') params.set('standing', standingFilter);
      if (fromDate) params.set('from_date', fromDate);
      if (toDate) params.set('to_date', toDate);

      const rRes = await listRetailers(params.toString());
      if (rRes?.success) {
        setRetailers(rRes.data || []);
        if (rRes.pagination) setPagination(rRes.pagination);
      } else {
        const msg = rRes?.message || t('retailers.loadFailedMsg', 'Failed to load retailers');
        setLoadError(msg);
        pushToast('error', msg, t('retailers.loadFailedTitle', 'Load Failed'));
      }
    } catch (err) {
      const msg = err?.message || t('retailers.networkLoadError', 'Network error loading customer data');
      setLoadError(msg);
      pushToast('error', msg, t('common.connectionError', 'Connection Error'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortOption, search, activeFilter, creditFilter, standingFilter, fromDate, toDate, pushToast, t]);

  useEffect(() => {
    if (canManageRetailers) {
      loadSummary();
    }
  }, [canManageRetailers, loadSummary]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadRetailers();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadRetailers]);

  const handleResetFilters = () => {
    setSearch('');
    setActiveFilter('all');
    setCreditFilter('all');
    setStandingFilter('all');
    setFromDate('');
    setToDate('');
    setSortOption('created_at:desc');
    setPage(1);
  };

  const hasActiveFilters = search || activeFilter !== 'all' || creditFilter !== 'all' || standingFilter !== 'all' || fromDate || toDate || sortOption !== 'created_at:desc';

  const handleCreateRetailer = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await createRetailer(form);
      if (res?.success) {
        pushToast(
          'success',
          t('retailers.createdSuccess', 'Retailer "{{name}}" created successfully (Active for cash sales).', { name: res.data.business_name }),
          t('retailers.registeredTitle', 'Retailer Registered')
        );
        setShowAddModal(false);
        setForm({ business_name: '', phone: '', address: '', zone: '' });
        setPage(1);
        loadRetailers();
        loadSummary();
      } else {
        pushToast('error', res?.message || t('retailers.createFailed', 'Failed to create retailer'), t('retailers.registrationError', 'Registration Error'));
      }
    } catch (err) {
      pushToast('error', err?.message || t('common.errorConnecting', 'Error connecting to server'), t('common.connectionError', 'Connection Error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveCredit = async (e) => {
    e.preventDefault();
    if (!creditModalRetailer) return;
    const limit = Number(quickCreditLimit);
    if (!Number.isFinite(limit) || limit < 0) {
      pushToast('warning', t('retailers.invalidCreditAmount', 'Credit limit must be a valid amount (0 ETB or higher).'), t('retailers.invalidCreditTitle', 'Invalid Credit Limit'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await approveRetailer(creditModalRetailer.retailer_id, { credit_limit: limit });
      if (res?.success) {
        pushToast(
          limit > 0 ? 'success' : 'warning',
          limit > 0
            ? t('retailers.creditAuthorizedMsg', 'Credit authorized for {{name}} (Limit: {{limit}}).', { name: creditModalRetailer.business_name, limit: formatETB(limit) })
            : t('retailers.cashOnlySetMsg', 'Credit limit set to ETB 0.00 for {{name}} (Cash-only).', { name: creditModalRetailer.business_name }),
          limit > 0 ? t('retailers.creditUpdatedTitle', 'Credit Updated') : t('retailers.cashOnlyTitle', 'Cash-Only Mode Set')
        );
        setCreditModalRetailer(null);
        loadRetailers();
        loadSummary();
      } else {
        pushToast('error', res?.message || t('retailers.creditAuthFailed', 'Credit authorization failed'), t('retailers.authErrorTitle', 'Authorization Error'));
      }
    } catch (err) {
      pushToast('error', err?.message || t('retailers.creditUpdateError', 'Error updating credit limit'), t('common.connectionError', 'Connection Error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!confirmToggleRetailer) return;
    const target = confirmToggleRetailer;
    setSubmitting(true);
    try {
      const res = await toggleRetailerStatus(target.retailer_id);
      if (res?.success) {
        const activeNow = Boolean(res.data?.is_active);
        pushToast(
          activeNow ? 'success' : 'warning',
          activeNow
            ? t('retailers.nowActiveMsg', '{{name}} is now Active.', { name: target.business_name })
            : t('retailers.nowSuspendedMsg', '{{name}} is now Suspended.', { name: target.business_name }),
          activeNow ? t('retailers.activatedTitle', 'Retailer Activated') : t('retailers.suspendedTitle', 'Retailer Suspended')
        );
        setConfirmToggleRetailer(null);
        loadRetailers();
        loadSummary();
      } else {
        pushToast('error', res?.message || t('retailers.statusUpdateFailed', 'Status update failed'), t('retailers.statusErrorTitle', 'Status Error'));
      }
    } catch (err) {
      pushToast('error', err?.message || t('retailers.statusToggleError', 'Error toggling retailer status'), t('common.connectionError', 'Connection Error'));
    } finally {
      setSubmitting(false);
    }
  };

  const translateStanding = (standing) => {
    if (standing === 'Fully Settled') return t('retailers.fullySettled', 'Fully Settled');
    if (standing === 'Partially Settled') return t('retailers.partiallySettled', 'Partially Settled');
    if (standing === 'Unpaid Credit') return t('retailers.unpaidCredit', 'Unpaid Credit');
    if (standing === 'No Orders') return t('retailers.noOrders', 'No Orders');
    return standing;
  };

  const rowOffset = (pagination.page - 1) * pagination.page_size;

  return (
    <AdminPageShell accent="#a855f7">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <PageHeader
        title={t('retailers.pageTitle', 'Retailers & Customer Accounts')}
        subtitle={t('retailers.pageSubtitle', 'Manage customer relationships, credit authorization, and settlement standing')}
        fallbackTo="/admin"
        action={canManageRetailers && (
          <button
            type="button"
            onClick={() => {
              setForm({ business_name: '', phone: '', address: '', zone: '' });
              setShowAddModal(true);
            }}
            className="bg-purple-500 hover:bg-purple-600 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
          >
            + {t('retailers.addRetailer', 'Add Retailer')}
          </button>
        )}
      />

      {loadError && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-sm mb-4 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadRetailers}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white keep-white text-xs font-semibold shrink-0"
          >
            {t('common.retry', 'Retry')}
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 mb-6">
          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.totalRetailers', 'Total Retailers')}</p>
            <p className="text-2xl font-bold text-white mt-1 tabular-nums">{summary.total_retailers}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.credit_approved_retailers} {t('retailers.creditApprovedShort', 'credit approved')}</p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.activeRetailers', 'Active Retailers')}</p>
            <p className="text-2xl font-bold text-green-400 mt-1 tabular-nums">{summary.active_retailers}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.inactive_retailers} {t('retailers.suspendedShort', 'suspended')}</p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.withCreditDebt', 'With Credit Debt')}</p>
            <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{summary.retailers_with_debt}</p>
            <p className="text-xs text-slate-500 mt-1">{t('retailers.customersOwing', 'Customers owing balance')}</p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20 col-span-2 md:col-span-1">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.outstandingDebt', 'Outstanding Debt')}</p>
            <p className={`text-xl font-bold mt-1 tabular-nums ${summary.total_outstanding_debt > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
              {formatETB(summary.total_outstanding_debt)}
            </p>
            <p className="text-xs text-slate-500 mt-1">{t('retailers.limitLabel', 'Limit')}: {formatETB(summary.total_credit_limit)}</p>
          </div>

          <div className="bg-slate-900/70 border border-emerald-500/15 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-emerald-400/80 uppercase tracking-wider">{t('retailers.fullySettled', 'Fully Settled')}</p>
            <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{summary.settlement_counts.fully_settled}</p>
            <p className="text-xs text-slate-500 mt-1">{t('retailers.zeroBalance', 'Zero balance')}</p>
          </div>

          <div className="bg-slate-900/70 border border-amber-500/15 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-amber-400/80 uppercase tracking-wider">{t('retailers.partialSettled', 'Partial Settled')}</p>
            <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{summary.settlement_counts.partially_settled}</p>
            <p className="text-xs text-slate-500 mt-1">{t('retailers.partialPayments', 'Partial payments')}</p>
          </div>

          <div className="bg-slate-900/70 border border-rose-500/15 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-rose-400/80 uppercase tracking-wider">{t('retailers.unpaidBalances', 'Unpaid Balances')}</p>
            <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{summary.settlement_counts.unpaid_credit}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.settlement_counts.no_orders} {t('retailers.noOrdersShort', 'no orders')}</p>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4 mb-6 backdrop-blur-sm shadow-xl shadow-black/20 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              placeholder={t('retailers.searchPlaceholder', 'Search by retailer name, Ethiopian phone (+251 / 09...), or zone...')}
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-purple-500/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeFilter}
              onChange={e => { setActiveFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="all">{t('retailers.allStatuses', 'All Statuses')}</option>
              <option value="active">{t('retailers.activeOnly', 'Active Only')}</option>
              <option value="inactive">{t('retailers.inactiveSuspended', 'Inactive / Suspended')}</option>
            </select>

            <select
              value={creditFilter}
              onChange={e => { setCreditFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="all">{t('retailers.allCreditTypes', 'All Credit Types')}</option>
              <option value="approved">{t('retailers.creditApproved', 'Credit Approved')}</option>
              <option value="cash_only">{t('retailers.cashOnly', 'Cash Only')}</option>
            </select>

            <select
              value={standingFilter}
              onChange={e => { setStandingFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="all">{t('retailers.allStandings', 'All Standings')}</option>
              <option value="fully_settled">{t('retailers.fullySettled', 'Fully Settled')}</option>
              <option value="partially_settled">{t('retailers.partiallySettled', 'Partially Settled')}</option>
              <option value="unpaid_credit">{t('retailers.unpaidBalances', 'Unpaid Balances')}</option>
              <option value="no_orders">{t('retailers.noOrders', 'No Orders')}</option>
            </select>

            <select
              value={sortOption}
              onChange={e => { setSortOption(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50"
            >
              <option value="created_at:desc">{t('retailers.sortNewest', 'Newest Registered')}</option>
              <option value="created_at:asc">{t('retailers.sortOldest', 'Oldest Registered')}</option>
              <option value="name:asc">{t('retailers.sortNameAsc', 'Name (A-Z)')}</option>
              <option value="name:desc">{t('retailers.sortNameDesc', 'Name (Z-A)')}</option>
              <option value="purchases:desc">{t('retailers.sortHighestPurchases', 'Highest Purchases')}</option>
              <option value="paid:desc">{t('retailers.sortHighestPaid', 'Highest Paid')}</option>
              <option value="debt:desc">{t('retailers.sortHighestDebt', 'Highest Debt')}</option>
              <option value="debt:asc">{t('retailers.sortLowestDebt', 'Lowest Debt')}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{t('retailers.registeredColon', 'Registered:')}</span>
            <input
              type="date"
              value={fromDate}
              onChange={e => { setFromDate(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white dark:[color-scheme:dark]"
            />
            <span>{t('common.to', 'to')}</span>
            <input
              type="date"
              value={toDate}
              onChange={e => { setToDate(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white dark:[color-scheme:dark]"
            />
            {hasActiveFilters && (
              <button
                onClick={handleResetFilters}
                className="ml-2 text-purple-400 hover:text-purple-300 font-medium underline"
              >
                {t('common.resetFilters', 'Reset Filters')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>{t('common.rowsPerPage', 'Rows per page:')}</span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-lg px-2 py-1 text-xs text-white"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>
      </div>

      {/* Retailers Table */}
      <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-900/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
            <tr>
              <th className="py-3.5 px-4 w-12">#</th>
              <th className="py-3.5 px-4">{t('retailers.retailerName', 'Retailer Name')}</th>
              <th className="py-3.5 px-4">{t('common.phone', 'Phone')}</th>
              <th className="py-3.5 px-4">{t('retailers.registered', 'Registered')}</th>
              <th className="py-3.5 px-4 text-center">{t('navigation.sales', 'Sales')}</th>
              <th className="py-3.5 px-4 text-right">{t('suppliers.totalPurchased', 'Total Purchased')}</th>
              <th className="py-3.5 px-4 text-right">{t('suppliers.totalPaid', 'Total Paid')}</th>
              <th className="py-3.5 px-4 text-right">{t('suppliers.outstanding', 'Outstanding')}</th>
              <th className="py-3.5 px-4 text-center">{t('common.status', 'Status')}</th>
              <th className="py-3.5 px-4 text-right">{t('common.actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-slate-400 text-sm">
                  {t('retailers.loadingRetailers', 'Loading retailers...')}
                </td>
              </tr>
            ) : retailers.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-slate-500 text-sm">
                  {t('retailers.noMatch', 'No retailers matching your criteria.')}
                </td>
              </tr>
            ) : (
              retailers.map((r, idx) => {
                const debt = Number(r.outstanding_balance ?? r.total_debt ?? 0);
                return (
                  <tr key={r.retailer_id} className="hover:bg-white/5 transition">
                    <td className="py-3.5 px-4 text-slate-500 font-mono text-xs">
                      {rowOffset + idx + 1}
                    </td>
                    <td className="py-3.5 px-4">
                      <Link
                        to={`/admin/retailers/${r.retailer_id}`}
                        className="font-bold text-white hover:text-purple-300 transition block"
                      >
                        {r.business_name}
                      </Link>
                      <span className="text-xs text-slate-500">
                        ID #{r.retailer_id}{r.zone ? ` · ${r.zone}` : ''}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-slate-300 text-xs font-mono whitespace-nowrap">
                      {r.phone}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400 text-xs whitespace-nowrap">
                      {formatDate(r.created_at)}
                    </td>

                    <td className="py-3.5 px-4 text-center tabular-nums text-slate-300 font-medium">
                      {r.total_sales_count}
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums text-slate-200 font-medium whitespace-nowrap">
                      {formatETB(r.total_sales_amount)}
                    </td>

                    <td className="py-3.5 px-4 text-right tabular-nums text-emerald-400 font-medium whitespace-nowrap">
                      {formatETB(r.total_paid)}
                    </td>

                    <td className={`py-3.5 px-4 text-right tabular-nums font-bold whitespace-nowrap ${debt > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                      {formatETB(debt)}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <div className="flex flex-col items-center gap-1">
                        <div className="flex items-center gap-1">
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setConfirmToggleRetailer(r)}
                              title={t('retailers.toggleTitle', 'Click to toggle active/suspended')}
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer transition ${
                                r.is_active
                                  ? 'bg-green-500/15 text-green-400 border-green-500/30 hover:bg-green-500/25'
                                  : 'bg-red-500/15 text-red-400 border-red-500/30 hover:bg-red-500/25'
                              }`}
                            >
                              {r.is_active ? t('common.active', 'Active') : t('retailers.suspended', 'Suspended')}
                            </button>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                                r.is_active
                                  ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                  : 'bg-red-500/15 text-red-400 border-red-500/30'
                              }`}
                            >
                              {r.is_active ? t('common.active', 'Active') : t('retailers.suspended', 'Suspended')}
                            </span>
                          )}
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            r.is_approved
                              ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                              : 'bg-slate-700/50 text-slate-400 border-white/10'
                          }`}>
                            {r.is_approved ? t('pos.credit', 'Credit') : t('pos.cash', 'Cash')}
                          </span>
                        </div>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          r.standing === 'Fully Settled'
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                            : r.standing === 'Partially Settled'
                            ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                            : r.standing === 'Unpaid Credit'
                            ? 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                            : 'bg-slate-500/10 text-slate-400 border-slate-500/25'
                        }`}>
                          {translateStanding(r.standing)}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                      {canManageRetailers && (
                        <Link
                          to={`/admin/retailers/${r.retailer_id}`}
                          className="inline-block px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 text-xs font-semibold transition"
                        >
                          {t('common.detailsArrow', 'Details →')}
                        </Link>
                      )}
                      {isAdmin && (
                        <button
                          onClick={() => {
                            setCreditModalRetailer(r);
                            setQuickCreditLimit(String(r.credit_limit || 0));
                          }}
                          className="text-xs font-semibold text-slate-400 hover:text-white transition"
                        >
                          {t('pos.credit', 'Credit')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 px-2 text-xs text-slate-400">
        <div>
          {t('retailers.showingCount', 'Showing {{from}} to {{to}} of {{total}} retailers', {
            from: retailers.length > 0 ? rowOffset + 1 : 0,
            to: rowOffset + retailers.length,
            total: pagination.total
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-slate-200 disabled:opacity-40 hover:bg-slate-700 transition"
          >
            {t('common.previous', 'Previous')}
          </button>
          <span className="px-2">
            {t('common.pageOfTotal', 'Page {{page}} of {{total}}', { page: pagination.page, total: pagination.total_pages })}
          </span>
          <button
            disabled={page >= pagination.total_pages}
            onClick={() => setPage(p => Math.min(pagination.total_pages, p + 1))}
            className="px-3 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-slate-200 disabled:opacity-40 hover:bg-slate-700 transition"
          >
            {t('common.next', 'Next')}
          </button>
        </div>
      </div>

      {/* Modal: Create Retailer */}
      {showAddModal && (
        <ModalPortal onClose={() => !submitting && setShowAddModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white mb-2">{t('retailers.registerNewTitle', 'Register New Retailer')}</h3>
            <p className="text-xs text-slate-400 mb-4">
              {t('retailers.registerNewHint', 'New retailers can immediately make fully-paid cash purchases. Credit trading requires Admin authorization.')}
            </p>
            <form onSubmit={handleCreateRetailer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.businessName', 'Business Name')} *</label>
                <input
                  type="text"
                  required
                  placeholder={t('retailers.businessNamePlaceholder', 'e.g. Bole Fresh Mart')}
                  value={form.business_name}
                  onChange={e => setForm({ ...form, business_name: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.phoneNumber', 'Phone Number')} *</label>
                <input
                  type="text"
                  required
                  placeholder={t('retailers.phonePlaceholder', 'e.g. 0911223344 or +251911223344')}
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.addressLandmark', 'Address / Landmark')}</label>
                <input
                  type="text"
                  placeholder={t('retailers.addressPlaceholder', 'e.g. Bole Medhanialem, Next to Edna Mall')}
                  value={form.address}
                  onChange={e => setForm({ ...form, address: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.deliveryZone', 'Delivery Zone')}</label>
                <input
                  type="text"
                  placeholder={t('retailers.zonePlaceholder', 'e.g. Bole, Kazanchis, Piassa')}
                  value={form.zone}
                  onChange={e => setForm({ ...form, zone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-purple-500 hover:bg-purple-600 text-white keep-white transition"
                >
                  {submitting ? t('common.creating', 'Creating...') : t('retailers.registerRetailer', 'Register Retailer')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Confirm Activate / Suspend Retailer */}
      {confirmToggleRetailer && (
        <ModalPortal onClose={() => !submitting && setConfirmToggleRetailer(null)}>
          <div className="bg-slate-900 border border-white/15 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white">
              {confirmToggleRetailer.is_active ? t('retailers.suspendAccountTitle', 'Suspend Retailer Account') : t('retailers.activateAccountTitle', 'Activate Retailer Account')}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              {confirmToggleRetailer.is_active
                ? t('retailers.confirmSuspendPrompt', 'Are you sure you want to suspend {{name}}?', { name: confirmToggleRetailer.business_name })
                : t('retailers.confirmActivatePrompt', 'Are you sure you want to activate {{name}}?', { name: confirmToggleRetailer.business_name })}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmToggleRetailer(null)}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmToggleStatus}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-bold text-white keep-white disabled:opacity-50 ${
                  confirmToggleRetailer.is_active
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {submitting
                  ? t('common.updating', 'Updating...')
                  : confirmToggleRetailer.is_active
                    ? t('retailers.confirmSuspend', 'Confirm Suspend')
                    : t('retailers.confirmActivate', 'Confirm Activate')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Quick Credit Authorization */}
      {creditModalRetailer && (
        <ModalPortal onClose={() => !submitting && setCreditModalRetailer(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white mb-2">
              {t('retailers.creditAuthModalTitle', 'Credit Authorization: {{name}}', { name: creditModalRetailer.business_name })}
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {t('retailers.creditAuthHint', 'Set maximum credit limit for this customer. Setting to 0 requires 100% upfront payment.')}
            </p>
            <form onSubmit={handleApproveCredit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.creditLimitEtb', 'Credit Limit (ETB)')}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={quickCreditLimit}
                  onChange={e => setQuickCreditLimit(e.target.value)}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white tabular-nums text-sm focus:outline-none focus:border-purple-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreditModalRetailer(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-purple-500 hover:bg-purple-600 text-white keep-white transition"
                >
                  {submitting ? t('common.saving', 'Saving...') : t('retailers.authorizeLimit', 'Authorize Limit')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </AdminPageShell>
  );
}
