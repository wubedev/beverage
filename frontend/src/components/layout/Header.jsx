import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getRoleLabel, getDashboardPath } from '../../utils/roleUtils';

function Header() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <Link to={isAuthenticated ? getDashboardPath(user.role) : '/'} className="flex items-center">
            <span className="text-xl font-bold text-blue-600">Wube</span>
            <span className="text-xl font-light text-gray-500 ml-1">Beverage</span>
          </Link>

          <nav className="flex items-center gap-4">
            {isAuthenticated ? (
              <>
                {user.role === 'retailer' && (
                  <>
                    <Link to="/store" className="text-sm font-medium text-gray-700 hover:text-blue-600">
                      Store
                    </Link>
                    <Link to="/cart" className="text-sm font-medium text-gray-700 hover:text-blue-600">
                      Cart
                    </Link>
                    <Link to="/orders" className="text-sm font-medium text-gray-700 hover:text-blue-600">
                      Orders
                    </Link>
                  </>
                )}
                {['admin', 'manager', 'staff'].includes(user.role) && (
                  <Link to="/admin" className="text-sm font-medium text-blue-600 hover:text-blue-800">
                    Admin Portal
                  </Link>
                )}
                <span className="text-sm text-gray-500">
                  {user.name} ({getRoleLabel(user.role)})
                </span>
                <button
                  onClick={handleLogout}
                  className="text-sm text-red-600 hover:text-red-700"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="text-sm text-gray-600 hover:text-gray-900">
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="text-sm px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
                >
                  Register
                </Link>
              </>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}

export default Header;
