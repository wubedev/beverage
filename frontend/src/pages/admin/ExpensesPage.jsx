import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getExpenseSummary,
  listExpenses,
  createExpense,
  payExpense,
  voidExpense
} from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';

const COMMON_CATEGORIES = [
  'Utilities (Water / Electricity)',
  'Rent & Storage',
  'Fuel & Transportation',
  'Vehicle Maintenance',
  'Salaries & Wages',
  'Marketing & Promotion',
  'Packaging & Supplies',
  'Office & Admin',
  'Repairs & Maintenance',
  'Security & Licenses',
  'Miscellaneous'
];

export default function ExpensesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [summary, setSummary] = useState(null);
  const [items, setItems] = useState([]);
  const [filteredActiveTotal, setFilteredActiveTotal] = useState(0);
  const [pagination, setPagination] = useState({ total: 0, page: 1, page_size: 20, total_pages: 1 });
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // all, active, voided
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Record Expense Form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    description: '',
    amount: '',
    category: COMMON_CATEGORIES[0],
    payment_method: 'cash',
    reference: '',
    reason: '',
    expense_date: new Date().toISOString().split('T')[0]
  });

  // Void Modal
  const [voidModalExpense, setVoidModalExpense] = useState(null);
  const [voidReason, setVoidReason] = useState('');

  // Pay Credit Expense Modal
  const [payModalExpense, setPayModalExpense] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payRef, setPayRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadSummary = useCallback(async () => {
    try {
      const res = await getExpenseSummary();
      if (res.success) setSummary(res.data);
    } catch {
      // summary load error handled gracefully
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('page_size', String(pageSize));
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter !== 'all') params.set('category', categoryFilter);
      if (methodFilter !== 'all') params.set('payment_method', methodFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);

      const res = await listExpenses(params.toString());
      if (res.success) {
        setItems(res.data || []);
        if (res.filtered_active_total !== undefined) {
          setFilteredActiveTotal(res.filtered_active_total);
        }
        if (res.pagination) {
          setPagination(res.pagination);
        }
      } else {
        setError(res.message || t('expenses.loadFailed', 'Failed to load expenses'));
      }
    } catch {
      setError(t('expenses.networkLoadError', 'Network error loading expenses'));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, search, categoryFilter, methodFilter, statusFilter, fromDate, toDate, t]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadExpenses();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadExpenses]);

  const handleResetFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setMethodFilter('all');
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const hasActiveFilters = search || categoryFilter !== 'all' || methodFilter !== 'all' || statusFilter !== 'all' || fromDate || toDate;

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await createExpense({
        ...form,
        amount: parseFloat(form.amount),
        expense_date: form.expense_date || undefined
      });
      if (res.success) {
        setSuccess(t('expenses.recordedSuccess', 'Expense "{{description}}" of {{amount}} recorded successfully.', {
          description: res.data.description,
          amount: formatETB(res.data.amount)
        }));
        setShowForm(false);
        setForm({
          description: '',
          amount: '',
          category: COMMON_CATEGORIES[0],
          payment_method: 'cash',
          reference: '',
          reason: '',
          expense_date: new Date().toISOString().split('T')[0]
        });
        setPage(1);
        loadExpenses();
        loadSummary();
      } else {
        setError(res.message || t('expenses.recordFailed', 'Failed to record expense'));
      }
    } catch {
      setError(t('expenses.networkSubmitError', 'Network error submitting expense'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePayExpense = async (e) => {
    e.preventDefault();
    if (!payModalExpense) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError(t('expenses.paymentPositiveError', 'Payment amount must be greater than 0.'));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await payExpense(payModalExpense.expense_id, {
        amount: amt,
        payment_method: payMethod,
        reference: payRef.trim() || undefined
      });
      if (res.success) {
        setSuccess(t('expenses.paidSuccess', 'Paid {{amount}} toward Expense #{{id}}. Remaining balance: {{balance}}.', {
          amount: formatETB(amt),
          id: payModalExpense.expense_id,
          balance: formatETB(res.data?.balance ?? 0)
        }));
        setPayModalExpense(null);
        setPayAmount('');
        setPayRef('');
        loadExpenses();
        loadSummary();
      } else {
        setError(res.message || t('expenses.payFailed', 'Failed to record expense payment'));
      }
    } catch {
      setError(t('expenses.payNetworkError', 'Error connecting to server to pay expense'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoidExpense = async (e) => {
    e.preventDefault();
    if (!voidModalExpense) return;
    if (!voidReason.trim() || voidReason.trim().length < 3) {
      setError(t('expenses.voidReasonRequired', 'A valid reason (at least 3 characters) is required to void this expense.'));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await voidExpense(voidModalExpense.expense_id, { reason: voidReason.trim() });
      if (res.success) {
        setSuccess(t('expenses.voidSuccess', 'Expense #{{id}} ({{amount}}) has been voided.', {
          id: voidModalExpense.expense_id,
          amount: formatETB(voidModalExpense.amount)
        }));
        setVoidModalExpense(null);
        setVoidReason('');
        loadExpenses();
        loadSummary();
      } else {
        setError(res.message || t('expenses.voidFailed', 'Failed to void expense'));
      }
    } catch {
      setError(t('expenses.voidNetworkError', 'Error connecting to server to void expense'));
    } finally {
      setSubmitting(false);
    }
  };

  const rowOffset = (pagination.page - 1) * pagination.page_size;

  return (
    <AdminPageShell accent="#f43f5e">
      <PageHeader
        title={t('expenses.pageTitle', 'Operating Expenses')}
        subtitle={t('expenses.pageSubtitle', 'Track operating expenditures, petty cash, fuel, utilities and audited reversals')}
        fallbackTo="/admin"
        action={
          <button
            onClick={() => { setShowForm(!showForm); setError(''); setSuccess(''); }}
            className={showForm
              ? "bg-white/10 hover:bg-white/15 text-slate-200 border border-white/10 px-4 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px]"
              : "bg-rose-500 hover:bg-rose-600 text-white keep-white px-4 py-2.5 rounded-xl text-sm font-semibold transition shadow-lg shadow-rose-500/20 min-h-[44px]"
            }
          >
            {showForm ? t('expenses.cancelForm', 'Cancel Form') : `+ ${t('expenses.recordExpense', 'Record Expense')}`}
          </button>
        }
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-sm mb-4">
          {success}
        </div>
      )}

      {/* Expense Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3 mb-6">
          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('expenses.todaysExpenses', "Today's Expenses")}</p>
            <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(summary.today_total)}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.today_count} {t('expenses.recordedToday', 'recorded today')}</p>
          </div>

          <div className="bg-slate-900/70 border border-rose-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-rose-400/90 uppercase tracking-wider">{t('common.thisMonth', 'This Month')}</p>
            <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{formatETB(summary.month_total)}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.month_count} {t('expenses.entriesThisMonth', 'entries this month')}</p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('expenses.thisYear', 'This Year')}</p>
            <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{formatETB(summary.year_total)}</p>
            <p className="text-xs text-slate-500 mt-1">{summary.year_count} {t('expenses.entriesThisYear', 'entries this year')}</p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('expenses.topCategory', 'Top Category')}</p>
            <p className="text-base font-bold text-white mt-1 truncate" title={summary.top_category || t('common.none', 'None')}>
              {summary.top_category || t('expenses.noExpenses', 'No expenses')}
            </p>
            <p className="text-xs text-rose-400 mt-1 tabular-nums">
              {summary.top_category ? formatETB(summary.top_category_amount) : '—'}
            </p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('expenses.paymentBreakdown', 'Payment Breakdown')}</p>
            <p className="text-xs text-slate-300 mt-1.5 flex justify-between">
              <span>{t('pos.cash', 'Cash')}:</span> <strong className="text-emerald-400 tabular-nums">{formatETB(summary.cash_total)}</strong>
            </p>
            <p className="text-xs text-slate-300 mt-0.5 flex justify-between">
              <span>{t('expenses.bankMobShort', 'Bank / Mob')}:</span> <strong className="text-purple-400 tabular-nums">{formatETB(summary.bank_total + summary.mobile_total)}</strong>
            </p>
            <p className="text-xs text-slate-300 mt-0.5 flex justify-between">
              <span>{t('expenses.unpaidCredit', 'Unpaid Credit')}:</span> <strong className="text-amber-400 tabular-nums">{formatETB(summary.unpaid_credit_total || 0)}</strong>
            </p>
          </div>

          <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('expenses.recordsStanding', 'Records Standing')}</p>
            <p className="text-2xl font-bold text-white mt-1 tabular-nums">{summary.active_count}</p>
            <p className="text-xs text-rose-400/80 mt-1">
              {t('expenses.voidedReversalsCount', '{{count}} voided reversals', { count: summary.voided_count })}
            </p>
          </div>
        </div>
      )}

      {/* Record Expense Form */}
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl bg-slate-900/80 border border-rose-500/20 p-5 mb-6 shadow-2xl shadow-black/30 backdrop-blur-md"
        >
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
            <h3 className="text-base font-bold text-white">{t('expenses.recordOperatingExpense', 'Record Operating Expense')}</h3>
            <span className="text-xs text-slate-400">{t('expenses.recordHint', 'Cash/bank/mobile reduce available cash immediately; credit increases payables until paid')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 mb-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.description', 'Description')} *</label>
              <input
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                placeholder={t('expenses.descriptionPlaceholder', 'e.g. Generator diesel 50L for factory')}
                required
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('expenses.amountEtb', 'Amount (ETB)')} *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={form.amount}
                onChange={e => setForm({ ...form, amount: e.target.value })}
                placeholder="0.00"
                required
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 tabular-nums focus:outline-none focus:border-rose-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.category', 'Category')} *</label>
              <input
                list="category-suggestions"
                value={form.category}
                onChange={e => setForm({ ...form, category: e.target.value })}
                placeholder={t('expenses.categoryPlaceholder', 'Select or type category...')}
                required
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
              />
              <datalist id="category-suggestions">
                {COMMON_CATEGORIES.map(cat => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('pos.paymentMethod', 'Payment Method')}</label>
              <select
                value={form.payment_method}
                onChange={e => setForm({ ...form, payment_method: e.target.value })}
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500/50"
              >
                <option value="cash">{t('expenses.cashPettyCash', 'Cash (Petty Cash)')}</option>
                <option value="bank">{t('pos.bank', 'Bank Transfer')}</option>
                <option value="mobile">{t('expenses.mobileMoneyDetail', 'Mobile Money (Telebirr/CBE Birr)')}</option>
                <option value="credit">{t('expenses.creditPayLater', 'Credit (Unpaid / Pay Later)')}</option>
                <option value="other">{t('common.other', 'Other')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('expenses.referenceReceipt', 'Reference / Receipt #')}</label>
              <input
                value={form.reference}
                onChange={e => setForm({ ...form, reference: e.target.value })}
                placeholder={t('expenses.referencePlaceholder', 'e.g. REC-9842 or Txn ID')}
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('expenses.expenseDate', 'Expense Date')} *</label>
              <input
                type="date"
                required
                value={form.expense_date}
                onChange={e => setForm({ ...form, expense_date: e.target.value })}
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white dark:[color-scheme:dark] focus:outline-none focus:border-rose-500/50"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-400 mb-1">{t('expenses.detailedReason', 'Detailed Reason / Justification')}</label>
              <input
                value={form.reason}
                onChange={e => setForm({ ...form, reason: e.target.value })}
                placeholder={t('expenses.reasonPlaceholder', 'Operational purpose, requested by department, etc.')}
                className="w-full bg-slate-800/70 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white transition"
            >
              {t('common.cancel', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white keep-white px-5 py-2.5 rounded-xl text-sm font-semibold transition shadow-lg shadow-rose-500/20 min-h-[40px]"
            >
              {submitting ? t('common.saving', 'Saving...') : t('expenses.postExpense', 'Post Expense')}
            </button>
          </div>
        </form>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4 mb-6 backdrop-blur-sm shadow-xl shadow-black/20 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1 min-w-0">
            <input
              type="text"
              placeholder={t('expenses.searchPlaceholder', 'Search description, category, reason or reference...')}
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              className="w-full bg-slate-800/60 border border-white/10 rounded-xl px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={e => { setCategoryFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-500/50 max-w-[180px] truncate"
            >
              <option value="all">{t('products.allCategories', 'All Categories')}</option>
              {COMMON_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>

            <select
              value={methodFilter}
              onChange={e => { setMethodFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-500/50"
            >
              <option value="all">{t('expenses.allMethods', 'All Methods')}</option>
              <option value="cash">{t('pos.cash', 'Cash')}</option>
              <option value="bank">{t('pos.bank', 'Bank Transfer')}</option>
              <option value="mobile">{t('pos.mobile', 'Mobile Money')}</option>
              <option value="credit">{t('expenses.creditPayableOption', 'Credit (Payable)')}</option>
              <option value="other">{t('common.other', 'Other')}</option>
            </select>

            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
              className="bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-rose-500/50"
            >
              <option value="all">{t('expenses.allRecords', 'All Records')}</option>
              <option value="active">{t('retailers.activeOnly', 'Active Only')}</option>
              <option value="voided">{t('expenses.voidedReversals', 'Voided Reversals')}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{t('expenses.dateRangeColon', 'Date Range:')}</span>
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
                className="ml-2 text-rose-400 hover:text-rose-300 font-medium underline"
              >
                {t('common.resetFilters', 'Reset Filters')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-400">
            <div>
              {t('expenses.filteredActiveTotal', 'Filtered Active Total:')}{' '}
              <strong className="text-rose-400 tabular-nums text-sm font-bold">
                {formatETB(filteredActiveTotal)}
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <span>{t('common.perPageColon', 'Per page:')}</span>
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
      </div>

      {/* Expenses Table */}
      <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-900/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
            <tr>
              <th className="py-3.5 px-4 w-12">#</th>
              <th className="py-3.5 px-4">{t('common.description', 'Description')}</th>
              <th className="py-3.5 px-4">{t('common.category', 'Category')}</th>
              <th className="py-3.5 px-4 text-right">{t('common.amount', 'Amount')}</th>
              <th className="py-3.5 px-4">{t('expenses.methodRef', 'Method / Ref')}</th>
              <th className="py-3.5 px-4">{t('common.date', 'Date')}</th>
              <th className="py-3.5 px-4">{t('expenses.recordedBy', 'Recorded By')}</th>
              <th className="py-3.5 px-4 text-center">{t('common.status', 'Status')}</th>
              <th className="py-3.5 px-4 text-right">{t('common.actions', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400 text-sm">
                  {t('expenses.loadingExpenses', 'Loading expenses...')}
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-500 text-sm">
                  {t('expenses.noMatch', 'No expenses matching your criteria.')}
                </td>
              </tr>
            ) : (
              items.map((item, idx) => {
                const isVoided = item.status === 'voided';
                return (
                  <tr
                    key={item.expense_id}
                    className={`transition ${isVoided ? 'bg-rose-950/10 hover:bg-rose-950/20 opacity-75' : 'hover:bg-white/5'}`}
                  >
                    <td className="py-3 px-4 text-slate-500 font-mono text-xs">
                      {rowOffset + idx + 1}
                    </td>

                    <td className="py-3 px-4">
                      <p className={`font-semibold ${isVoided ? 'line-through text-slate-400' : 'text-white'}`}>
                        {item.description}
                      </p>
                      {item.reason && (
                        <p className="text-xs text-slate-400 mt-0.5">{item.reason}</p>
                      )}
                      {isVoided && item.void_reason && (
                        <p className="text-[11px] text-rose-400 mt-1">
                          {t('expenses.voidReasonBy', 'Void Reason: {{reason}} (by {{by}})', {
                            reason: item.void_reason,
                            by: item.voided_by_name || t('common.admin', 'Admin')
                          })}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-4 text-slate-300 text-xs">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-white/5 border border-white/5">
                        {item.category}
                      </span>
                    </td>

                    <td className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${isVoided ? 'line-through text-slate-500' : 'text-rose-400'}`}>
                      {formatETB(item.amount)}
                    </td>

                    <td className="py-3 px-4 text-slate-300 text-xs capitalize whitespace-nowrap">
                      <span>{t(`pos.${item.payment_method || 'cash'}`, item.payment_method || 'cash')}</span>
                      {item.payment_method === 'credit' && !isVoided && (
                        <span className={`block text-[11px] font-medium mt-0.5 ${
                          item.payment_status === 'paid'
                            ? 'text-emerald-400'
                            : item.payment_status === 'partial'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                        }`}>
                          {item.payment_status === 'paid'
                            ? t('expenses.settled', 'Settled')
                            : `${t('common.balance', 'Balance')}: ${formatETB(item.balance ?? item.amount)}`}
                        </span>
                      )}
                      {item.reference && (
                        <span className="block font-mono text-[11px] text-slate-400">
                          {item.reference}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-slate-400 text-xs whitespace-nowrap">
                      {formatDate(item.expense_date)}
                    </td>

                    <td className="py-3 px-4 text-slate-300 text-xs whitespace-nowrap">
                      {item.recorded_by_name || t('common.staff', 'Staff')}
                    </td>

                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                        isVoided
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      }`}>
                        {isVoided ? t('expenses.voided', 'Voided') : t('common.active', 'Active')}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {!isVoided ? (
                        <div className="inline-flex items-center gap-1.5">
                          {Number(item.balance || 0) > 0 && (
                            <button
                              onClick={() => {
                                setPayModalExpense(item);
                                setPayAmount(String(item.balance));
                                setPayMethod('cash');
                                setPayRef('');
                                setError('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-semibold border border-emerald-500/20 transition"
                            >
                              {t('common.pay', 'Pay')}
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              onClick={() => {
                                setVoidModalExpense(item);
                                setVoidReason('');
                                setError('');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold border border-rose-500/20 transition"
                            >
                              {t('expenses.voidReversal', 'Void Reversal')}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500 font-mono">
                          {t('expenses.reversed', 'Reversed')}
                        </span>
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
          {t('expenses.showingCount', 'Showing {{from}} to {{to}} of {{total}} expense records', {
            from: items.length > 0 ? rowOffset + 1 : 0,
            to: rowOffset + items.length,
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

      {/* Modal: Pay Credit Expense */}
      {payModalExpense && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">
              {t('expenses.payCreditTitle', 'Pay Credit Expense #{{id}}', { id: payModalExpense.expense_id })}
            </h3>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              {t('expenses.payCreditHint', 'Settling a credit expense reduces your available cash and outstanding expense payables without duplicating the operating expense in P&L.')}
            </p>

            <div className="p-3 rounded-xl bg-slate-800/60 border border-white/10 mb-4 text-xs space-y-1">
              <p><span className="text-slate-400">{t('common.description', 'Description')}:</span> <strong className="text-white">{payModalExpense.description}</strong></p>
              <p><span className="text-slate-400">{t('common.totalAmount', 'Total Amount')}:</span> <span className="text-slate-200">{formatETB(payModalExpense.amount)}</span></p>
              <p><span className="text-slate-400">{t('common.remainingBalance', 'Remaining Balance')}:</span> <strong className="text-amber-400 font-semibold">{formatETB(payModalExpense.balance)}</strong></p>
            </div>

            <form onSubmit={handlePayExpense} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">{t('expenses.paymentAmountEtb', 'Payment Amount (ETB)')} *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payModalExpense.balance}
                  required
                  value={payAmount}
                  onChange={e => setPayAmount(e.target.value)}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-xs tabular-nums focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">{t('pos.paymentMethod', 'Payment Method')} *</label>
                <select
                  value={payMethod}
                  onChange={e => setPayMethod(e.target.value)}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-emerald-500/50"
                >
                  <option value="cash">{t('expenses.cashPettyCash', 'Cash (Petty Cash)')}</option>
                  <option value="bank">{t('pos.bank', 'Bank Transfer')}</option>
                  <option value="mobile">{t('expenses.mobileMoneyDetail', 'Mobile Money (Telebirr/CBE Birr)')}</option>
                  <option value="other">{t('common.other', 'Other')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">{t('expenses.referenceReceipt', 'Reference / Receipt #')}</label>
                <input
                  value={payRef}
                  onChange={e => setPayRef(e.target.value)}
                  placeholder={t('expenses.optionalRefPlaceholder', 'Optional payment reference')}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setPayModalExpense(null); setPayAmount(''); setPayRef(''); }}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white keep-white transition shadow-lg shadow-emerald-600/20"
                >
                  {submitting ? t('expenses.paying', 'Paying...') : t('common.confirmPayment', 'Confirm Payment')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Void Expense */}
      {voidModalExpense && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/30 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">
              {t('expenses.voidModalTitle', 'Void Expense #{{id}}', { id: voidModalExpense.expense_id })}
            </h3>
            <p className="text-xs text-slate-400 mb-4 leading-relaxed">
              {t('expenses.voidComplianceHint', 'In accordance with financial compliance rules, expenses are never deleted. Voiding will reverse the expenditure, exclude it from cash flow and P&L reports, and record an immutable audit trail entry.')}
            </p>

            <div className="p-3 rounded-xl bg-slate-800/60 border border-white/10 mb-4 text-xs space-y-1">
              <p><span className="text-slate-400">{t('common.description', 'Description')}:</span> <strong className="text-white">{voidModalExpense.description}</strong></p>
              <p><span className="text-slate-400">{t('common.amount', 'Amount')}:</span> <strong className="text-rose-400 font-semibold">{formatETB(voidModalExpense.amount)}</strong></p>
              <p><span className="text-slate-400">{t('common.category', 'Category')}:</span> <span className="text-slate-200">{voidModalExpense.category}</span></p>
              <p><span className="text-slate-400">{t('common.date', 'Date')}:</span> <span className="text-slate-200">{formatDate(voidModalExpense.expense_date)}</span></p>
            </div>

            <form onSubmit={handleVoidExpense} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {t('expenses.voidReasonLabel', 'Reason for Void / Reversal')} *
                </label>
                <textarea
                  required
                  rows={3}
                  value={voidReason}
                  onChange={e => setVoidReason(e.target.value)}
                  placeholder={t('expenses.voidReasonPlaceholder', 'e.g. Duplicate entry, receipt cancelled, incorrect amount recorded...')}
                  className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-rose-500/50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setVoidModalExpense(null); setVoidReason(''); }}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white keep-white transition shadow-lg shadow-rose-600/20"
                >
                  {submitting ? t('expenses.voiding', 'Voiding...') : t('expenses.confirmVoidReversal', 'Confirm Void Reversal')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminPageShell>
  );
}
