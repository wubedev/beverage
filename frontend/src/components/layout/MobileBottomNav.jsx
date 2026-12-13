import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { APP_BRAND_NAME, getRoleLabel } from '../../utils/roleUtils';
import { getCart } from '../../services/api.service';
import { CART_UPDATED_EVENT } from '../../utils/cartErrors';
import LanguageThemeControls from '../common/LanguageThemeControls';

/**
 * AliExpress-style mobile bottom tab bar (`md:hidden`) with concise icon+label tabs
 * and a slide-up Account & Preferences sheet for language, theme, and role links.
 */
export default function MobileBottomNav() {
  const { t } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [cartCount, setCartCount] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setSheetOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated || user?.must_change_password) {
      setCartCount(0);
      return undefined;
    }

    const syncCartCount = async (explicitCount = null) => {
      if (typeof explicitCount === 'number' && Number.isFinite(explicitCount)) {
        if (active) setCartCount(Math.max(0, explicitCount));
        return;
      }
      try {
        const res = await getCart();
        if (active && res?.success && Array.isArray(res.data)) {
          const total = res.data.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
          setCartCount(total);
        }
      } catch {
        // Ignore transient badge fetch errors
      }
    };

    syncCartCount();
    const onCartUpdate = (ev) => syncCartCount(ev?.detail?.totalCount ?? null);
    window.addEventListener(CART_UPDATED_EVENT, onCartUpdate);
    return () => {
      active = false;
      window.removeEventListener(CART_UPDATED_EVENT, onCartUpdate);
    };
  }, [isAuthenticated, user?.user_id, user?.must_change_password, location.pathname]);

  const handleLogout = () => {
    setSheetOpen(false);
    logout();
    navigate('/login');
  };

  const tabClass = ({ isActive }) =>
    `flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-1.5 px-1 text-[11px] leading-tight transition-colors ${
      isActive
        ? 'text-red-600 dark:text-red-400 font-semibold'
        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
    }`;

  return (
    <>
      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/50 backdrop-blur-sm"
          onClick={() => setSheetOpen(false)}
          aria-hidden="true"
        />
      )}

      {sheetOpen && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label={t('navigation.account', 'Account')}
          data-testid="mobile-account-sheet"
          className="fixed inset-x-0 bottom-0 z-50 md:hidden rounded-t-2xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shadow-2xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-4 max-h-[85vh] overflow-y-auto"
        >
          <div className="mx-auto w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            {isAuthenticated ? (
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center text-white text-sm font-bold shrink-0 keep-white">
                  {user?.full_name?.[0]?.toUpperCase() ?? user?.username?.[0]?.toUpperCase() ?? 'U'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {user?.full_name || user?.username || t('common.user', 'User')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {t(`roles.${user?.role}`, getRoleLabel(user?.role))}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-red-600 flex items-center justify-center text-white text-sm font-black shrink-0 keep-white">
                  B
                </div>
                <span className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {APP_BRAND_NAME}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              aria-label={t('common.close', 'Close')}
              className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              ✕
            </button>
          </div>

          {isAuthenticated ? (
            <div className="space-y-1.5">
              {['admin', 'manager', 'staff'].includes(user?.role) && (
                <Link
                  to="/admin"
                  onClick={() => setSheetOpen(false)}
                  className="w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 bg-red-500/10 hover:bg-red-500/15 transition-colors"
                >
                  <span>{t('navigation.adminPortal', 'Admin Portal')}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              {user?.role === 'driver' && (
                <Link
                  to="/driver/dashboard"
                  onClick={() => setSheetOpen(false)}
                  className="w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/15 transition-colors"
                >
                  <span>{t('navigation.driverPortal', 'Driver Portal')}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              )}
              <Link
                to="/change-password"
                onClick={() => setSheetOpen(false)}
                className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors ${
                  user?.must_change_password
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 font-semibold'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                <span>
                  {user?.must_change_password
                    ? t('navigation.changePasswordRequired', 'Change Password Required')
                    : t('navigation.changePassword', 'Change Password')}
                </span>
                <span aria-hidden="true">🔒</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                to="/login"
                onClick={() => setSheetOpen(false)}
                className="flex items-center justify-center px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                {t('navigation.signIn', 'Sign In')}
              </Link>
              <Link
                to="/register"
                onClick={() => setSheetOpen(false)}
                className="flex items-center justify-center px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors keep-white"
              >
                {t('navigation.register', 'Register')}
              </Link>
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('settings.preferencesTitle', 'Language & Appearance')}
            </p>
            <LanguageThemeControls variant="sheet" />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-400">
              <Link
                to="/about"
                onClick={() => setSheetOpen(false)}
                className="py-2 min-h-[44px] inline-flex items-center hover:text-slate-950 dark:hover:text-white"
              >
                {t('navigation.about', 'About')}
              </Link>
              <Link
                to="/contact"
                onClick={() => setSheetOpen(false)}
                className="py-2 min-h-[44px] inline-flex items-center hover:text-slate-950 dark:hover:text-white"
              >
                {t('navigation.contact', 'Contact')}
              </Link>
            </div>

            {isAuthenticated && (
              <button
                type="button"
                onClick={handleLogout}
                className="px-3.5 py-2 min-h-[44px] rounded-xl text-sm font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
              >
                {t('navigation.signOut', 'Sign Out')}
              </button>
            )}
          </div>
        </section>
      )}

      <div
        data-testid="mobile-bottom-nav"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-[0_-4px_20px_rgba(0,0,0,0.35)]"
      >
        <nav
          aria-label={t('navigation.mobileNavigation', 'Mobile navigation')}
          className="flex items-stretch justify-around max-w-lg mx-auto px-1"
        >
          <NavLink to="/" end className={tabClass}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="1.9" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
            </svg>
            <span className="truncate">{t('navigation.home', 'Home')}</span>
          </NavLink>

          <NavLink to="/products" className={tabClass}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="1.9" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007z" />
            </svg>
            <span className="truncate">{t('navigation.shop', 'Shop')}</span>
          </NavLink>

          <NavLink to="/cart" className={tabClass}>
            <span className="relative inline-flex">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="1.9" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
              </svg>
              {cartCount > 0 && (
                <span
                  data-testid="mobile-cart-count"
                  className="absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 text-[10px] font-bold rounded-full bg-red-600 text-white keep-white"
                >
                  {cartCount}
                </span>
              )}
            </span>
            <span className="truncate">{t('navigation.cart', 'Cart')}</span>
          </NavLink>

          {isAuthenticated && (
            <NavLink to="/orders" className={tabClass}>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="1.9" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
              </svg>
              <span className="truncate">{t('navigation.orders', 'Orders')}</span>
            </NavLink>
          )}

          <button
            type="button"
            onClick={() => setSheetOpen((prev) => !prev)}
            aria-expanded={sheetOpen}
            data-testid="mobile-account-tab"
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 min-h-[56px] py-1.5 px-1 text-[11px] leading-tight transition-colors ${
              sheetOpen
                ? 'text-red-600 dark:text-red-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-medium'
            }`}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="1.9" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
            </svg>
            <span className="truncate">{t('navigation.account', 'Account')}</span>
          </button>
        </nav>
      </div>
    </>
  );
}
