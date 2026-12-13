import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getRoleLabel, getCanonicalHomePath, APP_BRAND_NAME, APP_BRAND_TAGLINE } from '../../utils/roleUtils';
import { getCart } from '../../services/api.service';
import { CART_UPDATED_EVENT } from '../../utils/cartErrors';
import LanguageThemeControls from '../common/LanguageThemeControls';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getPrefetchHandlers } from '../../utils/navigationPrefetch';

function Header() {
  const { t } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const location = useLocation();
  const [cartCount, setCartCount] = useState(0);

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
        // Ignore transient header badge fetch errors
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
    logout();
    navigate('/login');
  };

  const navClass = ({ isActive }) =>
    `text-sm font-medium transition-colors min-h-[44px] flex items-center whitespace-nowrap border-b-2 ${
      isActive
        ? 'text-slate-900 dark:text-white border-red-500'
        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border-transparent'
    }`;

  return (
    <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 sticky top-0 z-50 transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap justify-between items-center min-h-[64px] py-1.5 gap-2 sm:gap-4">
          <Link
            to={getCanonicalHomePath(user, isAuthenticated)}
            viewTransition={!reduceMotion}
            {...getPrefetchHandlers('/')}
            data-cursor="link"
            aria-label={`${APP_BRAND_NAME} — ${t('common.tagline', APP_BRAND_TAGLINE)}`}
            className="flex items-center gap-2.5 shrink-0 min-h-[44px] group"
          >
            <div className="w-8 h-8 rounded-lg bg-red-600 group-hover:bg-red-500 flex items-center justify-center text-white font-black text-sm shadow-md shadow-red-600/30 transition-colors keep-white">
              B
            </div>
            <div className="leading-tight">
              <span className="block text-lg sm:text-xl font-bold text-red-600 dark:text-red-500 group-hover:text-red-500 dark:group-hover:text-red-400 tracking-tight transition-colors">
                {APP_BRAND_NAME}
              </span>
              <span className="hidden sm:block text-[10px] font-medium text-slate-500 dark:text-slate-400 tracking-wide">
                {t('common.tagline', APP_BRAND_TAGLINE)}
              </span>
            </div>
          </Link>

          <div className="flex md:hidden items-center gap-2 shrink-0">
            {user?.must_change_password && (
              <Link
                to="/change-password"
                className="text-[11px] font-semibold px-2.5 py-1.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap"
              >
                {t('navigation.changePassword', 'Change Password')}
              </Link>
            )}
            {isAuthenticated ? (
              <>
                {['admin', 'manager', 'staff'].includes(user.role) && (
                  <Link
                    to="/admin"
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/25 whitespace-nowrap min-h-[36px] inline-flex items-center"
                  >
                    {t('navigation.admin', 'Admin')}
                  </Link>
                )}
                {user.role === 'driver' && (
                  <Link
                    to="/driver/dashboard"
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25 whitespace-nowrap min-h-[36px] inline-flex items-center"
                  >
                    {t('navigation.driverPortal', 'Driver Portal')}
                  </Link>
                )}
              </>
            ) : (
              <Link
                to="/login"
                viewTransition={!reduceMotion}
                {...getPrefetchHandlers('/login')}
                data-cursor="link"
                className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white transition-colors whitespace-nowrap min-h-[36px] inline-flex items-center keep-white"
              >
                {t('navigation.signIn', 'Sign In')}
              </Link>
            )}
          </div>

          <nav className="hidden md:flex items-center gap-3 lg:gap-4 justify-end">
            <NavLink
              to="/products"
              viewTransition={!reduceMotion}
              {...getPrefetchHandlers('/products')}
              data-cursor="link"
              className={navClass}
            >
              {t('navigation.products', 'Products')}
            </NavLink>
            {isAuthenticated ? (
              <>
                <NavLink
                  to="/cart"
                  viewTransition={!reduceMotion}
                  {...getPrefetchHandlers('/cart')}
                  data-cursor="link"
                  className={navClass}
                >
                  <span>{t('navigation.cart', 'Cart')}</span>
                  {cartCount > 0 && (
                    <span
                      data-testid="header-cart-count"
                      className="ml-1.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-bold rounded-full bg-red-600 text-white keep-white"
                    >
                      {cartCount}
                    </span>
                  )}
                </NavLink>
                <NavLink
                  to="/orders"
                  viewTransition={!reduceMotion}
                  {...getPrefetchHandlers('/orders')}
                  data-cursor="link"
                  className={navClass}
                >
                  {t('navigation.orders', 'Orders')}
                </NavLink>
                {['admin', 'manager', 'staff'].includes(user.role) && (
                  <NavLink
                    to="/admin"
                    className={({ isActive }) =>
                      `text-sm font-medium transition-colors min-h-[44px] flex items-center whitespace-nowrap border-b-2 ${
                        isActive
                          ? 'text-red-600 dark:text-red-400 border-red-500'
                          : 'text-red-600 dark:text-red-500 hover:text-red-500 dark:hover:text-red-400 border-transparent'
                      }`
                    }
                  >
                    {t('navigation.adminPortal', 'Admin Portal')}
                  </NavLink>
                )}
                {user.role === 'driver' && (
                  <NavLink
                    to="/driver/dashboard"
                    className={({ isActive }) =>
                      `text-sm font-medium transition-colors min-h-[44px] flex items-center whitespace-nowrap border-b-2 ${
                        isActive
                          ? 'text-cyan-700 dark:text-cyan-300 border-cyan-500'
                          : 'text-cyan-700 dark:text-cyan-400 hover:text-cyan-600 dark:hover:text-cyan-300 border-transparent'
                      }`
                    }
                  >
                    {t('navigation.driverPortal', 'Driver Portal')}
                  </NavLink>
                )}
                {user?.must_change_password && (
                  <Link to="/change-password" className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors whitespace-nowrap">
                    {t('navigation.changePasswordRequired', 'Change Password Required')}
                  </Link>
                )}
                <span className="hidden lg:inline text-sm text-slate-600 dark:text-slate-400 whitespace-nowrap">
                  {user.full_name || user.username || t('common.user', 'User')} ({t(`roles.${user.role}`, getRoleLabel(user.role))})
                </span>
                <button
                  onClick={handleLogout}
                  className="text-sm text-red-600 dark:text-red-500 hover:text-red-500 dark:hover:text-red-400 transition-colors min-h-[44px]"
                >
                  {t('navigation.signOut', 'Sign Out')}
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  viewTransition={!reduceMotion}
                  {...getPrefetchHandlers('/login')}
                  data-cursor="link"
                  className="text-sm text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors min-h-[44px] flex items-center whitespace-nowrap"
                >
                  {t('navigation.signIn', 'Sign In')}
                </Link>
                <Link
                  to="/register"
                  viewTransition={!reduceMotion}
                  {...getPrefetchHandlers('/register')}
                  data-cursor="button"
                  className="text-sm px-3.5 py-2 bg-red-600 text-white rounded-lg hover:bg-red-500 transition-colors min-h-[44px] flex items-center whitespace-nowrap keep-white"
                >
                  {t('navigation.register', 'Register')}
                </Link>
              </>
            )}
            <LanguageThemeControls compact />
          </nav>
        </div>
      </div>
    </header>
  );
}

export default Header;
