const GUEST_CART_KEY = 'wube_guest_cart_v1';
const PENDING_REDIRECT_KEY = 'wube_post_login_redirect';

function safeStorageGet(key) {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key, val) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, val);
  } catch {
    // Ignore storage errors
  }
}

function safeStorageRemove(key) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function getGuestCart() {
  const raw = safeStorageGet(GUEST_CART_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && Number(item.product_id) > 0 && Number(item.quantity) > 0
    );
  } catch {
    return [];
  }
}

export function addToGuestCart(product, quantity = 1) {
  const pid = Number(product?.product_id);
  const qty = Math.max(1, parseInt(quantity, 10) || 1);
  if (!Number.isFinite(pid) || pid <= 0) return getGuestCart();

  const current = getGuestCart();
  const idx = current.findIndex((x) => Number(x.product_id) === pid);
  if (idx >= 0) {
    current[idx] = {
      ...current[idx],
      quantity: current[idx].quantity + qty,
      expected_size: product?.size ?? current[idx].expected_size ?? null,
    };
  } else {
    current.push({
      product_id: pid,
      name: product?.name || 'Beverage',
      quantity: qty,
      expected_size: product?.size ?? null,
    });
  }
  safeStorageSet(GUEST_CART_KEY, JSON.stringify(current));
  return current;
}

export function clearGuestCart() {
  safeStorageRemove(GUEST_CART_KEY);
}

export function sanitizePostLoginRedirect(rawPath) {
  if (typeof rawPath !== 'string') return '';
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '';
  }
  if (/^\/(login|register|forgot-password|reset-password)\b/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

export function setPendingAuthRedirect(path) {
  const clean = sanitizePostLoginRedirect(path);
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem(PENDING_REDIRECT_KEY, clean);
      else sessionStorage.removeItem(PENDING_REDIRECT_KEY);
    }
  } catch {
    // Ignore
  }
}

export function consumePendingAuthRedirect() {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    const val = sessionStorage.getItem(PENDING_REDIRECT_KEY) || '';
    sessionStorage.removeItem(PENDING_REDIRECT_KEY);
    return sanitizePostLoginRedirect(val);
  } catch {
    return '';
  }
}

/**
 * Syncs locally saved guest cart items to the backend cart after authentication.
 * Never throws; returns synced product IDs and preserves failed items if any.
 */
export async function syncGuestCartToServer(addToCartFn) {
  const items = getGuestCart();
  if (!items.length || typeof addToCartFn !== 'function') {
    return { syncedIds: [], failedCount: 0 };
  }

  const syncedIds = [];
  const remaining = [];
  for (const item of items) {
    try {
      const res = await addToCartFn({
        product_id: Number(item.product_id),
        quantity: Number(item.quantity),
        ...(item.expected_size ? { expected_size: item.expected_size } : {}),
      });
      if (res?.success) {
        syncedIds.push(Number(item.product_id));
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  if (remaining.length === 0) {
    clearGuestCart();
  } else {
    safeStorageSet(GUEST_CART_KEY, JSON.stringify(remaining));
  }

  if (syncedIds.length > 0) {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('wube_checkout_selected_ids', JSON.stringify(syncedIds));
      }
    } catch {
      // Ignore
    }
  }

  return { syncedIds, failedCount: remaining.length };
}
