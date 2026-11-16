/**
 * Role hierarchy and permission utilities.
 * These are convenience only — the backend enforces everything.
 */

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
      return '/admin/dashboard';
    case 'staff':
      return '/admin/pos';
    case 'retailer':
      return '/store';
    case 'driver':
      return '/admin/deliveries';
    default:
      return '/';
  }
}

export { ROLE_LABELS };
