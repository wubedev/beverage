import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getDashboardPath } from '../utils/roleUtils';

function HomePage() {
  const { isAuthenticated, user } = useAuth();

  return (
    <div className="bg-gradient-to-br from-blue-600 to-blue-800 min-h-[calc(100vh-8rem)]">
      <div className="max-w-4xl mx-auto px-4 py-20 text-center text-white">
        <h1 className="text-5xl font-bold mb-4">Wube Beverage</h1>
        <p className="text-xl text-blue-200 mb-8">
          Ethiopia&apos;s trusted beverage distribution management system
        </p>
        <p className="text-blue-300 mb-12 max-w-2xl mx-auto">
          Managing water, juice, and soft drink distribution by the crate.
          Track purchases, sales, stock, deliveries, and finances — all in one place.
        </p>

        <div className="flex flex-wrap justify-center gap-4">
          {isAuthenticated ? (
            <Link
              to={getDashboardPath(user.role)}
              className="px-8 py-3 bg-white text-blue-600 rounded-lg font-semibold hover:bg-blue-50 transition"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="px-8 py-3 bg-white text-blue-600 rounded-lg font-semibold hover:bg-blue-50 transition"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="px-8 py-3 bg-transparent border-2 border-white text-white rounded-lg font-semibold hover:bg-white/10 transition"
              >
                Register as Retailer
              </Link>
            </>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-6 mt-16 text-left">
          <div className="bg-white/10 backdrop-blur rounded-lg p-6">
            <h3 className="font-semibold text-lg mb-2">📦 Stock Management</h3>
            <p className="text-blue-200 text-sm">
              FEFO tracking with expiry dates. Never sell expired products.
            </p>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-lg p-6">
            <h3 className="font-semibold text-lg mb-2">💰 Financial Tracking</h3>
            <p className="text-blue-200 text-sm">
              Credit, debt, expenses, and real-time profit reports in ETB.
            </p>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-lg p-6">
            <h3 className="font-semibold text-lg mb-2">🛒 Online Orders</h3>
            <p className="text-blue-200 text-sm">
              Approved retailers can browse, order, and pay online.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HomePage;
