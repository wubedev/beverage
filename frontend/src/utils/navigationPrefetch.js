/**
 * Route chunk loaders + network-aware prefetch helpers.
 * Respects navigator.connection.saveData and deduplicates chunk loads.
 */

export const loadHomePage = () => import('../pages/HomePage');
export const loadProductsPage = () => import('../pages/ProductsPage');
export const loadCartPage = () => import('../pages/customer/CartPage');
export const loadCheckoutPage = () => import('../pages/customer/CheckoutPage');
export const loadOrdersPage = () => import('../pages/customer/OrdersPage');
export const loadAboutPage = () => import('../pages/AboutPage');
export const loadContactPage = () => import('../pages/ContactPage');
export const loadLoginPage = () => import('../pages/Login');
export const loadRegisterPage = () => import('../pages/Register');

const prefetchedKeys = new Set();

export function isSaveDataEnabled() {
  if (typeof navigator === 'undefined') return false;
  try {
    return Boolean(navigator.connection && navigator.connection.saveData === true);
  } catch {
    return false;
  }
}

export function prefetchRoute(to) {
  if (typeof window === 'undefined' || isSaveDataEnabled()) return;
  const pathname = typeof to === 'string' ? to.split('?')[0].split('#')[0] : '';
  if (!pathname || prefetchedKeys.has(pathname)) return;

  const map = {
    '/': loadHomePage,
    '/products': loadProductsPage,
    '/cart': loadCartPage,
    '/checkout': loadCheckoutPage,
    '/orders': loadOrdersPage,
    '/about': loadAboutPage,
    '/contact': loadContactPage,
    '/login': loadLoginPage,
    '/register': loadRegisterPage,
  };

  const loader = map[pathname];
  if (!loader) return;
  prefetchedKeys.add(pathname);
  loader().catch(() => {
    prefetchedKeys.delete(pathname);
  });
}

export function getPrefetchHandlers(to) {
  const trigger = () => prefetchRoute(to);
  return {
    onMouseEnter: trigger,
    onFocus: trigger,
    onTouchStart: trigger,
  };
}

/**
 * Prefetches Products and Cart route chunks after Home becomes idle,
 * unless navigator.connection.saveData is true.
 */
export function scheduleIdleStorefrontPrefetch() {
  if (typeof window === 'undefined' || isSaveDataEnabled()) return () => {};

  const run = () => {
    prefetchRoute('/products');
    prefetchRoute('/cart');
  };

  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 2500 });
    return () => window.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(run, 1200);
  return () => window.clearTimeout(timer);
}
