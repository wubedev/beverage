import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import MainLayout from './components/layout/MainLayout';
import AdminLayout from './components/layout/AdminLayout';
import PrivateRoute from './components/PrivateRoute';
import HomePage from './pages/HomePage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import Login from './pages/Login';
import Register from './pages/Register';
import Unauthorized from './pages/Unauthorized';
import Err from './pages/Err';

// Admin pages
import DashboardPage from './pages/admin/DashboardPage';
import POSPage from './pages/admin/POSPage';
import SalesPage from './pages/admin/SalesPage';
import CategoriesPage from './pages/admin/CategoriesPage';
import BrandsPage from './pages/admin/BrandsPage';
import ProductsPage from './pages/admin/ProductsPage';
import SuppliersPage from './pages/admin/SuppliersPage';
import PurchasesPage from './pages/admin/PurchasesPage';
import StockPage from './pages/admin/StockPage';
import RetailersPage from './pages/admin/RetailersPage';
import ExpensesPage from './pages/admin/ExpensesPage';
import WithdrawalsPage from './pages/admin/WithdrawalsPage';
import ReportsPage from './pages/admin/ReportsPage';
import DeliveryRatesPage from './pages/admin/DeliveryRatesPage';
import DamagesPage from './pages/admin/DamagesPage';
import DeliveriesPage from './pages/admin/DeliveriesPage';
import UsersPage from './pages/admin/UsersPage';
import AssistantPage from './pages/admin/AssistantPage';

// Customer pages
import StorePage from './pages/customer/StorePage';
import CartPage from './pages/customer/CartPage';
import CheckoutPage from './pages/customer/CheckoutPage';
import OrdersPage from './pages/customer/OrdersPage';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public pages with layout */}
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/unauthorized" element={<Unauthorized />} />

            {/* Customer Store Pages */}
            <Route
              path="/store"
              element={
                <PrivateRoute roles={['retailer', 'admin', 'manager']}>
                  <StorePage />
                </PrivateRoute>
              }
            />
            <Route
              path="/cart"
              element={
                <PrivateRoute roles={['retailer', 'admin', 'manager']}>
                  <CartPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/checkout"
              element={
                <PrivateRoute roles={['retailer', 'admin', 'manager']}>
                  <CheckoutPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <PrivateRoute roles={['retailer', 'admin', 'manager']}>
                  <OrdersPage />
                </PrivateRoute>
              }
            />
          </Route>

          {/* Auth pages (no layout) */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* Admin routes — wrapped in AdminLayout + role guard */}
          <Route
            path="/admin"
            element={
              <PrivateRoute roles={['admin', 'manager', 'staff']}>
                <AdminLayout />
              </PrivateRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="pos" element={<POSPage />} />
            <Route path="sales" element={<SalesPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="brands" element={<BrandsPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="suppliers" element={<SuppliersPage />} />
            <Route path="purchases" element={<PurchasesPage />} />
            <Route path="stock" element={<StockPage />} />
            <Route path="retailers" element={<RetailersPage />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route path="withdrawals" element={<WithdrawalsPage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="delivery-rates" element={<DeliveryRatesPage />} />
            <Route path="damages" element={<DamagesPage />} />
            <Route path="deliveries" element={<DeliveriesPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="assistant" element={<AssistantPage />} />
          </Route>

          {/* 404 */}
          <Route path="*" element={<Err />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
