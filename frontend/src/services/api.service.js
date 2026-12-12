import { getToken, API_URL } from '../utils/tokenUtils';

export function handleAuthHttpStatus(status, data, hadToken = Boolean(getToken())) {
  if (typeof window === 'undefined') return;
  if (status === 401 && hadToken) {
    window.dispatchEvent(
      new CustomEvent('wube:unauthorized', {
        detail: { message: data?.message || 'Session expired. Please log in again.' },
      })
    );
  } else if (status === 403 && data?.code === 'PASSWORD_CHANGE_REQUIRED') {
    window.dispatchEvent(new CustomEvent('wube:password-change-required'));
  }
}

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
  const data = await res.json().catch(() => ({
    success: false,
    message: `Request failed with status ${res.status}`,
  }));
  handleAuthHttpStatus(res.status, data, Boolean(token));
  return data;
}

// Catalogue
export const listCategories = (params = '') => {
  if (!params) return authFetch('/catalogue/categories');
  if (typeof params === 'string') return authFetch(`/catalogue/categories?${params}`);
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  });
  const qs = q.toString();
  return authFetch(`/catalogue/categories${qs ? `?${qs}` : ''}`);
};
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

// Products CRUD (Phase / Products table)
export const getApiProducts = (params = '') => authFetch(`/products${params ? '?' + params : ''}`);
export const getApiProduct = (id) => authFetch(`/products/${id}`);
export const createApiProduct = (data) => authFetch('/products', { method: 'POST', body: JSON.stringify(data) });
export const updateApiProduct = (id, data) => authFetch(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteApiProduct = (id) => authFetch(`/products/${id}`, { method: 'DELETE' });

export const listDeliveryRates = (params = '') =>
  authFetch(`/catalogue/delivery-rates${params ? `?${params}` : ''}`);
export const createDeliveryRate = (data) => authFetch('/catalogue/delivery-rates', { method: 'POST', body: JSON.stringify(data) });
export const updateDeliveryRate = (id, data) => authFetch(`/catalogue/delivery-rates/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const createZoneDeliveryRate = (data) => authFetch('/catalogue/delivery-rates/zones', { method: 'POST', body: JSON.stringify(data) });
export const updateZoneDeliveryRate = (zone, data) => authFetch(`/catalogue/delivery-rates/zones/${encodeURIComponent(zone)}`, { method: 'PUT', body: JSON.stringify(data) });
export const deleteDeliveryRate = (id) => authFetch(`/catalogue/delivery-rates/${id}`, { method: 'DELETE' });

// Suppliers
export const listSuppliers = (q = '', includeSummary = false) => {
  const params = new URLSearchParams();
  if (q) params.append('q', q);
  if (includeSummary) params.append('include_summary', 'true');
  return authFetch(`/suppliers${params.toString() ? '?' + params.toString() : ''}`);
};
export const getSupplier = (id) => authFetch(`/suppliers/${id}`);
export const createSupplier = (data) => authFetch('/suppliers', { method: 'POST', body: JSON.stringify(data) });
export const updateSupplier = (id, data) => authFetch(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const getSupplierAnalytics = (id) => authFetch(`/suppliers/${id}/analytics`);
export const getSupplierByPhoneAnalytics = (phone) => authFetch(`/suppliers/by-phone/${encodeURIComponent(phone)}/analytics`);

// Purchases
export const listPurchases = (params = '') => authFetch(`/purchases${params ? '?' + params : ''}`);
export const listQuickPurchases = () => authFetch('/purchases/quick-list');
export const getPurchase = (id) => authFetch(`/purchases/${id}`);
export const createPurchase = (data) => authFetch('/purchases', { method: 'POST', body: JSON.stringify(data) });
export const voidPurchase = (id, data) => authFetch(`/purchases/${id}/void`, { method: 'POST', body: JSON.stringify(data) });
export const listSupplierPayments = () => authFetch('/purchases/supplier-payments/list');
export const createSupplierPayment = (data) => authFetch('/purchases/supplier-payments', { method: 'POST', body: JSON.stringify(data) });
export const getSupplierDebt = () => authFetch('/purchases/supplier-debt');
export const getPurchaseBalance = () => authFetch('/purchases/balance');
export const recordPurchasePayment = (id, data) => authFetch(`/purchases/${id}/payments`, { method: 'POST', body: JSON.stringify(data) });

// Stock
export const getStockKpis = () => authFetch('/stock/kpis');
export const getStockByProduct = () => authFetch('/stock/by-product');
export const getStockByBatch = (params = '') => authFetch(`/stock/by-batch${params ? '?' + params : ''}`);
export const getExpiringBatches = (days = 60) => authFetch(`/stock/expiring?days=${days}`);
export const getLowStock = () => authFetch('/stock/low');
export const getStockMovements = (params = '') => authFetch(`/stock/movements${params ? '?' + params : ''}`);
export const listDamageReports = (params = '') => {
  if (typeof params === 'string') {
    return authFetch(`/stock/damages${params ? '?' + params : ''}`);
  }
  const cleanParams = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '' && val !== 'undefined' && val !== 'null') {
      cleanParams.append(key, val);
    }
  });
  const q = cleanParams.toString();
  return authFetch(`/stock/damages${q ? '?' + q : ''}`);
};
export const getDamageSummary = () => authFetch('/stock/damages/summary');
export const createDamageReport = (data) => authFetch('/stock/damages', { method: 'POST', body: JSON.stringify(data) });
export const approveDamage = (id) => authFetch(`/stock/damages/${id}/approve`, { method: 'POST' });
export const rejectDamage = (id, data) => authFetch(`/stock/damages/${id}/reject`, { method: 'POST', body: JSON.stringify(data || {}) });
export const getPackagingConversions = () => authFetch('/stock/packaging-conversions');
export const updatePackagingConversion = (id, data) => authFetch(`/stock/packaging-conversions/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const listAlerts = (params = '') => authFetch(`/stock/alerts${params ? '?' + params : ''}`);
export const markAlertRead = (id) => authFetch(`/stock/alerts/${id}/read`, { method: 'PUT' });
export const getExpiryNotificationsStatus = () => authFetch('/stock/expiry-notifications');

// Retailers
export const listRetailers = (params = '') => authFetch(`/retailers${params ? '?' + params : ''}`);
export const getRetailerSummary = () => authFetch('/retailers/summary');
export const getRetailer = (id) => authFetch(`/retailers/${id}`);
export const getRetailerAnalytics = (id) => authFetch(`/retailers/${id}/analytics`);
export const getRetailerPaymentOverview = () => authFetch('/retailers/payment-overview');
export const createRetailer = (data) => authFetch('/retailers', { method: 'POST', body: JSON.stringify(data) });
export const updateRetailer = (id, data) => authFetch(`/retailers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const toggleRetailerStatus = (id) => authFetch(`/retailers/${id}/toggle-status`, { method: 'PATCH' });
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
export const recordSalePayment = (id, data) => authFetch(`/sales/${id}/payments`, { method: 'POST', body: JSON.stringify(data) });
export const recordQuickSalePayment = (id, data) => authFetch(`/sales/quick/${id}/payments`, { method: 'POST', body: JSON.stringify(data) });

// Payments
export const listPayments = (params = '') => authFetch(`/payments${params ? '?' + params : ''}`);
export const createPayment = (data) => authFetch('/payments', { method: 'POST', body: JSON.stringify(data) });

// Expenses
export const getExpenseSummary = () => authFetch('/expenses/summary');
export const listExpenses = (params = '') => authFetch(`/expenses${params ? '?' + params : ''}`);
export const createExpense = (data) => authFetch('/expenses', { method: 'POST', body: JSON.stringify(data) });
export const payExpense = (id, data) => authFetch(`/expenses/${id}/pay`, { method: 'POST', body: JSON.stringify(data) });
export const voidExpense = (id, data) => authFetch(`/expenses/${id}/void`, { method: 'POST', body: JSON.stringify(data) });

// Withdrawals
export const listWithdrawals = () => authFetch('/withdrawals');
export const createWithdrawal = (data) => authFetch('/withdrawals', { method: 'POST', body: JSON.stringify(data) });

// Reports
export const getDashboardSummary = (params = '') => authFetch(`/reports/dashboard-summary${params ? '?' + params : ''}`);
export const getOverviewAnalytics = (params = '') => authFetch(`/reports/overview${params ? '?' + params : ''}`);
export const getSalesAnalytics = (params = '') => authFetch(`/reports/sales-analytics${params ? '?' + params : ''}`);
export const getFinancialStatement = (params = '') => authFetch(`/reports/financial-statement${params ? '?' + params : ''}`);
export const getStockAnalytics = () => authFetch('/reports/stock-analytics');
export const getSupplierReportAnalytics = (params = '') => authFetch(`/reports/supplier-analytics${params ? '?' + params : ''}`);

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
export const exportCsv = async (report, params = '') => {
  const token = getToken();
  const res = await fetch(`${API_URL}/reports/export/${report}${params ? '?' + params : ''}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    const errJson = await res.json().catch(() => null);
    handleAuthHttpStatus(res.status, errJson, Boolean(token));
    throw new Error(errJson?.message || 'Failed to export CSV');
  }
  return res.text();
};

// Assistant
export const assistantChat = (message, history = []) =>
  authFetch('/assistant/chat', { method: 'POST', body: JSON.stringify({ message, history }) });
export const assistantListTools = () => authFetch('/assistant/tools');
export const assistantRunTool = (tool, params = {}) => authFetch('/assistant/run', { method: 'POST', body: JSON.stringify({ tool, params }) });

// Online Store
export const getOnlineCatalog = (params = '') => authFetch(`/online/catalog${params ? '?' + params : ''}`);
export const getCheckoutDeliveryRates = async () => {
  const res = await authFetch('/online/delivery-rates', { cache: 'no-store' });
  if (!res?.success && res?.code === 'NOT_FOUND') {
    return authFetch('/catalogue/delivery-rates?activeOnly=true', { cache: 'no-store' });
  }
  return res;
};
export const getCart = () => authFetch('/online/cart');
export const addToCart = (data) => authFetch('/online/cart', { method: 'POST', body: JSON.stringify(data) });
export const updateCartItem = (productId, data) => authFetch(`/online/cart/${productId}`, { method: 'PUT', body: JSON.stringify(data) });
export const clearCart = () => authFetch('/online/cart', { method: 'DELETE' });
export const getSavedAddresses = () => authFetch('/online/addresses');
export const placeOnlineOrder = (data) => authFetch('/online/orders', { method: 'POST', body: JSON.stringify(data) });
export const updateOrderDeliveryDetails = (id, data) =>
  authFetch(`/online/orders/${id}/delivery-details`, { method: 'PUT', body: JSON.stringify(data) });
export const getMyOrders = () => authFetch('/online/orders');
export const getOrderDetail = (id) => authFetch(`/online/orders/${id}`);
export const cancelOnlineOrder = (id) => authFetch(`/online/orders/${id}/cancel`, { method: 'POST' });
export const confirmOnlineOrderDelivery = (id) =>
  authFetch(`/online/orders/${id}/confirm-delivery`, { method: 'POST' });
export const submitReturnRequest = (id, data) =>
  authFetch(`/online/orders/${id}/returns`, { method: 'POST', body: JSON.stringify(data) });
export const listAdminOrderReturns = (params = '') =>
  authFetch(`/online/returns${params ? '?' + params : ''}`);
export const inspectAdminOrderReturn = (returnId, data) =>
  authFetch(`/online/returns/${returnId}/inspect`, { method: 'POST', body: JSON.stringify(data) });
export const listCompanyDrivers = () => authFetch('/online/drivers');
export const provisionCompanyDriver = (id, data) =>
  authFetch(`/online/drivers/${id}/provision`, { method: 'POST', body: JSON.stringify(data) });
export const correctOnlineOrder = (id, data) => authFetch(`/online/orders/${id}/correct`, { method: 'PUT', body: JSON.stringify(data) });
export const requestOrderCorrection = (id, data) => authFetch(`/online/orders/${id}/request-correction`, { method: 'POST', body: JSON.stringify(data) });
export const approveOrderCorrection = (id, data = {}) => authFetch(`/online/orders/${id}/approve-correction`, { method: 'POST', body: JSON.stringify(data) });
export const finalCancelOnlineOrder = (id, data) => authFetch(`/online/orders/${id}/final-cancel`, { method: 'POST', body: JSON.stringify(data) });
export const rejectAdminOnlineOrder = (id, data) => authFetch(`/online/orders/${id}/reject`, { method: 'POST', body: JSON.stringify(data) });
export const updateOrderRefundStatus = (id, data) => authFetch(`/online/orders/${id}/refund-status`, { method: 'PATCH', body: JSON.stringify(data) });
export const submitOrderRequest = (id, data) => authFetch(`/online/orders/${id}/requests`, { method: 'POST', body: JSON.stringify(data) });
export const listAdminOrderRequests = (params = '') => authFetch(`/online/requests${params ? '?' + params : ''}`);
export const approveAdminOrderRequest = (requestId, data) => authFetch(`/online/requests/${requestId}/approve`, { method: 'POST', body: JSON.stringify(data) });
export const rejectAdminOrderRequest = (requestId, data) => authFetch(`/online/requests/${requestId}/reject`, { method: 'POST', body: JSON.stringify(data) });
export const createProductReview = (data) => authFetch('/online/reviews', { method: 'POST', body: JSON.stringify(data) });
export const getProductReviews = (productId) => authFetch(`/online/reviews/${productId}`);
export const listDeliveries = (params = '') => authFetch(`/online/deliveries${params ? '?' + params : ''}`);
export const getDeliveryOrderDetail = (saleId) => authFetch(`/online/deliveries/order/${saleId}`);
export const assignDeliveryDriver = (id, target, bySale = false) => {
  const payload =
    typeof target === 'object' && target !== null
      ? { ...target, by_sale: bySale }
      : { driver_id: target, by_sale: bySale };
  return authFetch(`/online/deliveries/${id}/assign`, { method: 'PATCH', body: JSON.stringify(payload) });
};
export const updateDeliveryStatus = (id, data) =>
  authFetch(`/online/deliveries/${id}/status`, { method: 'PATCH', body: JSON.stringify(data) });
export const markDeliveryDelivered = (id) => authFetch(`/online/deliveries/${id}/delivered`, { method: 'POST' });

// Chapa v2 Hosted Checkout
export const chapaInitialize = (data) => authFetch('/chapa/initialize', { method: 'POST', body: JSON.stringify(data) });
export const chapaVerify = (txRef) => authFetch(`/chapa/verify/${encodeURIComponent(txRef)}`);
