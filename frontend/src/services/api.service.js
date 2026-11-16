import { getToken, API_URL } from '../utils/tokenUtils';

async function authFetch(url, options = {}) {
  const token = getToken();
  const res = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  return res.json();
}

// Catalogue
export const listCategories = () => authFetch('/catalogue/categories');
export const createCategory = (data) => authFetch('/catalogue/categories', { method: 'POST', body: JSON.stringify(data) });
export const updateCategory = (id, data) => authFetch(`/catalogue/categories/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteCategory = (id) => authFetch(`/catalogue/categories/${id}`, { method: 'DELETE' });

export const listBrands = () => authFetch('/catalogue/brands');
export const createBrand = (data) => authFetch('/catalogue/brands', { method: 'POST', body: JSON.stringify(data) });
export const updateBrand = (id, data) => authFetch(`/catalogue/brands/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteBrand = (id) => authFetch(`/catalogue/brands/${id}`, { method: 'DELETE' });

export const listProducts = (params = '') => authFetch(`/catalogue/products${params ? '?' + params : ''}`);
export const getProduct = (id) => authFetch(`/catalogue/products/${id}`);
export const createProduct = (data) => authFetch('/catalogue/products', { method: 'POST', body: JSON.stringify(data) });
export const updateProduct = (id, data) => authFetch(`/catalogue/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const getProductPriceHistory = (id) => authFetch(`/catalogue/products/${id}/price-history`);

export const listDeliveryRates = () => authFetch('/catalogue/delivery-rates');
export const createDeliveryRate = (data) => authFetch('/catalogue/delivery-rates', { method: 'POST', body: JSON.stringify(data) });
export const updateDeliveryRate = (id, data) => authFetch(`/catalogue/delivery-rates/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteDeliveryRate = (id) => authFetch(`/catalogue/delivery-rates/${id}`, { method: 'DELETE' });

// Suppliers
export const listSuppliers = () => authFetch('/suppliers');
export const getSupplier = (id) => authFetch(`/suppliers/${id}`);
export const createSupplier = (data) => authFetch('/suppliers', { method: 'POST', body: JSON.stringify(data) });
export const updateSupplier = (id, data) => authFetch(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

// Purchases
export const listPurchases = (params = '') => authFetch(`/purchases${params ? '?' + params : ''}`);
export const getPurchase = (id) => authFetch(`/purchases/${id}`);
export const createPurchase = (data) => authFetch('/purchases', { method: 'POST', body: JSON.stringify(data) });
export const voidPurchase = (id, data) => authFetch(`/purchases/${id}/void`, { method: 'POST', body: JSON.stringify(data) });
export const listSupplierPayments = () => authFetch('/purchases/supplier-payments/list');
export const createSupplierPayment = (data) => authFetch('/purchases/supplier-payments', { method: 'POST', body: JSON.stringify(data) });
export const getSupplierDebt = () => authFetch('/purchases/supplier-debt');
export const getPurchaseBalance = () => authFetch('/purchases/balance');

// Stock
export const getStockByProduct = () => authFetch('/stock/by-product');
export const getStockByBatch = (params = '') => authFetch(`/stock/by-batch${params ? '?' + params : ''}`);
export const getExpiringBatches = () => authFetch('/stock/expiring');
export const getLowStock = () => authFetch('/stock/low');
export const getStockMovements = (params = '') => authFetch(`/stock/movements${params ? '?' + params : ''}`);
export const listDamageReports = () => authFetch('/stock/damages');
export const createDamageReport = (data) => authFetch('/stock/damages', { method: 'POST', body: JSON.stringify(data) });
export const approveDamage = (id) => authFetch(`/stock/damages/${id}/approve`, { method: 'POST' });
export const rejectDamage = (id) => authFetch(`/stock/damages/${id}/reject`, { method: 'POST' });
export const listAlerts = () => authFetch('/stock/alerts');
export const markAlertRead = (id) => authFetch(`/stock/alerts/${id}/read`, { method: 'PUT' });

// Retailers
export const listRetailers = (params = '') => authFetch(`/retailers${params ? '?' + params : ''}`);
export const getRetailer = (id) => authFetch(`/retailers/${id}`);
export const createRetailer = (data) => authFetch('/retailers', { method: 'POST', body: JSON.stringify(data) });
export const updateRetailer = (id, data) => authFetch(`/retailers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const approveRetailer = (id, data) => authFetch(`/retailers/${id}/approve`, { method: 'POST', body: JSON.stringify(data) });
export const getRetailerDebt = () => authFetch('/retailers/debt');
export const getWalkIn = () => authFetch('/retailers/walk-in');

// Sales
export const getPosCatalog = () => authFetch('/sales/pos-catalog');
export const checkout = (data) => authFetch('/sales/checkout', { method: 'POST', body: JSON.stringify(data) });
export const listSales = (params = '') => authFetch(`/sales${params ? '?' + params : ''}`);
export const getSale = (id) => authFetch(`/sales/${id}`);
export const voidSale = (id, data) => authFetch(`/sales/${id}/void`, { method: 'POST', body: JSON.stringify(data) });
export const getSaleBalance = (params = '') => authFetch(`/sales/balance${params ? '?' + params : ''}`);

// Payments
export const listPayments = (params = '') => authFetch(`/payments${params ? '?' + params : ''}`);
export const createPayment = (data) => authFetch('/payments', { method: 'POST', body: JSON.stringify(data) });

// Expenses
export const listExpenses = (params = '') => authFetch(`/expenses${params ? '?' + params : ''}`);
export const createExpense = (data) => authFetch('/expenses', { method: 'POST', body: JSON.stringify(data) });
export const deleteExpense = (id) => authFetch(`/expenses/${id}`, { method: 'DELETE' });

// Withdrawals
export const listWithdrawals = () => authFetch('/withdrawals');
export const createWithdrawal = (data) => authFetch('/withdrawals', { method: 'POST', body: JSON.stringify(data) });

// Reports
export const getDashboardKpis = () => authFetch('/reports/dashboard');
export const getMonthlyPnl = (month = '') => authFetch(`/reports/monthly-pnl${month ? '?month=' + month : ''}`);
export const getCashFlow = (month = '') => authFetch(`/reports/cash-flow${month ? '?month=' + month : ''}`);
export const getBalanceSnapshot = () => authFetch('/reports/balance');
export const getDailySales = (limit = '') => authFetch(`/reports/daily-sales${limit ? '?limit=' + limit : ''}`);
export const getSalesByCategory = () => authFetch('/reports/sales-by-category');
export const getSaleProfit = () => authFetch('/reports/sale-profit');
export const getProductProfit = () => authFetch('/reports/product-profit');
export const getTopProducts = (n = 10) => authFetch(`/reports/top-products?n=${n}`);
export const getDebtors = () => authFetch('/reports/debtors');
export const getMonthlySnapshots = () => authFetch('/reports/snapshots');
export const closeMonth = (data) => authFetch('/reports/close-month', { method: 'POST', body: JSON.stringify(data) });
export const exportCsv = (report) => authFetch(`/reports/export/${report}`);

// Assistant
export const assistantChat = (message) => authFetch('/assistant/chat', { method: 'POST', body: JSON.stringify({ message }) });
export const assistantListTools = () => authFetch('/assistant/tools');
export const assistantRunTool = (tool, params = {}) => authFetch('/assistant/run', { method: 'POST', body: JSON.stringify({ tool, params }) });

// Online Store
export const getOnlineCatalog = () => authFetch('/online/catalog');
export const getCart = () => authFetch('/online/cart');
export const addToCart = (data) => authFetch('/online/cart', { method: 'POST', body: JSON.stringify(data) });
export const updateCartItem = (productId, data) => authFetch(`/online/cart/${productId}`, { method: 'PUT', body: JSON.stringify(data) });
export const clearCart = () => authFetch('/online/cart', { method: 'DELETE' });
export const placeOnlineOrder = (data) => authFetch('/online/orders', { method: 'POST', body: JSON.stringify(data) });
export const getMyOrders = () => authFetch('/online/orders');
export const createProductReview = (data) => authFetch('/online/reviews', { method: 'POST', body: JSON.stringify(data) });
export const getProductReviews = (productId) => authFetch(`/online/reviews/${productId}`);

// Chapa
export const chapaInitialize = (data) => authFetch('/chapa/initialize', { method: 'POST', body: JSON.stringify(data) });
export const chapaVerify = (txRef) => authFetch(`/chapa/verify/${txRef}`);
