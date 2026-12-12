import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * PrivateRoute — convenience wrapper.
 * Redirects to login (preserving destination) if not authenticated.
 * Redirects to /unauthorized if role not allowed.
 * The backend enforces everything; this is UI convenience only.
 */
function PrivateRoute({ children, roles, allowMustChangePassword = false }) {
  const { user, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0a0e1a] flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-red-500 border-t-transparent"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const dest = `${location.pathname || ''}${location.search || ''}`;
    const loginUrl = dest && dest !== '/login'
      ? `/login?redirect=${encodeURIComponent(dest)}`
      : '/login';
    return <Navigate to={loginUrl} replace />;
  }

  if (user?.must_change_password && !allowMustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}

export default PrivateRoute;
