/**
 * Role hierarchy and permission utilities.
 * These are convenience only — the backend enforces everything.
 */

export const APP_BRAND_NAME = 'BeveraFlow';
export const APP_BRAND_TAGLINE = 'Smarter Beverage Distribution';

const ROLE_LABELS = {
  admin: 'Administrator',
  manager: 'Manager',
  staff: 'Cashier',
  retailer: 'Retailer',
  driver: 'Driver',
};

/**
 * Get a human-readable label for a role.
 */
export function getRoleLabel(role) {
  return ROLE_LABELS[role] || role;
}

/**
 * Check if a user has one of the allowed roles.
 */
export function hasRole(user, ...roles) {
  return user && roles.includes(user.role);
}

/**
 * Get the dashboard path for a role.
 */
export function getDashboardPath(role) {
  switch (role) {
    case 'admin':
    case 'manager':
      return '/admin';
    case 'staff':
      return '/admin/pos';
    case 'retailer':
      return '/products';
    case 'driver':
      return '/driver/dashboard';
    default:
      return '/';
  }
}

/**
 * Resolve the canonical home path for the current visitor/user without
 * routing anyone to an unauthorized area.
 */
export function getCanonicalHomePath(user, isAuthenticated = Boolean(user)) {
  if (!isAuthenticated || !user?.role) return '/';
  if (user.must_change_password) return '/change-password';
  return getDashboardPath(user.role);
}

export { ROLE_LABELS };
