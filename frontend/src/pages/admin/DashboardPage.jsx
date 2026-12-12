import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { getDashboardSummary } from '../../services/api.service';
import { formatETB } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';
import { useChartTheme } from '../../utils/chartTheme';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';

const CHART_COLORS = ['#ef4444', '#0ea5e9', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899'];

const PERIOD_OPTIONS = [
  { key: 'today', labelKey: 'reports.today', fallback: 'Today' },
  { key: 'this_week', labelKey: 'reports.thisWeek', fallback: 'This Week' },
  { key: 'this_month', labelKey: 'reports.thisMonth', fallback: 'This Month' },
  { key: 'last_month', labelKey: 'reports.lastMonth', fallback: 'Last Month' },
];

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 space-y-3">
            <div className="h-3 w-28 bg-slate-800 rounded" />
            <div className="h-7 w-36 bg-slate-800 rounded" />
            <div className="h-3 w-24 bg-slate-800/80 rounded" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 h-80 rounded-2xl bg-slate-900/70 border border-white/5" />
        <div className="h-80 rounded-2xl bg-slate-900/70 border border-white/5" />
      </div>
    </div>
  );
}

function formatShortDate(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatActionLabel(action) {
  return String(action || 'EVENT')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function MetricCard({ title, value, subtitle, accentColor, badgeText, badgeTone = 'slate', icon }) {
  const badgeStyles = {
    emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    red: 'bg-red-500/15 text-red-300 border-red-500/30',
    amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    sky: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    slate: 'bg-white/5 text-slate-300 border-white/10',
  };

  return (
    <div className="rounded-2xl bg-slate-900/75 border border-white/5 p-5 shadow-xl shadow-black/20 flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{title}</p>
          <p className="mt-2 text-2xl font-bold text-white tabular-nums truncate">{value}</p>
        </div>
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center border border-white/10 bg-slate-800/70 text-lg shrink-0"
          style={{ borderColor: `${accentColor}40` }}
          aria-hidden="true"
        >
          {icon}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5 text-xs">
        <span className="text-slate-400 truncate">{subtitle}</span>
        {badgeText && (
          <span className={`px-2 py-0.5 rounded-full border font-semibold shrink-0 tabular-nums ${badgeStyles[badgeTone] || badgeStyles.slate}`}>
            {badgeText}
          </span>
        )}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const chartTheme = useChartTheme();
  const { user } = useAuth();
  const role = user?.role || 'staff';
  const isAdmin = role === 'admin';
  const canViewFinancials = role === 'admin' || role === 'manager';

  const [period, setPeriod] = useState('this_month');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (selectedPeriod = period, isSilent = false) => {
    if (isSilent) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await getDashboardSummary(`period=${encodeURIComponent(selectedPeriod)}`);
      if (res?.success) {
        setData(res.data);
      } else {
        setError(res?.message || t('dashboard.loadError', 'Unable to load dashboard summary'));
      }
    } catch (err) {
      setError(err?.message || t('errors.networkError', 'Failed to load dashboard data. Please check your connection.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, t]);

  useEffect(() => {
    loadDashboard(period);
  }, [period, loadDashboard]);

  const today = data?.today || {};
  const business = data?.business_overview || null;
  const financial = data?.financial_overview || null;
  const salesAnalytics = data?.sales_analytics || {};
  const inventory = data?.inventory_overview || {};
  const ops = data?.operations || {};
  const deliv = ops.online_and_deliveries || {};

  const periodOption = PERIOD_OPTIONS.find((opt) => opt.key === period);
  const localizedPeriodLabel = i18n.language === 'am' && periodOption
    ? t(periodOption.labelKey, periodOption.fallback)
    : (data?.period?.label || (periodOption ? t(periodOption.labelKey, periodOption.fallback) : t('reports.thisMonth', 'This Month')));

  const growth = business?.sales_growth_pct;
  const growthBadge = growth !== null && growth !== undefined
    ? `${growth >= 0 ? '+' : ''}${growth}% ${t('dashboard.vsPrev', 'vs prev')}`
    : null;

  const quickActions = [
    { to: '/admin/pos', label: t('dashboard.openPos', 'Open POS'), icon: '🛒', accent: 'hover:border-emerald-500/40 text-emerald-300' },
    { to: '/admin/purchases', label: t('dashboard.newPurchase', 'New Purchase'), icon: '📦', accent: 'hover:border-blue-500/40 text-blue-300' },
    { to: '/admin/stock', label: t('dashboard.viewStock', 'View Stock'), icon: '🏭', accent: 'hover:border-red-500/40 text-red-300' },
    ...(canViewFinancials
      ? [
          { to: '/admin/reports', label: t('dashboard.viewReports', 'View Reports'), icon: '📈', accent: 'hover:border-indigo-500/40 text-indigo-300' },
          { to: '/admin/retailers', label: t('dashboard.manageRetailers', 'Manage Retailers'), icon: '🏪', accent: 'hover:border-purple-500/40 text-purple-300' },
        ]
      : [
          { to: '/admin/deliveries', label: t('navigation.deliveries', 'Deliveries'), icon: '📬', accent: 'hover:border-cyan-500/40 text-cyan-300' },
          { to: '/admin/damages', label: t('dashboard.reportDamage', 'Report Damage'), icon: '⚠️', accent: 'hover:border-amber-500/40 text-amber-300' },
        ]),
  ];

  const primaryCards = canViewFinancials && business
    ? [
        {
          title: t('dashboard.todaySales', "Today's Sales"),
          value: formatETB(today.sales_amount || 0),
          subtitle: t('dashboard.ordersAndUnits', '{{orders}} orders · {{units}} units', {
            orders: today.sales_count || 0,
            units: today.units_sold || 0,
          }),
          accentColor: '#10b981',
          icon: '🛒',
        },
        {
          title: t('dashboard.todayPurchases', "Today's Purchases"),
          value: formatETB(today.purchases_amount || 0),
          subtitle: t('dashboard.posAndUnits', '{{pos}} POs · {{units}} units', {
            pos: today.purchases_count || 0,
            units: today.units_received || 0,
          }),
          accentColor: '#3b82f6',
          icon: '📦',
        },
        {
          title: t('dashboard.grossProfit', 'Gross Profit'),
          value: formatETB(business.gross_profit || 0),
          subtitle: t('dashboard.revenueAmount', 'Revenue {{amount}}', { amount: formatETB(business.gross_sales || 0) }),
          accentColor: '#6366f1',
          badgeText: growthBadge,
          badgeTone: growth >= 0 ? 'emerald' : 'red',
          icon: '📊',
        },
        {
          title: t('dashboard.netProfit', 'Net Profit'),
          value: formatETB(business.net_profit || 0),
          subtitle: t('dashboard.accrualPnlSubtitle', '{{period}} accrual P&L', { period: localizedPeriodLabel }),
          accentColor: business.net_profit >= 0 ? '#10b981' : '#ef4444',
          badgeText: t('dashboard.marginPct', '{{pct}}% margin', { pct: business.profit_margin ?? 0 }),
          badgeTone: business.net_profit >= 0 ? 'emerald' : 'red',
          icon: '💹',
        },
        {
          title: t('dashboard.receivables', 'Outstanding Retailer Debt'),
          value: formatETB(business.outstanding_debt || 0),
          subtitle: t('dashboard.activeCreditAccounts', '{{count}} active credit account(s)', { count: business.debtors_count || 0 }),
          accentColor: '#f59e0b',
          icon: '🏪',
        },
        {
          title: t('dashboard.activeStockValue', 'Active Stock Value'),
          value: formatETB(business.inventory_value ?? inventory.inventory_value ?? 0),
          subtitle: t('dashboard.validUnitsSkus', '{{units}} valid units · {{skus}} SKUs', {
            units: inventory.total_units_on_hand || 0,
            skus: inventory.active_skus || 0,
          }),
          accentColor: '#a855f7',
          icon: '🏭',
        },
      ]
    : [
        {
          title: t('dashboard.todaySalesVolume', "Today's Sales Volume"),
          value: t('dashboard.unitsCount', '{{count}} units', { count: today.units_sold || 0 }),
          subtitle: t('dashboard.completedOrdersToday', '{{count}} completed orders today', { count: today.sales_count || 0 }),
          accentColor: '#10b981',
          icon: '🛒',
        },
        {
          title: t('dashboard.todayPurchases', "Today's Purchases"),
          value: t('dashboard.unitsCount', '{{count}} units', { count: today.units_received || 0 }),
          subtitle: t('dashboard.stockIntakesToday', '{{count}} stock intakes today', { count: today.purchases_count || 0 }),
          accentColor: '#3b82f6',
          icon: '📦',
        },
        {
          title: t('dashboard.activeInventory', 'Active Inventory'),
          value: t('dashboard.unitsCount', '{{count}} units', { count: inventory.total_units_on_hand || 0 }),
          subtitle: t('dashboard.activeCatalogSkus', '{{count}} active catalog SKUs', { count: inventory.active_skus || 0 }),
          accentColor: '#a855f7',
          icon: '🏭',
        },
        {
          title: t('dashboard.stockDamageAlerts', 'Stock & Damage Alerts'),
          value: t('dashboard.alertsCount', '{{count}} alerts', {
            count: (inventory.low_stock_count || 0) + (inventory.expiring_soon_count || 0),
          }),
          subtitle: t('dashboard.pendingDamageApprovals', '{{count}} pending damage approvals', {
            count: inventory.pending_damage_reports || 0,
          }),
          accentColor: '#f59e0b',
          badgeText: inventory.expired_batches_count
            ? t('dashboard.expiredCount', '{{count}} expired', { count: inventory.expired_batches_count })
            : t('dashboard.monitored', 'Monitored'),
          badgeTone: inventory.expired_batches_count ? 'red' : 'sky',
          icon: '⚠️',
        },
      ];

  const dailyData = Array.isArray(salesAnalytics.daily_trend) ? salesAnalytics.daily_trend : [];
  const categoryData = Array.isArray(salesAnalytics.by_category) ? salesAnalytics.by_category : [];

  return (
    <AdminPageShell accent="#ef4444">
      <PageHeader
        title={canViewFinancials ? t('dashboard.title', 'Executive Dashboard') : t('dashboard.opsTitle', 'Operations Dashboard')}
        subtitle={
          canViewFinancials
            ? t('dashboard.execSubtitle', 'Real-time beverage distribution & profitability · {{period}}', { period: localizedPeriodLabel })
            : t('dashboard.opsSubtitle', 'Live warehouse, POS & delivery operations · {{period}}', { period: localizedPeriodLabel })
        }
        showBack={false}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl bg-slate-900/80 border border-white/10 p-1">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriod(opt.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    period === opt.key
                      ? 'bg-red-500 text-white keep-white shadow'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {t(opt.labelKey, opt.fallback)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => loadDashboard(period, true)}
              disabled={refreshing}
              className="btn-secondary text-xs py-2 px-3 disabled:opacity-50"
            >
              {refreshing ? t('common.refreshing', 'Refreshing...') : `↻ ${t('common.refresh', 'Refresh')}`}
            </button>
          </div>
        }
      />

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        {quickActions.map((act) => (
          <Link
            key={act.to}
            to={act.to}
            className={`rounded-xl bg-slate-900/70 border border-white/5 px-4 py-3 flex items-center gap-3 transition shadow-lg shadow-black/20 ${act.accent}`}
          >
            <span className="text-lg" aria-hidden="true">{act.icon}</span>
            <span className="text-sm font-semibold text-white">{act.label}</span>
          </Link>
        ))}
      </div>

      {loading ? (
        <DashboardSkeleton />
      ) : error && !data ? (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-8 text-center space-y-3">
          <p className="text-red-300 text-sm font-medium">{error}</p>
          <button type="button" onClick={() => loadDashboard(period)} className="btn-primary text-sm">
            {t('common.retry', 'Retry')}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 flex items-center justify-between text-sm text-red-300">
              <span>{error}</span>
              <button type="button" onClick={() => loadDashboard(period, true)} className="underline font-semibold">
                {t('common.retry', 'Retry')}
              </button>
            </div>
          )}

          {/* 1. Business Overview KPIs */}
          <section aria-label={t('dashboard.businessOverviewAria', 'Business Overview')}>
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${canViewFinancials ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
              {primaryCards.map((card) => (
                <MetricCard key={card.title} {...card} />
              ))}
            </div>
          </section>

          {/* 2. Sales Analytics & Financial Overview */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-label={t('dashboard.salesAnalyticsAria', 'Sales Analytics')}>
            <div className="lg:col-span-2 rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-semibold text-white">
                    {canViewFinancials ? t('dashboard.salesTrendTitle', 'Sales Trend Over Time') : t('dashboard.salesVolumeTrendTitle', 'Sales Order Volume Over Time')}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {localizedPeriodLabel} · {canViewFinancials
                      ? t('dashboard.completedSalesCount', '{{count}} completed sales', { count: business?.sales_count || 0 })
                      : t('dashboard.completedOrderUnits', 'Completed order units')}
                  </p>
                </div>
                {canViewFinancials && growthBadge && (
                  <span className={`text-xs px-2.5 py-1 rounded-full border font-semibold ${
                    growth >= 0
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-red-500/15 text-red-300 border-red-500/30'
                  }`}>
                    {growthBadge}
                  </span>
                )}
              </div>

              {dailyData.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={dailyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
                    <XAxis
                      dataKey="sale_date"
                      tickFormatter={(v) => String(v).slice(5, 10)}
                      tick={{ fontSize: 11, fill: chartTheme.axisFill }}
                    />
                    <YAxis tick={{ fontSize: 11, fill: chartTheme.axisFill }} />
                    <Tooltip
                      formatter={(val) => (canViewFinancials ? formatETB(val) : t('dashboard.unitsCount', '{{count}} units', { count: val }))}
                      labelFormatter={(lbl) => `${t('common.date', 'Date')}: ${String(lbl).slice(0, 10)}`}
                      contentStyle={chartTheme.tooltipStyle}
                      itemStyle={chartTheme.tooltipItemStyle}
                      labelStyle={chartTheme.tooltipLabelStyle}
                    />
                    <Bar
                      dataKey={canViewFinancials ? 'total_revenue' : 'units_sold'}
                      fill="#ef4444"
                      name={canViewFinancials ? t('dashboard.revenueLabel', 'Revenue') : t('dashboard.unitsSoldLabel', 'Units Sold')}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[280px] flex items-center justify-center text-sm text-slate-400">
                  {t('dashboard.noCompletedSalesPeriod', 'No completed sales recorded in this period.')}
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20 p-5 flex flex-col">
              <h2 className="font-semibold text-white mb-1">{t('dashboard.salesByCategory', 'Sales by Category')}</h2>
              <p className="text-xs text-slate-400 mb-3">
                {canViewFinancials ? t('dashboard.revenueShareCategories', 'Revenue share across beverage categories') : t('dashboard.packageQtyCategory', 'Package quantity by category')}
              </p>

              {categoryData.length > 0 ? (
                <>
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie
                        data={categoryData}
                        dataKey={canViewFinancials ? 'total_revenue' : 'total_quantity'}
                        nameKey="category_name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={80}
                        paddingAngle={3}
                      >
                        {categoryData.map((entry, idx) => (
                          <Cell key={entry.category_name || idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => (canViewFinancials ? formatETB(val) : t('dashboard.unitsCount', '{{count}} units', { count: val }))}
                        contentStyle={chartTheme.tooltipStyle}
                        itemStyle={chartTheme.tooltipItemStyle}
                        labelStyle={chartTheme.tooltipLabelStyle}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="mt-2 space-y-1.5 text-xs">
                    {categoryData.map((c, idx) => (
                      <div key={c.category_name || idx} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <span className="text-slate-300 truncate">{c.category_name}</span>
                        </div>
                        <span className="text-white font-semibold tabular-nums shrink-0">
                          {canViewFinancials
                            ? formatETB(c.total_revenue)
                            : `${c.total_quantity} ${c.unit || t('dashboard.unitsWord', 'units')}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-400 py-10">
                  {t('dashboard.noCategorySales', 'No category sales in this period.')}
                </div>
              )}
            </div>
          </section>

          {/* 3. Financial Overview (Admin & Manager; Owner Cash strictly Admin-only) */}
          {canViewFinancials && financial && (
            <section className={`grid grid-cols-1 ${isAdmin && financial.owner_cash ? 'lg:grid-cols-3' : ''} gap-6`} aria-label={t('dashboard.financialOverviewAria', 'Financial Overview')}>
              <div className={`${isAdmin && financial.owner_cash ? 'lg:col-span-2' : ''} rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20 p-5`}>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-semibold text-white">{t('dashboard.financialOverviewTitle', 'Financial Overview ({{period}})', { period: localizedPeriodLabel })}</h2>
                  <Link to="/admin/reports" className="text-xs font-semibold text-indigo-400 hover:text-indigo-300">
                    {t('dashboard.fullPnlLink', 'Full P&L →')}
                  </Link>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.salesRevenue', 'Sales Revenue')}</p>
                    <p className="font-bold text-white tabular-nums mt-1">{formatETB(financial.gross_sales_revenue)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.cogsFefo', 'Cost of Goods (FEFO)')}</p>
                    <p className="font-bold text-slate-200 tabular-nums mt-1">{formatETB(financial.cost_of_goods_sold)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.operatingExpenses', 'Operating Expenses')}</p>
                    <p className="font-bold text-rose-300 tabular-nums mt-1">{formatETB(financial.operating_expenses)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.damageLoss', 'Damage Loss')}</p>
                    <p className="font-bold text-amber-300 tabular-nums mt-1">{formatETB(financial.damage_loss)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.cashCollected', 'Cash Collected')}</p>
                    <p className="font-bold text-sky-300 tabular-nums mt-1">{formatETB(financial.cash_collected)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-800/50 border border-white/5 p-3">
                    <p className="text-xs text-slate-400">{t('dashboard.netProfit', 'Net Profit')}</p>
                    <p className={`font-bold tabular-nums mt-1 ${financial.net_profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {formatETB(financial.net_profit)}
                    </p>
                  </div>
                </div>
              </div>

              {isAdmin && financial.owner_cash && (
                <div className="rounded-2xl bg-slate-900/70 border border-teal-500/20 shadow-xl shadow-black/20 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-semibold text-white">{t('dashboard.ownerCashFlow', 'Owner Cash Flow')}</h2>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-300 border border-teal-500/30">
                      {t('dashboard.adminOnly', 'Admin Only')}
                    </span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center py-1.5 border-b border-white/5">
                      <span className="text-slate-400">{t('dashboard.availableCompanyCash', 'Available Company Cash')}</span>
                      <span className="text-base font-bold text-teal-300 tabular-nums">
                        {formatETB(financial.owner_cash.available_cash)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('dashboard.periodCashInflows', 'Period Cash Inflows')}</span>
                      <span className="text-emerald-300 font-semibold tabular-nums">{formatETB(financial.owner_cash.cash_in)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('dashboard.periodCashOutflows', 'Period Cash Outflows')}</span>
                      <span className="text-rose-300 font-semibold tabular-nums">{formatETB(financial.owner_cash.cash_out)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-400">{t('dashboard.ownerWithdrawals', 'Owner Withdrawals')}</span>
                      <span className="text-amber-300 font-semibold tabular-nums">{formatETB(financial.owner_cash.owner_withdrawals)}</span>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-white/5">
                      <span className="text-slate-300 font-semibold">{t('dashboard.netCashFlow', 'Net Cash Flow')}</span>
                      <span className={`font-bold tabular-nums ${financial.owner_cash.net_cash_flow >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {formatETB(financial.owner_cash.net_cash_flow)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 4. Inventory Overview */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-label={t('dashboard.inventoryOverviewAria', 'Inventory Overview')}>
            <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-white text-sm">{t('dashboard.lowStockProductsCount', 'Low-Stock Products ({{count}})', { count: inventory.low_stock_count || 0 })}</h2>
                <Link to="/admin/stock" className="text-xs text-red-400 hover:text-red-300 font-medium">{t('dashboard.stockLink', 'Stock →')}</Link>
              </div>
              {inventory.low_stock_items?.length > 0 ? (
                <div className="divide-y divide-white/5 text-xs">
                  {inventory.low_stock_items.map((item) => (
                    <div key={item.product_id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">{item.product_name}</p>
                        <p className="text-slate-400 truncate">{item.category_name} · {t('dashboard.reorderLevelShort', 'Reorder {{level}}', { level: item.reorder_level })}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full font-semibold tabular-nums shrink-0 ${
                        item.total_on_hand === 0 ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {item.total_on_hand} {item.unit || ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.allAboveReorder', 'All active products are above reorder levels.')}</p>
              )}
            </div>

            <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-semibold text-white text-sm">{t('dashboard.expiringBatchesCount', 'Expiring Batches ({{count}})', { count: inventory.expiring_soon_count || 0 })}</h2>
                <Link to="/admin/stock" className="text-xs text-amber-400 hover:text-amber-300 font-medium">{t('dashboard.batchesLink', 'Batches →')}</Link>
              </div>
              {inventory.expiring_batches?.length > 0 ? (
                <div className="divide-y divide-white/5 text-xs">
                  {inventory.expiring_batches.map((b) => (
                    <div key={b.batch_id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">
                          {b.product_name}{b.size ? ` (${b.size})` : ''}
                        </p>
                        <p className="text-slate-400">
                          {t('dashboard.batchNumber', 'Batch #{{id}}', { id: b.batch_id })} · {b.quantity_on_hand} {b.unit}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full font-semibold tabular-nums shrink-0 ${
                        b.days_until_expiry <= 0
                          ? 'bg-red-500/20 text-red-300'
                          : b.days_until_expiry <= 14
                            ? 'bg-orange-500/20 text-orange-300'
                            : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {b.days_until_expiry <= 0
                          ? t('dashboard.expired', 'Expired')
                          : t('dashboard.daysLeft', '{{days}}d left', { days: b.days_until_expiry })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noExpiring30', 'No batches expiring within 30 days.')}</p>
              )}
            </div>

            <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-white text-sm">{t('dashboard.damagedStockTitle', 'Damaged Stock')}</h2>
                  {inventory.pending_damage_reports > 0 && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-semibold">
                      {t('dashboard.pendingCount', '{{count}} pending', { count: inventory.pending_damage_reports })}
                    </span>
                  )}
                </div>
                <Link to="/admin/damages" className="text-xs text-red-400 hover:text-red-300 font-medium">{t('dashboard.reviewLink', 'Review →')}</Link>
              </div>
              {inventory.recent_damages?.length > 0 ? (
                <div className="divide-y divide-white/5 text-xs">
                  {inventory.recent_damages.map((d) => (
                    <div key={d.damage_id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-white truncate">
                          {d.product_name}{d.size ? ` (${d.size})` : ''}
                        </p>
                        <p className="text-slate-400 truncate">
                          {d.quantity} {d.damage_unit} · {d.reason || t('dashboard.unspecifiedReason', 'Unspecified')}
                          {canViewFinancials && d.damage_value !== undefined ? ` · ${formatETB(d.damage_value)}` : ''}
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded-full font-semibold capitalize shrink-0 ${
                        d.status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : d.status === 'rejected'
                            ? 'bg-slate-600/30 text-slate-300'
                            : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {t(`damages.status.${String(d.status || 'pending').toLowerCase()}`, d.status)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noRecentDamages', 'No recent damage reports.')}</p>
              )}
            </div>
          </section>

          {/* 5. Operations & Delivery Queue */}
          <section className="space-y-4" aria-label={t('dashboard.operationsAria', 'Operations')}>
            <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-4 flex flex-wrap items-center justify-between gap-4 shadow-xl shadow-black/20">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold text-white uppercase tracking-wider">{t('dashboard.onlineDeliveryQueue', 'Online & Delivery Queue')}</span>
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                  {t('dashboard.pendingPaymentCount', '{{count}} Pending Payment', { count: deliv.pending_online_orders || 0 })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">
                  {t('dashboard.awaitingDispatchCount', '{{count}} Awaiting Dispatch', { count: deliv.awaiting_dispatch || 0 })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold">
                  {t('dashboard.outForDeliveryCount', '{{count}} Out for Delivery', { count: deliv.out_for_delivery || 0 })}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                  {t('dashboard.deliveredCount', '{{count}} Delivered', { count: deliv.delivered_count || 0 })}
                </span>
                {canViewFinancials && (
                  <span className="px-2.5 py-1 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 font-semibold">
                    {t('dashboard.customerRequestsCount', '{{count}} Customer Requests', { count: deliv.pending_order_requests || 0 })}
                  </span>
                )}
              </div>
              <Link to="/admin/deliveries" className="text-xs font-semibold text-cyan-400 hover:text-cyan-300">
                {t('dashboard.manageDeliveriesLink', 'Manage Deliveries →')}
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-semibold text-white text-sm">{t('dashboard.recentSales', 'Recent Sales')}</h2>
                  <Link to="/admin/sales" className="text-xs text-amber-400 hover:text-amber-300 font-medium">{t('dashboard.allSalesLink', 'All Sales →')}</Link>
                </div>
                {ops.recent_sales?.length > 0 ? (
                  <div className="divide-y divide-white/5 text-xs">
                    {ops.recent_sales.map((s) => (
                      <div key={s.sale_id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">
                            {t('dashboard.saleNumber', 'Sale #{{id}}', { id: s.sale_id })} · {s.customer_name}
                          </p>
                          <p className="text-slate-400">
                            {t('dashboard.unitsCount', '{{count}} units', { count: s.total_units })} · {s.is_online ? t('dashboard.channelOnline', 'Online') : t('dashboard.channelPos', 'POS')} · {formatShortDate(s.created_at)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {canViewFinancials && s.total !== undefined && (
                            <p className="font-semibold text-white tabular-nums">{formatETB(s.total)}</p>
                          )}
                          <span className="text-[11px] capitalize text-slate-400">{s.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noRecentSales', 'No recent sales recorded.')}</p>
                )}
              </div>

              <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-semibold text-white text-sm">{t('dashboard.recentPurchases', 'Recent Purchases')}</h2>
                  <Link to="/admin/purchases" className="text-xs text-blue-400 hover:text-blue-300 font-medium">{t('dashboard.purchasesLink', 'Purchases →')}</Link>
                </div>
                {ops.recent_purchases?.length > 0 ? (
                  <div className="divide-y divide-white/5 text-xs">
                    {ops.recent_purchases.map((p) => (
                      <div key={p.purchase_id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">
                            {t('dashboard.poNumber', 'PO #{{id}}', { id: p.purchase_id })} · {p.supplier_name}
                          </p>
                          <p className="text-slate-400">
                            {t('dashboard.unitsCount', '{{count}} units', { count: p.total_units })} · {formatShortDate(p.created_at)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {canViewFinancials && p.total_cost !== undefined && (
                            <p className="font-semibold text-white tabular-nums">{formatETB(p.total_cost)}</p>
                          )}
                          <span className="text-[11px] capitalize text-slate-400">{p.payment_status || p.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noRecentPurchases', 'No recent purchases recorded.')}</p>
                )}
              </div>

              <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 shadow-xl shadow-black/20">
                <h2 className="font-semibold text-white text-sm mb-3">{t('dashboard.recentActivityCard', 'Recent Activity')}</h2>
                {ops.recent_activity?.length > 0 ? (
                  <div className="divide-y divide-white/5 text-xs">
                    {ops.recent_activity.map((ev) => (
                      <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-200 truncate">{formatActionLabel(ev.action)}</p>
                          <p className="text-slate-400 truncate">
                            {ev.actor_name} · {ev.entity}{ev.entity_id ? ` #${ev.entity_id}` : ''}
                          </p>
                        </div>
                        <span className="text-slate-500 shrink-0">{formatShortDate(ev.created_at)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">{t('dashboard.noRecentActivity', 'No recent activity logged.')}</p>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </AdminPageShell>
  );
}
