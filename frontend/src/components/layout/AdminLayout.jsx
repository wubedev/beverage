import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getCanonicalHomePath, APP_BRAND_NAME, APP_BRAND_TAGLINE } from '../../utils/roleUtils';
import LanguageThemeControls from '../common/LanguageThemeControls';

const navItems = [
  { to: '/admin', icon: '📊', key: 'navigation.dashboard', fallback: 'Dashboard', end: true, roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/pos', icon: '🛒', key: 'navigation.pos', fallback: 'POS', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/sales', icon: '💰', key: 'navigation.sales', fallback: 'Sales', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/purchases', icon: '📦', key: 'navigation.purchases', fallback: 'Purchases', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/stock', icon: '🏭', key: 'navigation.stock', fallback: 'Stock', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/products', icon: '📋', key: 'navigation.adminProducts', fallback: 'Products', end: true, roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/products/new', icon: '➕', key: 'navigation.addProduct', fallback: 'Add Product', roles: ['admin', 'manager'] },
  { to: '/admin/suppliers', icon: '🤝', key: 'navigation.suppliers', fallback: 'Suppliers', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/retailers', icon: '🏪', key: 'navigation.retailers', fallback: 'Retailers', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/expenses', icon: '💸', key: 'navigation.expenses', fallback: 'Expenses', roles: ['admin', 'manager'] },
  { to: '/admin/withdrawals', icon: '🏦', key: 'navigation.withdrawals', fallback: 'Withdrawals', roles: ['admin'] },
  { to: '/admin/reports', icon: '📈', key: 'navigation.reports', fallback: 'Reports', roles: ['admin', 'manager'] },
  { to: '/admin/delivery-rates', icon: '🚚', key: 'navigation.deliveryRates', fallback: 'Delivery Rates', roles: ['admin'] },
  { to: '/admin/damages', icon: '⚠️', key: 'navigation.damages', fallback: 'Damages', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/deliveries', icon: '📬', key: 'navigation.deliveries', fallback: 'Deliveries', roles: ['admin', 'manager', 'staff'] },
  { to: '/driver/dashboard', icon: '🚚', key: 'navigation.driverDashboard', fallback: 'Driver Dashboard', roles: ['driver'] },
  { to: '/admin/assistant', icon: '🤖', key: 'navigation.assistant', fallback: 'AI Assistant', roles: ['admin', 'manager', 'staff'] },
  { to: '/admin/users', icon: '👥', key: 'navigation.users', fallback: 'Users', roles: ['admin'] },
];

export default function AdminLayout() {
  const { t } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const homePath = getCanonicalHomePath(user, isAuthenticated);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleColors = {
    admin: 'bg-red-500/20 text-red-400 border border-red-500/30',
    manager: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
    staff: 'bg-slate-500/20 text-slate-400 border border-slate-500/30',
    driver: 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30',
  };
  const roleBadge = roleColors[user?.role] ?? roleColors.staff;

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <div className="flex h-screen overflow-hidden relative admin-shell-bg">
      {/* ── Mobile Backdrop ── */}
      {mobileMenuOpen && (
        <div
          onClick={closeMenu}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
        />
      )}

      {/* ── Sidebar (Deep Navy Structural Navigation) ── */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-64 flex-shrink-0 flex flex-col bg-[#0f172a] dark:bg-slate-900/95 border-r border-slate-800/80 dark:border-white/5 backdrop-blur-md overflow-hidden transition-transform duration-300 ease-in-out keep-white ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand / user header */}
        <div className="px-5 py-4 border-b border-white/10 space-y-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <Link
              to={homePath}
              onClick={closeMenu}
              aria-label={`${APP_BRAND_NAME} Home`}
              className="flex items-center gap-2.5 group rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/40"
            >
              <div className="w-7 h-7 rounded-lg bg-red-500 group-hover:bg-red-400 flex items-center justify-center shadow-lg shadow-red-500/30 transition-colors shrink-0 keep-white">
                <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23-.693L5 14.5m14.8.8l1.402 1.402c1 1 .03 2.792-1.442 2.792H4.24c-1.47 0-2.441-1.792-1.442-2.792L4.2 15.3" />
                </svg>
              </div>
              <div className="leading-tight min-w-0">
                <span className="block text-base font-bold text-white group-hover:text-red-300 tracking-tight transition-colors">
                  {APP_BRAND_NAME}
                </span>
                <span className="block text-[10px] font-medium text-slate-400 truncate">
                  {t('common.tagline', APP_BRAND_TAGLINE)}
                </span>
              </div>
            </Link>
            {/* Close button on mobile */}
            <button
              onClick={closeMenu}
              className="md:hidden text-slate-300 hover:text-white p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg"
              aria-label={t('common.close', 'Close')}
            >
              ✕
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-red-400 to-red-600 flex items-center justify-center text-white text-xs font-bold shadow keep-white">
              {user?.full_name?.[0]?.toUpperCase() ?? 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-100 truncate">{user?.full_name ?? t('common.user', 'User')}</p>
              <span className={`inline-block mt-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full px-2 py-0.5 ${roleBadge}`}>
                {t(`roles.${user?.role}`, user?.role ?? 'staff')}
              </span>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 min-h-0 overflow-y-auto px-2 py-3 space-y-0.5">
          {navItems
            .filter(item => !item.roles || item.roles.includes(user?.role))
            .map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={closeMenu}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-lg text-sm font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-red-500/15 text-red-300 border-l-2 border-red-500 pl-[10px]'
                      : 'text-slate-300 hover:text-white hover:bg-white/10 border-l-2 border-transparent pl-[10px]'
                  }`
                }
              >
                <span aria-hidden="true">{item.icon}</span>
                <span>{t(item.key, item.fallback)}</span>
              </NavLink>
            ))}
        </nav>

        {/* Language & Theme controls (pinned near bottom) */}
        <div className="px-2 py-2.5 border-t border-white/10 flex-shrink-0">
          <LanguageThemeControls variant="sidebar" />
        </div>

        {/* Account actions & Logout */}
        <div className="px-3 py-3 border-t border-white/10 space-y-2 flex-shrink-0">
          <Link
            to="/change-password"
            onClick={closeMenu}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[44px] rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-white/10 border border-white/15 transition-all duration-150"
          >
            <span>🔒</span>
            {t('navigation.changePassword', 'Change Password')}
          </Link>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[44px] rounded-lg text-sm font-medium text-red-300 hover:text-red-200 hover:bg-red-500/15 border border-red-500/30 hover:border-red-500/50 transition-all duration-150"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
            </svg>
            {t('navigation.logout', 'Logout')}
          </button>
        </div>
      </aside>

      {/* ── Main content area ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="md:hidden flex items-center justify-between gap-2 px-3 py-2 bg-[#0f172a] dark:bg-slate-900/95 border-b border-slate-800/80 dark:border-white/5 flex-shrink-0 z-30 keep-white">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-white/10 border border-white/15 text-slate-200 hover:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40"
            aria-label={t('navigation.openMenu', 'Open menu')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <Link
            to={homePath}
            onClick={closeMenu}
            aria-label={`${APP_BRAND_NAME} Home`}
            className="flex items-center gap-1.5 min-h-[44px] rounded-lg px-1.5 hover:bg-white/10 transition-colors"
          >
            <span className="w-6 h-6 rounded-md bg-red-500 flex items-center justify-center text-white text-xs font-black keep-white">
              B
            </span>
            <span className="text-sm font-bold text-white tracking-tight">{APP_BRAND_NAME}</span>
          </Link>
          <div className="w-11" aria-hidden="true" />
        </header>

        <main className="flex-1 overflow-y-auto bg-transparent min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
