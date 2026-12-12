import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getOverviewAnalytics,
  getSalesAnalytics,
  getFinancialStatement,
  getStockAnalytics,
  getSupplierReportAnalytics,
  getMonthlySnapshots,
  closeMonth,
  exportCsv
} from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend
} from 'recharts';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useChartTheme } from '../../utils/chartTheme';

const PERIOD_OPTIONS = [
  { key: 'today', labelKey: 'reports.today', fallback: 'Today' },
  { key: 'yesterday', labelKey: 'reports.yesterday', fallback: 'Yesterday' },
  { key: 'this_week', labelKey: 'reports.thisWeek', fallback: 'This Week' },
  { key: 'this_month', labelKey: 'reports.thisMonth', fallback: 'This Month' },
  { key: 'last_month', labelKey: 'reports.lastMonth', fallback: 'Last Month' },
  { key: 'this_year', labelKey: 'reports.thisYear', fallback: 'This Year' },
  { key: 'custom', labelKey: 'reports.customRange', fallback: 'Custom Range' },
];

const TABS = [
  { key: 'overview', labelKey: 'reports.tabOverview', fallback: '📊 Overview' },
  { key: 'sales', labelKey: 'reports.tabSales', fallback: '💰 Sales Analytics' },
  { key: 'financial', labelKey: 'reports.tabFinancial', fallback: '📈 P&L & Cash Flow' },
  { key: 'stock', labelKey: 'reports.tabStock', fallback: '🏭 Stock Performance' },
  { key: 'retailers', labelKey: 'reports.tabRetailers', fallback: '🏪 Customer Debt' },
  { key: 'suppliers', labelKey: 'reports.tabSuppliers', fallback: '🤝 Procurement' },
  { key: 'snapshots', labelKey: 'reports.tabSnapshots', fallback: '📑 Month Snapshots' },
];

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export default function ReportsPage() {
  const { t, i18n } = useTranslation();
  const chartTheme = useChartTheme();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [tab, setTab] = useState('overview');
  const [period, setPeriod] = useState('this_month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // Data states
  const [overview, setOverview] = useState(null);
  const [salesData, setSalesData] = useState(null);
  const [financialData, setFinancialData] = useState(null);
  const [stockData, setStockData] = useState(null);
  const [supplierData, setSupplierData] = useState(null);
  const [snapshots, setSnapshots] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  // Build query string params
  const getQueryParamString = useCallback(() => {
    const params = new URLSearchParams();
    params.set('period', period);
    if (period === 'custom' && customFrom && customTo) {
      params.set('from', customFrom);
      params.set('to', customTo);
    }
    return params.toString();
  }, [period, customFrom, customTo]);

  // Load data based on active tab & period
  const loadReports = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const q = getQueryParamString();

      const promises = [
        getOverviewAnalytics(q),
        getSalesAnalytics(q),
        getFinancialStatement(q),
        getStockAnalytics(),
        getSupplierReportAnalytics(q),
        getMonthlySnapshots(),
      ];

      const [oRes, sRes, fRes, stRes, spRes, snRes] = await Promise.all(promises);

      if (oRes.success) setOverview(oRes.data);
      if (sRes.success) setSalesData(sRes.data);
      if (fRes.success) setFinancialData(fRes.data);
      if (stRes.success) setStockData(stRes.data);
      if (spRes.success) setSupplierData(spRes.data);
      if (snRes.success) setSnapshots(snRes.data || []);
    } catch {
      setError(t('reports.networkError', 'Network error fetching business analytics reports'));
    } finally {
      setLoading(false);
    }
  }, [getQueryParamString, t]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleExport = async (reportName) => {
    try {
      setExporting(true);
      const q = getQueryParamString();
      const res = await exportCsv(reportName, q);
      const blob = new Blob([typeof res === 'string' ? res : JSON.stringify(res)], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wube-${reportName}-${period}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message || t('reports.exportFailed', 'Export failed'));
    } finally {
      setExporting(false);
    }
  };

  const handleCloseMonth = async () => {
    const month = prompt(t('reports.closeMonthPrompt', 'Close month (YYYY-MM-01):'), new Date().toISOString().slice(0, 8) + '01');
    if (!month) return;
    try {
      const res = await closeMonth({ month });
      if (res.success) {
        alert(t('reports.closeMonthSuccess', 'Month {{month}} closed successfully!', { month }));
        const sRes = await getMonthlySnapshots();
        if (sRes.success) setSnapshots(sRes.data);
      } else {
        alert(res.message);
      }
    } catch (e) {
      alert(e.message || t('reports.closeMonthFailed', 'Close month failed'));
    }
  };

  const periodOption = PERIOD_OPTIONS.find((opt) => opt.key === period);
  const localizedPeriodLabel = i18n.language === 'am' && periodOption
    ? t(periodOption.labelKey, periodOption.fallback)
    : (overview?.period?.label || (periodOption ? t(periodOption.labelKey, periodOption.fallback) : ''));

  return (
    <AdminPageShell accent="#6366f1">
      {/* Page Header */}
      <PageHeader
        title={t('reports.title', 'Business Reports & Analytics')}
        subtitle={t('reports.subtitle', 'Monitor sales, profitability, inventory, customers, and overall business performance')}
        fallbackTo="/admin"
        action={
          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && (
              <button
                onClick={handleCloseMonth}
                className="bg-emerald-500 hover:bg-emerald-600 text-white keep-white px-3.5 py-2 rounded-xl text-xs font-semibold transition shadow-lg shadow-emerald-500/20 min-h-[38px]"
              >
                {t('reports.closeMonth', 'Close Month')}
              </button>
            )}
            <button
              disabled={exporting}
              onClick={() => handleExport(tab === 'financial' ? 'monthly-pnl' : tab === 'sales' ? 'daily-sales' : 'monthly-pnl')}
              className="bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 px-3.5 py-2 rounded-xl text-xs font-semibold transition min-h-[38px]"
            >
              {exporting ? t('reports.exporting', 'Exporting...') : t('reports.exportCsv', 'Export CSV')}
            </button>
            <button
              onClick={loadReports}
              className="bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 px-3.5 py-2 rounded-xl text-xs font-semibold transition min-h-[38px]"
            >
              ↻ {t('common.refresh', 'Refresh')}
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}

      {/* Reporting Period Selector Bar */}
      <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 mb-6 backdrop-blur-sm shadow-xl shadow-black/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">{t('reports.periodLabel', 'Period:')}</span>
          {PERIOD_OPTIONS.map(opt => (
            <button
              key={opt.key}
              onClick={() => setPeriod(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                period === opt.key
                  ? 'bg-indigo-500 text-white keep-white shadow-md shadow-indigo-500/25 font-semibold'
                  : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300 border border-white/5'
              }`}
            >
              {t(opt.labelKey, opt.fallback)}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>{t('reports.fromLabel', 'From:')}</span>
            <input
              type="date"
              value={customFrom}
              onChange={e => setCustomFrom(e.target.value)}
              className="bg-slate-800 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white dark:[color-scheme:dark]"
            />
            <span>{t('reports.toLabel', 'To:')}</span>
            <input
              type="date"
              value={customTo}
              onChange={e => setCustomTo(e.target.value)}
              className="bg-slate-800 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white dark:[color-scheme:dark]"
            />
            <button
              onClick={loadReports}
              className="px-3 py-1 bg-indigo-500 text-white keep-white rounded-lg font-medium"
            >
              {t('common.apply', 'Apply')}
            </button>
          </div>
        )}

        {overview?.period?.label && (
          <div className="text-xs text-slate-400">
            {t('reports.activeRangeLabel', 'Active Range:')} <strong className="text-slate-200">{localizedPeriodLabel}</strong> ({t('reports.timezoneLabel', 'EAT Africa/Addis_Ababa')})
          </div>
        )}
      </div>

      {/* BI Module Navigation Tabs */}
      <div className="flex overflow-x-auto gap-2 mb-6 pb-1 border-b border-white/10 scrollbar-none">
        {TABS.map(tabItem => {
          const label = tabItem.key === 'financial' && !isAdmin
            ? t('reports.tabFinancialSummary', '📈 P&L Summary')
            : t(tabItem.labelKey, tabItem.fallback);
          return (
            <button
              key={tabItem.key}
              onClick={() => setTab(tabItem.key)}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition flex-shrink-0 ${
                tab === tabItem.key
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shadow-md'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-24 text-center text-slate-400 text-sm">
          {t('reports.loadingMetrics', 'Loading business reports and calculating financial metrics...')}
        </div>
      ) : (
        <>
          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 1: OVERVIEW DASHBOARD */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              {/* 9 Executive KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3.5">
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.grossSales', 'Gross Sales')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(overview.kpis.gross_sales)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.includesDeliveryFees', 'Includes delivery fees')}</p>
                  {overview.kpis.prev_sales_diff !== null && (
                    <span className={`inline-block mt-2 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      overview.kpis.prev_sales_diff >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                    }`}>
                      {overview.kpis.prev_sales_diff >= 0 ? '↑ +' : '↓ '}{overview.kpis.prev_sales_diff.toFixed(1)}% {t('dashboard.vsPrev', 'vs prev')}
                    </span>
                  )}
                </div>

                <div className="bg-slate-900/70 border border-emerald-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-emerald-400/90 uppercase tracking-wider">{t('dashboard.cashCollected', 'Cash Collected')}</p>
                  <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{formatETB(overview.kpis.cash_collected)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.actualReceiptsPeriod', 'Actual receipts in period')}</p>
                </div>

                <div className="bg-slate-900/70 border border-rose-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-rose-400/90 uppercase tracking-wider">{t('reports.outstandingCredit', 'Outstanding Credit')}</p>
                  <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{formatETB(overview.kpis.outstanding_credit)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.customersOwing', '{{count}} customers owing', { count: overview.kpis.debtors_count })}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.cogsInventory', 'COGS (Inventory)')}</p>
                  <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{formatETB(overview.kpis.cost_of_goods_sold)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.fefoPurchaseCost', 'FEFO purchase cost')}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('dashboard.operatingExpenses', 'Operating Expenses')}</p>
                  <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{formatETB(overview.kpis.operating_expenses)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.activePeriodExpenses', 'Active period expenses')}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('dashboard.grossProfit', 'Gross Profit')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(overview.kpis.gross_profit)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.salesMinusCogs', 'Sales − COGS')}</p>
                </div>

                <div className="bg-slate-900/70 border border-indigo-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-indigo-400/90 uppercase tracking-wider">{t('dashboard.netProfit', 'Net Profit')}</p>
                  <p className={`text-2xl font-bold mt-1 tabular-nums ${overview.kpis.net_profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatETB(overview.kpis.net_profit)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.grossMinusExpDamage', 'Gross − Expenses − Damage')}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.profitMargin', 'Profit Margin')}</p>
                  <p className={`text-2xl font-bold mt-1 tabular-nums ${overview.kpis.profit_margin >= 0 ? 'text-indigo-300' : 'text-rose-400'}`}>
                    {overview.kpis.profit_margin.toFixed(1)}%
                  </p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.netProfitMargin', 'Net profit margin')}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.salesCompleted', 'Sales Completed')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{overview.kpis.sales_count}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.totalTransactions', 'Total transactions')}</p>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.deliveryRevenue', 'Delivery Revenue')}</p>
                  <p className="text-2xl font-bold text-teal-400 mt-1 tabular-nums">{formatETB(overview.kpis.delivery_revenue)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.deliveryFeeEarnings', 'Delivery fee earnings')}</p>
                </div>

                {isAdmin && (
                  <>
                    <div className="bg-slate-900/70 border border-teal-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                      <p className="text-[11px] font-semibold text-teal-400/90 uppercase tracking-wider">{t('reports.ownerAvailableCash', "Owner's Available Cash")}</p>
                      <p className={`text-2xl font-bold mt-1 tabular-nums ${(overview.kpis.available_cash ?? 0) >= 0 ? 'text-teal-400' : 'text-rose-400'}`}>
                        {formatETB(overview.kpis.available_cash ?? 0)}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">{t('reports.cumulativeCashInOut', 'Cumulative cash inflows − outflows')}</p>
                    </div>

                    <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('dashboard.ownerWithdrawals', 'Owner Withdrawals')}</p>
                      <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{formatETB(overview.kpis.owner_withdrawals ?? 0)}</p>
                      <p className="text-xs text-slate-500 mt-1">{t('reports.reducesCashNotProfit', 'Reduces cash, not profit')}</p>
                    </div>
                  </>
                )}

                <div className="bg-slate-900/70 border border-amber-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-amber-400/90 uppercase tracking-wider">{t('reports.totalPayables', 'Total Payables')}</p>
                  <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{formatETB(overview.kpis.total_payable ?? 0)}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {t('reports.supplierAndExpensePayable', 'Supplier {{supplier}} + Expense {{expense}}', {
                      supplier: formatETB(overview.kpis.supplier_payable ?? 0),
                      expense: formatETB(overview.kpis.expense_payable ?? 0),
                    })}
                  </p>
                </div>
              </div>

              {/* 2 Visual Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Sales & Profit Overview Chart */}
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-1">{t('reports.financialSummaryTitle', 'Financial Summary')}</h3>
                  <p className="text-xs text-slate-400 mb-4">{t('reports.financialSummarySub', 'Revenue, Inventory Cost, Operating Expenses and Net Profit')}</p>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={[
                      { name: t('reports.grossSales', 'Gross Sales'), amount: overview.kpis.gross_sales, fill: '#3b82f6' },
                      { name: t('reports.cogsShort', 'COGS'), amount: overview.kpis.cost_of_goods_sold, fill: '#f59e0b' },
                      { name: t('navigation.expenses', 'Expenses'), amount: overview.kpis.operating_expenses, fill: '#ec4899' },
                      { name: t('dashboard.netProfit', 'Net Profit'), amount: Math.max(0, overview.kpis.net_profit), fill: '#10b981' },
                    ]}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: chartTheme.axisFill }} />
                      <YAxis tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
                      <Tooltip
                        formatter={v => formatETB(v)}
                        contentStyle={chartTheme.tooltipStyle}
                        itemStyle={chartTheme.tooltipItemStyle}
                        labelStyle={chartTheme.tooltipLabelStyle}
                      />
                      <Bar dataKey="amount" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Collection Method Breakdown */}
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-1">{t('reports.collectionsByMethod', 'Collections by Payment Method')}</h3>
                  <p className="text-xs text-slate-400 mb-4">{t('reports.actualPaymentsReceived', 'Actual payments received in period ({{amount}})', { amount: formatETB(overview.kpis.cash_collected) })}</p>
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={[
                          { name: t('reports.methodPhysicalCash', 'Physical Cash'), value: overview.collection_split.cash },
                          { name: t('reports.methodBankTransfer', 'Bank Transfer'), value: overview.collection_split.bank },
                          { name: t('reports.methodMobileMoney', 'Mobile Money'), value: overview.collection_split.mobile },
                          { name: t('reports.methodChapaOnline', 'Chapa Online'), value: overview.collection_split.chapa || 0 },
                        ].filter(d => d.value > 0)}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        innerRadius={45}
                        dataKey="value"
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                      >
                        <Cell fill="#10b981" />
                        <Cell fill="#8b5cf6" />
                        <Cell fill="#3b82f6" />
                        <Cell fill="#f59e0b" />
                      </Pie>
                      <Tooltip
                        formatter={v => formatETB(v)}
                        contentStyle={chartTheme.tooltipStyle}
                        itemStyle={chartTheme.tooltipItemStyle}
                        labelStyle={chartTheme.tooltipLabelStyle}
                      />
                      <Legend verticalAlign="bottom" height={36} wrapperStyle={{ color: chartTheme.axisFill, fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 2: SALES ANALYTICS */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'sales' && salesData && (
            <div className="space-y-6">
              {/* Daily Sales Trend Chart */}
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-white">{t('reports.salesRevenueDeliveryTrend', 'Sales Revenue & Delivery Trend')}</h3>
                    <p className="text-xs text-slate-400">{t('reports.dailyRevenueSelectedPeriod', 'Daily revenue across selected period')}</p>
                  </div>
                  <button
                    onClick={() => handleExport('daily-sales')}
                    className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                  >
                    {t('reports.exportTrendCsv', 'Export Trend CSV →')}
                  </button>
                </div>
                {salesData.daily_trend.length === 0 ? (
                  <p className="text-center py-12 text-slate-500 text-xs">{t('reports.noSalesPeriod', 'No sales recorded for this period.')}</p>
                ) : (
                  <ResponsiveContainer width="100%" height={280}>
                    <LineChart data={salesData.daily_trend}>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                      <XAxis dataKey="sale_date" tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
                      <YAxis tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
                      <Tooltip
                        formatter={v => formatETB(v)}
                        contentStyle={chartTheme.tooltipStyle}
                        itemStyle={chartTheme.tooltipItemStyle}
                        labelStyle={chartTheme.tooltipLabelStyle}
                      />
                      <Line type="monotone" dataKey="total_revenue" name={t('reports.totalRevenue', 'Total Revenue')} stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="delivery_revenue" name={t('reports.deliveryFee', 'Delivery Fee')} stroke="#10b981" strokeWidth={1.5} strokeDasharray="4 4" />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Category Breakdown & Top Products Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Sales by Category Table */}
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-3">{t('dashboard.salesByCategory', 'Sales by Category')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2.5 px-3">{t('products.category', 'Category')}</th>
                          <th className="py-2.5 px-3 text-right">{t('reports.volume', 'Volume')}</th>
                          <th className="py-2.5 px-3 text-right">{t('dashboard.revenueLabel', 'Revenue')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {salesData.by_category.map(c => (
                          <tr key={c.category_name} className="hover:bg-white/5">
                            <td className="py-2.5 px-3 font-semibold text-white">{c.category_name}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-slate-300">
                              {c.total_quantity} {c.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-emerald-400">
                              {formatETB(c.total_revenue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Selling Products */}
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-3">{t('reports.top10SellingProducts', 'Top 10 Selling Products')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2.5 px-3">{t('products.productName', 'Product')}</th>
                          <th className="py-2.5 px-3 text-right">{t('reports.qtySold', 'Qty Sold')}</th>
                          <th className="py-2.5 px-3 text-right">{t('dashboard.revenueLabel', 'Revenue')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {salesData.top_products.map(p => (
                          <tr key={p.product_id} className="hover:bg-white/5">
                            <td className="py-2 px-3">
                              <p className="font-semibold text-white">{p.product_name}</p>
                              <span className="text-[10px] text-slate-500">{p.brand_name} · {p.size || t('reports.standardSize', 'Standard')}</span>
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-300">
                              {p.units_sold} {p.unit}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums font-bold text-indigo-300">
                              {formatETB(p.revenue)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Slow Moving Products & Top Retailers */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-3">{t('reports.slowMovingProducts', 'Slow-Moving Products in Stock')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2 px-3">{t('products.productName', 'Product')}</th>
                          <th className="py-2 px-3 text-center">{t('reports.inStock', 'In Stock')}</th>
                          <th className="py-2 px-3 text-center">{t('reports.soldPeriod', 'Sold (Period)')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {salesData.slow_products.map(p => (
                          <tr key={p.product_id} className="hover:bg-white/5">
                            <td className="py-2 px-3 font-medium text-slate-200">{p.product_name} ({p.brand_name})</td>
                            <td className="py-2 px-3 text-center font-bold text-amber-400">{p.current_stock}</td>
                            <td className="py-2 px-3 text-center text-slate-400">{p.period_sold}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-3">{t('reports.topCustomersPeriod', 'Top Customers by Period Purchases')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2 px-3">{t('roles.retailer', 'Retailer')}</th>
                          <th className="py-2 px-3 text-center">{t('reports.ordersCol', 'Orders')}</th>
                          <th className="py-2 px-3 text-right">{t('reports.totalPurchasesCol', 'Total Purchases')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {salesData.top_retailers.map(r => (
                          <tr key={r.retailer_id} className="hover:bg-white/5">
                            <td className="py-2 px-3">
                              <p className="font-semibold text-white">{r.business_name}</p>
                              <span className="text-[10px] text-slate-500 font-mono">{r.phone}</span>
                            </td>
                            <td className="py-2 px-3 text-center text-slate-300">{r.sales_count}</td>
                            <td className="py-2 px-3 text-right font-bold text-emerald-400 tabular-nums">
                              {formatETB(r.period_spend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 3: FINANCIAL STATEMENT (P&L AND CASH FLOW) */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'financial' && financialData && (
            <div className="space-y-6">
              {/* Formal Income Statement Table */}
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-6 shadow-xl shadow-black/20 max-w-4xl mx-auto">
                <div className="border-b border-white/10 pb-3 mb-4">
                  <h3 className="text-base font-bold text-white">{t('reports.pnlStatementTitle', 'Profit & Loss Statement (Income Statement)')}</h3>
                  <p className="text-xs text-slate-400">
                    {t('reports.periodLabel', 'Period:')} <span className="text-slate-200 font-medium">{financialData.period.label}</span> · {t('reports.accountingAccrualFefo', 'Accounting: Accrual Basis with Inventory FEFO Allocations')}
                  </p>
                </div>

                <div className="space-y-2 text-sm">
                  {/* Revenue */}
                  <div className="flex justify-between py-1 text-slate-300">
                    <span>{t('reports.grossProductSales', 'Gross Product Sales')}</span>
                    <span className="tabular-nums font-mono">{formatETB(financialData.income_statement.net_product_sales)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-slate-300">
                    <span>{t('reports.deliveryRevenue', 'Delivery Revenue')}</span>
                    <span className="tabular-nums font-mono">{formatETB(financialData.income_statement.delivery_revenue)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-t border-b border-white/10 font-bold text-white">
                    <span>{t('reports.totalNetRevenue', 'Total Net Revenue')}</span>
                    <span className="tabular-nums font-mono text-indigo-400">{formatETB(financialData.income_statement.gross_sales_revenue)}</span>
                  </div>

                  {/* COGS */}
                  <div className="flex justify-between py-1 text-slate-300">
                    <span>{t('reports.cogsBatchFefo', 'Cost of Goods Sold (Actual Batch Purchases FEFO)')}</span>
                    <span className="tabular-nums font-mono text-amber-400">− {formatETB(financialData.income_statement.cost_of_goods_sold)}</span>
                  </div>
                  <div className="flex justify-between py-2 border-t border-b border-white/10 font-bold text-white">
                    <span>{t('dashboard.grossProfit', 'Gross Profit')}</span>
                    <span className="tabular-nums font-mono text-emerald-400">{formatETB(financialData.income_statement.gross_profit)}</span>
                  </div>

                  {/* Expenses */}
                  <div className="flex justify-between py-1 text-slate-300">
                    <span>{t('reports.operatingExpensesDesc', 'Operating Expenses (Fuel, Utilities, Rent, etc.)')}</span>
                    <span className="tabular-nums font-mono text-rose-400">− {formatETB(financialData.income_statement.operating_expenses)}</span>
                  </div>
                  <div className="flex justify-between py-1 text-slate-300">
                    <span>{t('reports.approvedDamageExpiryLoss', 'Approved Stock Damage & Expiry Loss')}</span>
                    <span className="tabular-nums font-mono text-rose-400">− {formatETB(financialData.income_statement.damage_loss)}</span>
                  </div>

                  {/* Net Profit */}
                  <div className="flex justify-between py-3 border-t-2 border-white/20 text-base font-bold text-white">
                    <span>{t('reports.netProfitOrLoss', 'Net Profit / (Loss)')}</span>
                    <span className={`tabular-nums font-mono ${financialData.income_statement.net_profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatETB(financialData.income_statement.net_profit)}
                    </span>
                  </div>

                  <div className="flex justify-between py-1 text-xs text-slate-400">
                    <span>{t('reports.netProfitMargin', 'Net Profit Margin')}</span>
                    <span className="tabular-nums font-semibold text-slate-200">
                      {financialData.income_statement.profit_margin.toFixed(2)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Cash Flow Statement (Admin / Owner only) */}
              {isAdmin && financialData.cash_flow_statement && (
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-6 shadow-xl shadow-black/20 max-w-4xl mx-auto">
                <div className="border-b border-white/10 pb-3 mb-4">
                  <h3 className="text-base font-bold text-white">{t('reports.cashFlowStatementTitle', 'Cash Flow Statement (Cash Basis)')}</h3>
                  <p className="text-xs text-slate-400">
                    {t('reports.cashFlowSubtitle', 'Distinguishes physical cash, bank transfers, mobile money, and owner capital withdrawals.')}
                  </p>
                </div>

                <div className="space-y-4 text-sm">
                  <div>
                    <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-2">{t('reports.operatingCashInflows', '1. Operating Cash Inflows')}</h4>
                    <div className="space-y-1.5 pl-3 border-l-2 border-emerald-500/30 text-xs">
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.physicalCashCollected', 'Physical Cash Collected:')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_inflows.cash_received)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.bankDeposits', 'Bank Deposits:')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_inflows.bank_transfers)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.mobileMoneyReceipts', 'Mobile Money Receipts (Telebirr / CBE Birr):')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_inflows.mobile_money)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.chapaOnlineReceipts', 'Chapa Online Receipts:')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_inflows.chapa_online || 0)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-white pt-1">
                        <span>{t('reports.totalCashInflow', 'Total Cash Inflow:')}</span>
                        <span className="tabular-nums font-mono text-emerald-400">{formatETB(financialData.cash_flow_statement.cash_inflows.total)}</span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-bold text-rose-400 uppercase tracking-wider mb-2">{t('reports.cashOutflows', '2. Cash Outflows')}</h4>
                    <div className="space-y-1.5 pl-3 border-l-2 border-rose-500/30 text-xs">
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.supplierPaymentsVendor', 'Supplier Payments (Vendor Inventory):')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_outflows.supplier_payments)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.operatingExpensesPaid', 'Operating Expenses (Cash Paid):')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_outflows.operating_expenses)}</span>
                      </div>
                      <div className="flex justify-between text-slate-300">
                        <span>{t('reports.ownerCapitalWithdrawals', 'Owner Capital Withdrawals:')}</span>
                        <span className="tabular-nums font-mono">{formatETB(financialData.cash_flow_statement.cash_outflows.owner_withdrawals)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-white pt-1">
                        <span>{t('reports.totalCashOutflow', 'Total Cash Outflow:')}</span>
                        <span className="tabular-nums font-mono text-rose-400">{formatETB(financialData.cash_flow_statement.cash_outflows.total)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between py-3 border-t-2 border-white/10 text-base font-bold text-white">
                    <span>{t('reports.netPeriodCashFlow', 'Net Period Cash Flow:')}</span>
                    <span className={`tabular-nums font-mono ${financialData.cash_flow_statement.net_cash_flow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatETB(financialData.cash_flow_statement.net_cash_flow)}
                    </span>
                  </div>

                  <div className="rounded-xl bg-teal-500/10 border border-teal-500/25 p-3.5 space-y-2">
                    <div className="flex justify-between items-center text-sm font-bold">
                      <span className="text-teal-300">{t('reports.ownerAvailableCashBalanceCumulative', "Owner's Available Cash Balance (Cumulative):")}</span>
                      <span className={`tabular-nums font-mono ${(financialData.cash_flow_statement.available_cash ?? 0) >= 0 ? 'text-teal-300' : 'text-rose-400'}`}>
                        {formatETB(financialData.cash_flow_statement.available_cash ?? 0)}
                      </span>
                    </div>
                    {financialData.balance_sheet && (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-300 pt-1 border-t border-teal-500/20">
                        <div className="flex justify-between">
                          <span className="text-slate-400">{t('reports.customerReceivables', 'Customer Receivables:')}</span>
                          <span className="font-mono">{formatETB(financialData.balance_sheet.total_receivable)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{t('reports.totalInventoryInclInactive', 'Total Inventory (incl. inactive):')}</span>
                          <span className="font-mono">{formatETB(financialData.balance_sheet.inventory_value)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{t('reports.supplierPayablesLabel', 'Supplier Payables:')}</span>
                          <span className="font-mono">{formatETB(financialData.balance_sheet.supplier_payable)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">{t('reports.expensePayablesLabel', 'Expense Payables:')}</span>
                          <span className="font-mono">{formatETB(financialData.balance_sheet.expense_payable)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              )}
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 4: STOCK & INVENTORY PERFORMANCE */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'stock' && stockData && (
            <div className="space-y-6">
              {/* Stock KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.activeInventoryValue', 'Active Inventory')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(stockData.summary.inventory_value)}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.batchLevelPurchaseCost', 'Batch-level purchase cost')}</p>
                  {Number(stockData.summary.inactive_inventory_value || 0) > 0 && (
                    <p className="text-[11px] text-amber-300/90 mt-1 tabular-nums">
                      {t('reports.totalInclInactiveCaption', 'Total incl. inactive: {{amount}}', {
                        amount: formatETB(stockData.summary.total_inventory_value_including_inactive),
                      })}
                    </p>
                  )}
                </div>
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.totalUnitsOnHand', 'Total Units on Hand')}</p>
                  <p className="text-2xl font-bold text-indigo-400 mt-1 tabular-nums">{stockData.summary.total_units}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.activeWarehouseInventory', 'Active warehouse inventory')}</p>
                </div>
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{t('reports.activeProducts', 'Active Products')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{stockData.summary.active_products}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.activeSkus', 'Active SKUs')}</p>
                </div>
                <div className="bg-slate-900/70 border border-amber-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">{t('reports.nearExpiry30', 'Near Expiry (≤30d)')}</p>
                  <p className="text-2xl font-bold text-amber-400 mt-1 tabular-nums">{stockData.summary.near_expiry_batches}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.batchesNeedingDispatch', 'Batches needing dispatch')}</p>
                </div>
                <div className="bg-slate-900/70 border border-rose-500/20 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-[11px] font-semibold text-rose-400 uppercase tracking-wider">{t('reports.expiredBatches', 'Expired Batches')}</p>
                  <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{stockData.summary.expired_batches}</p>
                  <p className="text-xs text-slate-500 mt-1">{t('reports.blockedFromSales', 'Blocked from sales')}</p>
                </div>
              </div>

              {/* Category Inventory Table */}
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                <h3 className="text-sm font-bold text-white mb-3">{t('reports.warehouseStockByCategory', 'Warehouse Stock by Category')}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-800/50 text-slate-400 uppercase">
                      <tr>
                        <th className="py-2.5 px-3">{t('products.category', 'Category')}</th>
                        <th className="py-2.5 px-3 text-right">{t('reports.physicalQuantity', 'Physical Quantity')}</th>
                        <th className="py-2.5 px-3 text-right">{t('reports.inventoryValueEtb', 'Inventory Value (ETB)')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {stockData.by_category.map(c => (
                        <tr key={c.category_name} className="hover:bg-white/5">
                          <td className="py-2.5 px-3 font-semibold text-white">{c.category_name}</td>
                          <td className="py-2.5 px-3 text-right font-medium text-slate-200">
                            {c.quantity_on_hand} {c.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-400 tabular-nums">
                            {formatETB(c.valuation)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Expiring Batches Table */}
              {stockData.expiring_batches.length > 0 && (
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                  <h3 className="text-sm font-bold text-white mb-3">{t('reports.batchesNearingExpiryExpired', 'Batches Nearing Expiry / Expired')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2 px-3">{t('reports.batchId', 'Batch ID')}</th>
                          <th className="py-2 px-3">{t('products.productName', 'Product')}</th>
                          <th className="py-2 px-3 text-right">{t('reports.qtyCol', 'Qty')}</th>
                          <th className="py-2 px-3 text-right">{t('reports.valuationCol', 'Valuation')}</th>
                          <th className="py-2 px-3">{t('reports.expiryDateCol', 'Expiry Date')}</th>
                          <th className="py-2 px-3 text-center">{t('common.status', 'Status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {stockData.expiring_batches.map(b => (
                          <tr key={b.batch_id} className="hover:bg-white/5">
                            <td className="py-2 px-3 font-mono text-slate-400">#{b.batch_id}</td>
                            <td className="py-2 px-3 font-semibold text-white">{b.product_name} ({b.brand_name})</td>
                            <td className="py-2 px-3 text-right font-medium text-slate-200">{b.quantity_on_hand}</td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-300">{formatETB(b.batch_value)}</td>
                            <td className="py-2 px-3 text-slate-400">{formatDate(b.expiry_date)}</td>
                            <td className="py-2 px-3 text-center">
                              <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                b.risk_tier === 'Expired'
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                  : b.risk_tier === 'Critical'
                                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                  : 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                              }`}>
                                {t(`stock.riskTier.${String(b.risk_tier || '').toLowerCase()}`, b.risk_tier)} ({b.days_until_expiry}d)
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 5: CUSTOMER CREDIT & DEBT ANALYSIS */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'retailers' && (
            <div className="space-y-6">
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-white">{t('reports.customerReceivablesTitle', 'Customer Receivables & Outstanding Balances')}</h3>
                    <p className="text-xs text-slate-400">{t('reports.customerReceivablesSub', 'Canonical credit balances attached to registered customer records')}</p>
                  </div>
                  <button
                    onClick={() => handleExport('debtors')}
                    className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                  >
                    {t('reports.exportDebtorsCsv', 'Export Debtors CSV →')}
                  </button>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-5">
                  <div className="p-3.5 bg-slate-800/50 rounded-xl border border-white/5">
                    <span className="text-xs text-slate-400">{t('reports.totalOutstandingDebt', 'Total Outstanding Debt')}</span>
                    <p className="text-xl font-bold text-rose-400 mt-1 tabular-nums">
                      {formatETB(overview?.kpis?.outstanding_credit || 0)}
                    </p>
                  </div>
                  <div className="p-3.5 bg-slate-800/50 rounded-xl border border-white/5">
                    <span className="text-xs text-slate-400">{t('reports.customersWithDebt', 'Customers with Debt')}</span>
                    <p className="text-xl font-bold text-white mt-1 tabular-nums">
                      {overview?.kpis?.debtors_count || 0}
                    </p>
                  </div>
                  <div className="p-3.5 bg-slate-800/50 rounded-xl border border-white/5 col-span-2 md:col-span-1">
                    <span className="text-xs text-slate-400">{t('reports.creditCollectionsPeriod', 'Credit Collections in Period')}</span>
                    <p className="text-xl font-bold text-emerald-400 mt-1 tabular-nums">
                      {formatETB(overview?.kpis?.cash_collected || 0)}
                    </p>
                  </div>
                </div>

                {salesData?.top_retailers?.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2.5 px-3">{t('reports.customerRetailerCol', 'Customer / Retailer')}</th>
                          <th className="py-2.5 px-3">{t('common.phone', 'Phone')}</th>
                          <th className="py-2.5 px-3 text-center">{t('reports.ordersCol', 'Orders')}</th>
                          <th className="py-2.5 px-3 text-right">{t('reports.periodPurchasedCol', 'Period Purchased')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {salesData.top_retailers.map(r => (
                          <tr key={r.retailer_id} className="hover:bg-white/5">
                            <td className="py-2.5 px-3 font-semibold text-white">{r.business_name}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-400">{r.phone}</td>
                            <td className="py-2.5 px-3 text-center text-slate-300">{r.sales_count}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-400 tabular-nums">
                              {formatETB(r.period_spend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 6: PROCUREMENT & SUPPLIER ANALYSIS */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'suppliers' && supplierData && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-xs text-slate-400">{t('reports.periodPurchasesFromSuppliers', 'Period Purchases from Suppliers')}</p>
                  <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(supplierData.total_period_purchases)}</p>
                </div>
                <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
                  <p className="text-xs text-slate-400">{t('reports.totalOutstandingPayablesSupplierDebt', 'Total Outstanding Payables (Supplier Debt)')}</p>
                  <p className="text-2xl font-bold text-rose-400 mt-1 tabular-nums">{formatETB(supplierData.total_outstanding_supplier_debt)}</p>
                </div>
              </div>

              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                <h3 className="text-sm font-bold text-white mb-3">{t('reports.supplierPurchaseBreakdown', 'Supplier Purchase Breakdown')}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-800/50 text-slate-400 uppercase">
                      <tr>
                        <th className="py-2.5 px-3">{t('suppliers.supplierCol', 'Supplier')}</th>
                        <th className="py-2.5 px-3">{t('common.phone', 'Phone')}</th>
                        <th className="py-2.5 px-3 text-center">{t('reports.periodOrdersCol', 'Period Orders')}</th>
                        <th className="py-2.5 px-3 text-right">{t('reports.periodPurchasesCol', 'Period Purchases')}</th>
                        <th className="py-2.5 px-3 text-right">{t('reports.lifetimeTotalCol', 'Lifetime Total')}</th>
                        <th className="py-2.5 px-3 text-right">{t('reports.outstandingDebtCol', 'Outstanding Debt')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {supplierData.suppliers.map(s => (
                        <tr key={s.supplier_id} className="hover:bg-white/5">
                          <td className="py-2.5 px-3 font-semibold text-white">{s.supplier_name}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-400">{s.phone || '—'}</td>
                          <td className="py-2.5 px-3 text-center text-slate-300">{s.period_purchase_count}</td>
                          <td className="py-2.5 px-3 text-right font-bold text-white tabular-nums">
                            {formatETB(s.period_purchase_amount)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                            {formatETB(s.lifetime_purchase_amount)}
                          </td>
                          <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${s.outstanding_balance > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                            {formatETB(s.outstanding_balance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────────── */}
          {/* TAB 7: HISTORICAL MONTHLY SNAPSHOTS */}
          {/* ───────────────────────────────────────────────────────────────── */}
          {tab === 'snapshots' && (
            <div className="space-y-6">
              <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-5 shadow-xl shadow-black/20">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-white">{t('reports.closedMonthArchiveRecords', 'Closed Month Archive Records')}</h3>
                    <p className="text-xs text-slate-400">{t('reports.formalImmutableAccounting', 'Formal immutable accounting close records')}</p>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={handleCloseMonth}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white keep-white text-xs font-semibold"
                    >
                      {t('reports.closeAnotherMonth', '+ Close Another Month')}
                    </button>
                  )}
                </div>

                {snapshots.length === 0 ? (
                  <p className="py-12 text-center text-slate-500 text-xs">{t('reports.noMonthlyClosures', 'No monthly accounting closures recorded yet.')}</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-800/50 text-slate-400 uppercase">
                        <tr>
                          <th className="py-2.5 px-3">{t('reports.monthCol', 'Month')}</th>
                          <th className="py-2.5 px-3 text-right">{t('dashboard.revenueLabel', 'Revenue')}</th>
                          <th className="py-2.5 px-3 text-right">{t('reports.cogsShort', 'COGS')}</th>
                          <th className="py-2.5 px-3 text-right">{t('dashboard.grossProfit', 'Gross Profit')}</th>
                          <th className="py-2.5 px-3 text-right">{t('navigation.expenses', 'Expenses')}</th>
                          <th className="py-2.5 px-3 text-right">{t('dashboard.netProfit', 'Net Profit')}</th>
                          {isAdmin && <th className="py-2.5 px-3 text-right">{t('dashboard.netCashFlow', 'Net Cash Flow')}</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {snapshots.map(s => (
                          <tr key={s.snapshot_id || s.month} className="hover:bg-white/5">
                            <td className="py-2.5 px-3 font-semibold text-white">{s.month}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-white">{formatETB(s.revenue)}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-amber-400">{formatETB(s.cost_of_goods)}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-emerald-400">{formatETB(s.gross_profit)}</td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-rose-400">{formatETB(s.expenses)}</td>
                            <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${Number(s.net_profit) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {formatETB(s.net_profit)}
                            </td>
                            {isAdmin && (
                              <td className={`py-2.5 px-3 text-right font-bold tabular-nums ${Number(s.cash_flow) >= 0 ? 'text-indigo-400' : 'text-rose-400'}`}>
                                {formatETB(s.cash_flow)}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </AdminPageShell>
  );
}
