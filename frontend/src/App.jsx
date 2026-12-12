import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PreferencesProvider } from './context/PreferencesContext';
import MainLayout from './components/layout/MainLayout';
import AdminLayout from './components/layout/AdminLayout';
import PrivateRoute from './components/PrivateRoute';
import RouteFallback from './components/common/RouteSkeletons';
import {
  loadHomePage,
  loadProductsPage,
  loadAboutPage,
  loadContactPage,
  loadLoginPage,
  loadRegisterPage,
  loadCartPage,
  loadCheckoutPage,
  loadOrdersPage,
} from './utils/navigationPrefetch';
const HomePage = lazy(loadHomePage);
const PublicProductsPage = lazy(loadProductsPage);
const Login = lazy(loadLoginPage);
const Register = lazy(loadRegisterPage);
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/VerifyEmailPage'));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage'));
import Unauthorized from './pages/Unauthorized';
import Err from './pages/Err';

const AboutPage = lazy(loadAboutPage);
const ContactPage = lazy(loadContactPage);

// Admin pages (code-split by route so public & storefront visitors only load what they use)
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const POSPage = lazy(() => import('./pages/admin/POSPage'));
const SalesPage = lazy(() => import('./pages/admin/SalesPage'));
const ProductsPage = lazy(() => import('./pages/admin/ProductsPage'));
const AddProductPage = lazy(() => import('./pages/admin/AddProductPage'));
const SuppliersPage = lazy(() => import('./pages/admin/SuppliersPage'));
const SupplierDetailPage = lazy(() => import('./pages/admin/SupplierDetailPage'));
const PurchasesPage = lazy(() => import('./pages/admin/PurchasesPage'));
const StockPage = lazy(() => import('./pages/admin/StockPage'));
const RetailersPage = lazy(() => import('./pages/admin/RetailersPage'));
const RetailerDetailPage = lazy(() => import('./pages/admin/RetailerDetailPage'));
const ExpensesPage = lazy(() => import('./pages/admin/ExpensesPage'));
const WithdrawalsPage = lazy(() => import('./pages/admin/WithdrawalsPage'));
const ReportsPage = lazy(() => import('./pages/admin/ReportsPage'));
const DeliveryRatesPage = lazy(() => import('./pages/admin/DeliveryRatesPage'));
const DamagesPage = lazy(() => import('./pages/admin/DamagesPage'));
const DeliveriesPage = lazy(() => import('./pages/admin/DeliveriesPage'));
const DriverDashboardPage = lazy(() => import('./pages/driver/DriverDashboardPage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const AssistantPage = lazy(() => import('./pages/admin/AssistantPage'));

// Customer pages
const CartPage = lazy(loadCartPage);
const CheckoutPage = lazy(loadCheckoutPage);
const OrdersPage = lazy(loadOrdersPage);

function AdminIndexRoute() {
  const { user } = useAuth();
  if (user?.role === 'driver') return <Navigate to="/driver/dashboard" replace />;
  return (
    <PrivateRoute roles={['admin', 'manager', 'staff']}>
      <DashboardPage />
    </PrivateRoute>
  );
}

function App() {
  return (
    <AuthProvider>
      <PreferencesProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
          {/* Public pages with layout */}
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<PublicProductsPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/unauthorized" element={<Unauthorized />} />

            {/* Legacy /store redirects to unified /products shopping page */}
            <Route path="/store" element={<Navigate to="/products" replace />} />
            <Route
              path="/cart"
              element={
                <PrivateRoute roles={['admin', 'manager', 'staff', 'retailer', 'driver']}>
                  <CartPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/checkout"
              element={
                <PrivateRoute roles={['admin', 'manager', 'staff', 'retailer', 'driver']}>
                  <CheckoutPage />
                </PrivateRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <PrivateRoute roles={['admin', 'manager', 'staff', 'retailer', 'driver']}>
                  <OrdersPage />
                </PrivateRoute>
              }
            />
          </Route>

          {/* Auth pages (no layout) */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route
            path="/change-password"
            element={
              <PrivateRoute allowMustChangePassword>
                <ChangePasswordPage />
              </PrivateRoute>
            }
          />

          {/* Admin & Operations Portal — wrapped in AdminLayout + per-route role guards */}
          <Route
            path="/admin"
            element={
              <PrivateRoute roles={['admin', 'manager', 'staff', 'driver']}>
                <AdminLayout />
              </PrivateRoute>
            }
          >
            <Route index element={<AdminIndexRoute />} />
            <Route path="pos" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><POSPage /></PrivateRoute>} />
            <Route path="sales" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><SalesPage /></PrivateRoute>} />
            <Route path="products" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><ProductsPage /></PrivateRoute>} />
            <Route path="products/new" element={<PrivateRoute roles={['admin', 'manager']}><AddProductPage /></PrivateRoute>} />
            <Route path="products/:id/edit" element={<PrivateRoute roles={['admin', 'manager']}><AddProductPage isEdit /></PrivateRoute>} />
            <Route path="suppliers" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><SuppliersPage /></PrivateRoute>} />
            <Route path="suppliers/:id" element={<PrivateRoute roles={['admin', 'manager']}><SupplierDetailPage /></PrivateRoute>} />
            <Route path="purchases" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><PurchasesPage /></PrivateRoute>} />
            <Route path="stock" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><StockPage /></PrivateRoute>} />
            <Route path="retailers" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><RetailersPage /></PrivateRoute>} />
            <Route path="retailers/:id" element={<PrivateRoute roles={['admin', 'manager']}><RetailerDetailPage /></PrivateRoute>} />
            <Route path="expenses" element={<PrivateRoute roles={['admin', 'manager']}><ExpensesPage /></PrivateRoute>} />
            <Route path="withdrawals" element={<PrivateRoute roles={['admin']}><WithdrawalsPage /></PrivateRoute>} />
            <Route path="reports" element={<PrivateRoute roles={['admin', 'manager']}><ReportsPage /></PrivateRoute>} />
            <Route path="delivery-rates" element={<PrivateRoute roles={['admin']}><DeliveryRatesPage /></PrivateRoute>} />
            <Route path="damages" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><DamagesPage /></PrivateRoute>} />
            <Route path="deliveries" element={<PrivateRoute roles={['admin', 'manager', 'staff']}><DeliveriesPage /></PrivateRoute>} />
            <Route path="users" element={<PrivateRoute roles={['admin']}><UsersPage /></PrivateRoute>} />
            <Route
              path="assistant"
              element={
                <PrivateRoute roles={['admin', 'manager', 'staff']}>
                  <AssistantPage />
                </PrivateRoute>
              }
            />
          </Route>

          {/* Driver Portal — mobile-first own assigned deliveries only */}
          <Route
            path="/driver/dashboard"
            element={
              <PrivateRoute roles={['driver']}>
                <AdminLayout />
              </PrivateRoute>
            }
          >
            <Route index element={<DriverDashboardPage />} />
          </Route>

          {/* 404 */}
          <Route path="*" element={<Err />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      </PreferencesProvider>
    </AuthProvider>
  );
}

export default App;
