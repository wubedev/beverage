import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const navItems = [
  { to: '/admin', label: '📊 Dashboard', end: true },
  { to: '/admin/pos', label: '🛒 POS' },
  { to: '/admin/sales', label: '💰 Sales' },
  { to: '/admin/purchases', label: '📦 Purchases' },
  { to: '/admin/stock', label: '🏭 Stock' },
  { to: '/admin/products', label: '📋 Products' },
  { to: '/admin/categories', label: '🏷️ Categories' },
  { to: '/admin/brands', label: '🏢 Brands' },
  { to: '/admin/suppliers', label: '🤝 Suppliers' },
  { to: '/admin/retailers', label: '🏪 Retailers' },
  { to: '/admin/expenses', label: '💸 Expenses' },
  { to: '/admin/withdrawals', label: '🏦 Withdrawals', roles: ['admin'] },
  { to: '/admin/reports', label: '📈 Reports' },
  { to: '/admin/delivery-rates', label: '🚚 Delivery Rates', roles: ['admin'] },
  { to: '/admin/damages', label: '⚠️ Damages' },
  { to: '/admin/deliveries', label: '📬 Deliveries' },
  { to: '/admin/users', label: '👥 Users', roles: ['admin'] },
  { to: '/admin/assistant', label: '🤖 Assistant', roles: ['admin', 'manager'] },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex h-screen bg-gray-100">
      {/* Sidebar */}
      <aside className="w-64 bg-white shadow-lg overflow-y-auto flex-shrink-0">
        <div className="p-4 border-b">
          <h1 className="text-xl font-bold text-blue-600">Wube Beverage</h1>
          <p className="text-sm text-gray-500">{user?.full_name}</p>
          <p className="text-xs text-gray-400 capitalize">{user?.role}</p>
        </div>
        <nav className="p-2">
          {navItems
            .filter(item => !item.roles || item.roles.includes(user?.role))
            .map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded text-sm ${
                    isActive ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-50'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
        </nav>
        <div className="p-4 border-t">
          <button onClick={logout} className="w-full text-sm text-red-600 hover:text-red-800 py-2">
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto p-6">
        <Outlet />
      </main>
    </div>
  );
}
