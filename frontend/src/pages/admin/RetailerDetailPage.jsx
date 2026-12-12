import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  getRetailerAnalytics,
  updateRetailer,
  approveRetailer,
  toggleRetailerStatus,
  recordSalePayment,
  recordQuickSalePayment,
  getSale
} from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import ModalPortal from '../../components/common/ModalPortal';
import { useAuth } from '../../context/AuthContext';

export default function RetailerDetailPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canEditDetails = ['admin', 'manager'].includes(user?.role);
  const { id } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [activeTab, setActiveTab] = useState('sales');

  // Modals state
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({ business_name: '', phone: '', address: '', zone: '' });

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ sale_key: '', sale_id: '', sale_type: 'sale', amount: '', method: 'cash', reference: '' });
  const [selectedSaleDetail, setSelectedSaleDetail] = useState(null);

  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await getRetailerAnalytics(id);
      if (res.success) {
        setData(res.data);
        setEditForm({
          business_name: res.data.retailer.business_name || '',
          phone: res.data.retailer.phone || '',
          address: res.data.retailer.address || '',
          zone: res.data.retailer.zone || '',
        });
        setCreditLimitInput(String(res.data.retailer.credit_limit || 0));
      } else {
        setError(res.message || t('retailers.loadProfileFailed', 'Failed to load retailer profile'));
      }
    } catch {
      setError(t('retailers.networkProfileError', 'Network error loading retailer profile'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const handleToggleStatus = async () => {
    const confirmMsg = data.retailer.is_active
      ? t('retailers.confirmSuspendGeneric', 'Are you sure you want to suspend this customer?')
      : t('retailers.confirmActivateGeneric', 'Are you sure you want to activate this customer?');
    if (!window.confirm(confirmMsg)) return;
    try {
      const res = await toggleRetailerStatus(id);
      if (res.success) {
        setSuccess(
          res.data.is_active
            ? t('retailers.customerNowActive', 'Customer is now Active')
            : t('retailers.customerNowSuspended', 'Customer is now Suspended')
        );
        loadData();
      } else {
        setError(res.message || t('retailers.statusUpdateFailed', 'Status update failed'));
      }
    } catch {
      setError(t('retailers.statusUpdateError', 'Failed to update status'));
    }
  };

  const handleApproveCredit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const limit = parseFloat(creditLimitInput) || 0;
      const res = await approveRetailer(id, { credit_limit: limit });
      if (res.success) {
        setSuccess(t('retailers.creditLimitUpdatedMsg', 'Credit limit updated to {{limit}}', { limit: formatETB(limit) }));
        setShowCreditModal(false);
        loadData();
      } else {
        setError(res.message || t('retailers.creditApprovalUpdateFailed', 'Failed to update credit approval'));
      }
    } catch {
      setError(t('retailers.creditUpdateError', 'Error updating credit'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateInfo = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await updateRetailer(id, editForm);
      if (res.success) {
        setSuccess(t('retailers.infoUpdatedSuccess', 'Retailer information updated'));
        setShowEditModal(false);
        loadData();
      } else {
        setError(res.message || t('retailers.updateFailed', 'Update failed'));
      }
    } catch {
      setError(t('retailers.errorUpdatingInfo', 'Error updating information'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentForm.sale_id) {
      setError(t('retailers.selectOpenSaleRequired', 'Please select an open sale to apply payment'));
      return;
    }
    const amt = parseFloat(paymentForm.amount);
    if (!amt || amt <= 0) {
      setError(t('expenses.paymentPositiveError', 'Payment amount must be greater than 0'));
      return;
    }
    const selectedSale = openSales.find(s => `${s.sale_type}:${s.sale_id}` === paymentForm.sale_key);
    if (selectedSale && amt > Number(selectedSale.balance) + 0.001) {
      setError(t('retailers.paymentExceedsBalance', 'Payment amount ({{amount}}) cannot exceed remaining balance ({{balance}})', {
        amount: formatETB(amt),
        balance: formatETB(selectedSale.balance)
      }));
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const payload = {
        amount: amt,
        method: paymentForm.method,
        reference: paymentForm.reference || undefined,
      };
      const res = paymentForm.sale_type === 'quick_sale'
        ? await recordQuickSalePayment(paymentForm.sale_id, payload)
        : await recordSalePayment(paymentForm.sale_id, payload);
      if (res.success) {
        setSuccess(t('retailers.paymentRecordedSuccess', 'Payment of {{amount}} recorded successfully!', { amount: formatETB(amt) }));
        setShowPaymentModal(false);
        setPaymentForm({ sale_key: '', sale_id: '', sale_type: 'sale', amount: '', method: 'cash', reference: '' });
        loadData();
      } else {
        setError(res.message || t('retailers.paymentRecordFailed', 'Payment recording failed'));
      }
    } catch {
      setError(t('retailers.networkRecordPayment', 'Network error recording payment'));
    } finally {
      setSubmitting(false);
    }
  };

  const openSaleDetail = async (saleId) => {
    try {
      const res = await getSale(saleId);
      if (res.success) {
        setSelectedSaleDetail(res.data);
      }
    } catch {
      alert(t('retailers.loadSaleDetailsFailed', 'Could not load sale details'));
    }
  };

  if (loading) {
    return (
      <AdminPageShell accent="#a855f7">
        <PageHeader title={t('retailers.profileTitle', 'Retailer Profile')} subtitle={t('retailers.loadingAnalytics', 'Loading customer analytics...')} fallbackTo="/admin/retailers" />
        <div className="py-20 text-center text-slate-400 text-sm">{t('retailers.loadingProfile', 'Loading retailer profile...')}</div>
      </AdminPageShell>
    );
  }

  if (!data) {
    return (
      <AdminPageShell accent="#a855f7">
        <PageHeader title={t('retailers.notFoundTitle', 'Retailer Not Found')} fallbackTo="/admin/retailers" />
        <div className="p-6 text-red-400 bg-red-500/10 rounded-xl border border-red-500/20">
          {error || t('retailers.notFoundMsg', 'Retailer not found.')}
        </div>
      </AdminPageShell>
    );
  }

  const translateStanding = (standing) => {
    if (standing === 'Fully Settled') return t('retailers.fullySettled', 'Fully Settled');
    if (standing === 'Partially Settled') return t('retailers.partiallySettled', 'Partially Settled');
    if (standing === 'Unpaid Credit') return t('retailers.unpaidCredit', 'Unpaid Credit');
    if (standing === 'No Orders') return t('retailers.noOrders', 'No Orders');
    return standing;
  };

  const { retailer, summary, sales, payments } = data;
  const openSales = sales.filter(s => s.payment_status !== 'paid' && s.payment_status !== 'void' && Number(s.balance) > 0);

  return (
    <AdminPageShell accent="#a855f7">
      <PageHeader
        title={retailer.business_name}
        subtitle={`${t('retailers.retailerNumberPhone', 'Retailer #{{id}} · Phone: {{phone}}', { id: retailer.retailer_id, phone: retailer.phone })}`}
        fallbackTo="/admin/retailers"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canEditDetails && (
              <button
                onClick={() => setShowEditModal(true)}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition"
              >
                {t('retailers.editDetails', 'Edit Details')}
              </button>
            )}
            {isAdmin && (
              <>
                <button
                  onClick={() => setShowCreditModal(true)}
                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 transition"
                >
                  {retailer.is_approved ? t('retailers.creditLimit', 'Credit Limit') : t('retailers.authorizeCredit', 'Authorize Credit')}
                </button>
                <button
                  onClick={handleToggleStatus}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border transition ${
                    retailer.is_active
                      ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/20'
                      : 'bg-green-500/10 hover:bg-green-500/20 text-green-400 border-green-500/20'
                  }`}
                >
                  {retailer.is_active ? t('retailers.suspendAccount', 'Suspend Account') : t('retailers.activateAccount', 'Activate Account')}
                </button>
              </>
            )}
            {openSales.length > 0 && (
              <button
                onClick={() => {
                  const first = openSales[0];
                  setPaymentForm({
                    sale_key: `${first.sale_type || 'sale'}:${first.sale_id}`,
                    sale_id: String(first.sale_id),
                    sale_type: first.sale_type || 'sale',
                    amount: String(first.balance),
                    method: 'cash',
                    reference: '',
                  });
                  setShowPaymentModal(true);
                }}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-green-500 hover:bg-green-600 text-white keep-white shadow-lg shadow-green-500/20 transition"
              >
                + {t('sales.recordPayment', 'Record Payment')}
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-sm mb-4">
          {success}
        </div>
      )}

      {/* Customer Status Banner */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-5 mb-6 backdrop-blur-sm shadow-xl shadow-black/20">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                retailer.is_active
                  ? 'bg-green-500/15 text-green-400 border-green-500/30'
                  : 'bg-red-500/15 text-red-400 border-red-500/30'
              }`}>
                {retailer.is_active ? `● ${t('retailers.activeForTrading', 'Active for Trading')}` : `✕ ${t('retailers.suspended', 'Suspended')}`}
              </span>

              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                retailer.is_approved
                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                  : 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30'
              }`}>
                {retailer.is_approved ? t('retailers.creditAuthorizedBadge', 'Credit Authorized') : t('retailers.cashPurchasesOnlyBadge', 'Cash Purchases Only')}
              </span>

              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                retailer.standing === 'Fully Settled'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : retailer.standing === 'Partially Settled'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : retailer.standing === 'Unpaid Credit'
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                  : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
              }`}>
                {t('retailers.standingLabel', 'Standing')}: {translateStanding(retailer.standing)}
              </span>
            </div>
            <p className="text-xs text-slate-400 pt-1">
              {t('common.address', 'Address')}: <span className="text-slate-200">{retailer.address || t('common.notSpecified', 'Not specified')}</span> · {t('retailers.zone', 'Zone')}: <span className="text-slate-200">{retailer.zone || t('common.none', 'None')}</span> · {t('retailers.memberSince', 'Member Since')}: <span className="text-slate-200">{formatDate(retailer.created_at)}</span>
            </p>
          </div>

          {retailer.is_approved && (
            <div className="text-right">
              <p className="text-xs text-slate-400">{t('retailers.approvedBy', 'Approved by')} <span className="text-slate-200 font-medium">{retailer.approved_by_name || t('common.admin', 'Admin')}</span></p>
              <p className="text-xs text-slate-500">{retailer.approved_at ? formatDate(retailer.approved_at) : ''}</p>
            </div>
          )}
        </div>
      </div>

      {/* 5 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.totalPurchases', 'Total Purchases')}</p>
          <p className="text-2xl font-bold text-white mt-1 tabular-nums">{formatETB(summary.total_sales_amount)}</p>
          <p className="text-xs text-slate-400 mt-1">{summary.total_sales_count} {t('retailers.totalSalesShort', 'total sales')}</p>
        </div>

        <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('suppliers.totalPaid', 'Total Paid')}</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">{formatETB(summary.total_paid)}</p>
          <p className="text-xs text-slate-400 mt-1">{summary.total_payments_count} {t('retailers.paymentsRecordedShort', 'payments recorded')}</p>
        </div>

        <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.outstandingDebt', 'Outstanding Debt')}</p>
          <p className={`text-2xl font-bold mt-1 tabular-nums ${summary.outstanding_balance > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
            {formatETB(summary.outstanding_balance)}
          </p>
          <p className="text-xs text-slate-400 mt-1">{openSales.length} {t('retailers.openUnpaidPartial', 'open unpaid/partial')}</p>
        </div>

        <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.availableCredit', 'Available Credit')}</p>
          <p className="text-2xl font-bold text-purple-400 mt-1 tabular-nums">{formatETB(summary.available_credit)}</p>
          <p className="text-xs text-slate-400 mt-1">{t('retailers.limitLabel', 'Limit')}: {formatETB(summary.credit_limit)}</p>
        </div>

        <div className="bg-slate-900/70 border border-white/5 rounded-2xl p-4 shadow-lg shadow-black/20 col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('retailers.salesBreakdown', 'Sales Breakdown')}</p>
          <div className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-emerald-400">{t('retailers.fullyPaid', 'Fully Paid')}</span>
              <span className="font-bold text-white tabular-nums">{summary.fully_paid_sales_count ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-amber-400">{t('retailers.partiallyPaid', 'Partially Paid')}</span>
              <span className="font-bold text-white tabular-nums">{summary.partially_paid_sales_count ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-400">{t('sales.unpaid', 'Unpaid')}</span>
              <span className="font-bold text-white tabular-nums">{summary.unpaid_sales_count ?? 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10 mb-4 gap-6">
        <button
          onClick={() => setActiveTab('sales')}
          className={`pb-3 text-sm font-semibold transition border-b-2 ${
            activeTab === 'sales'
              ? 'text-purple-400 border-purple-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          {t('retailers.salesHistoryCount', 'Sales History ({{count}})', { count: sales.length })}
        </button>
        <button
          onClick={() => setActiveTab('payments')}
          className={`pb-3 text-sm font-semibold transition border-b-2 ${
            activeTab === 'payments'
              ? 'text-purple-400 border-purple-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          {t('retailers.paymentLedgerCount', 'Payment Ledger ({{count}})', { count: payments.length })}
        </button>
      </div>

      {/* Tab 1: Sales History */}
      {activeTab === 'sales' && (
        <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">{t('sales.saleId', 'Sale ID')}</th>
                <th className="py-3 px-4">{t('common.date', 'Date')}</th>
                <th className="py-3 px-4">{t('common.delivery', 'Delivery')}</th>
                <th className="py-3 px-4 text-center">{t('common.items', 'Items')}</th>
                <th className="py-3 px-4 text-right">{t('common.total', 'Total')}</th>
                <th className="py-3 px-4 text-right">{t('sales.paid', 'Paid')}</th>
                <th className="py-3 px-4 text-right">{t('common.balance', 'Balance')}</th>
                <th className="py-3 px-4 text-center">{t('sales.paymentStatus', 'Payment Status')}</th>
                <th className="py-3 px-4 text-right">{t('common.actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    {t('retailers.noSalesForRetailer', 'No sales recorded for this retailer.')}
                  </td>
                </tr>
              ) : (
                sales.map(s => {
                  const bal = Number(s.balance || 0);
                  const isQuick = s.sale_type === 'quick_sale';
                  const rowKey = `${s.sale_type || 'sale'}:${s.sale_id}`;
                  return (
                    <tr key={rowKey} className="hover:bg-white/5 transition">
                      <td className="py-3 px-4 font-mono font-bold text-white">
                        {s.reference || `#${s.sale_id}`}
                        {isQuick && (
                          <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            {t('sales.quickBadge', 'Quick')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-xs">{formatDate(s.created_at)}</td>
                      <td className="py-3 px-4 text-slate-300 capitalize text-xs">
                        {s.delivery_type === 'owner_delivery'
                          ? `${t('common.delivery', 'Delivery')} (${s.delivery_zone || t('retailers.zone', 'zone')})`
                          : t('common.pickup', 'Pickup')}
                      </td>
                      <td className="py-3 px-4 text-center text-slate-300" title={s.product_summary || ''}>
                        {s.items_count}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-white tabular-nums">{formatETB(s.total)}</td>
                      <td className="py-3 px-4 text-right text-emerald-400 tabular-nums">{formatETB(s.amount_paid)}</td>
                      <td className={`py-3 px-4 text-right font-semibold tabular-nums ${bal > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                        {formatETB(bal)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${
                          s.payment_status === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : s.payment_status === 'partial'
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                            : s.payment_status === 'void'
                            ? 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                            : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        }`}>
                          {t(`sales.${s.payment_status}`, s.payment_status)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {!isQuick && (
                          <button
                            onClick={() => openSaleDetail(s.sale_id)}
                            className="text-xs font-medium text-purple-400 hover:text-purple-300"
                          >
                            {t('retailers.viewItems', 'View Items')}
                          </button>
                        )}
                        {bal > 0 && s.status !== 'void' && (
                          <button
                            onClick={() => {
                              setPaymentForm({
                                sale_key: rowKey,
                                sale_id: String(s.sale_id),
                                sale_type: s.sale_type || 'sale',
                                amount: String(bal),
                                method: 'cash',
                                reference: '',
                              });
                              setShowPaymentModal(true);
                            }}
                            className="text-xs font-medium text-green-400 hover:text-green-300"
                          >
                            {t('common.pay', 'Pay')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 2: Payment Ledger */}
      {activeTab === 'payments' && (
        <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">{t('retailers.paymentId', 'Payment ID')}</th>
                <th className="py-3 px-4">{t('common.date', 'Date')}</th>
                <th className="py-3 px-4">{t('retailers.saleRef', 'Sale Ref')}</th>
                <th className="py-3 px-4 text-right">{t('common.amount', 'Amount')}</th>
                <th className="py-3 px-4">{t('common.method', 'Method')}</th>
                <th className="py-3 px-4">{t('common.reference', 'Reference')}</th>
                <th className="py-3 px-4">{t('retailers.receivedBy', 'Received By')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    {t('retailers.noPaymentTransactions', 'No payment transactions recorded.')}
                  </td>
                </tr>
              ) : (
                payments.map(p => (
                  <tr key={p.payment_id} className="hover:bg-white/5 transition">
                    <td className="py-3 px-4 font-mono font-medium text-slate-300">#{p.payment_id}</td>
                    <td className="py-3 px-4 text-slate-400 text-xs">{formatDate(p.created_at)}</td>
                    <td className="py-3 px-4 font-mono text-purple-400">
                      {p.sale_ref || (p.sale_id ? `${t('sales.salePrefix', 'Sale')} #${p.sale_id}` : '—')}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-emerald-400 tabular-nums">
                      {formatETB(p.amount)}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-300">{t(`pos.${p.method}`, p.method)}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-400">{p.reference || '—'}</td>
                    <td className="py-3 px-4 text-slate-300 text-xs">{p.received_by_name || t('common.staff', 'Staff')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Authorize / Adjust Credit */}
      {showCreditModal && (
        <ModalPortal onClose={() => !submitting && setShowCreditModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white mb-2">
              {retailer.is_approved ? t('retailers.adjustCreditLimit', 'Adjust Credit Limit') : t('retailers.authorizeCreditTrading', 'Authorize Credit Trading')}
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {t('retailers.authorizeCreditHint', 'Authorized retailers may purchase on credit up to the specified limit. Current outstanding debt is {{debt}}.', { debt: formatETB(summary.outstanding_balance) })}
            </p>
            <form onSubmit={handleApproveCredit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.creditLimitEtb', 'Credit Limit (ETB)')}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={creditLimitInput}
                  onChange={e => setCreditLimitInput(e.target.value)}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white tabular-nums text-sm focus:outline-none focus:border-purple-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreditModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-purple-500 hover:bg-purple-600 text-white keep-white transition"
                >
                  {submitting ? t('common.saving', 'Saving...') : t('retailers.authorizeLimit', 'Authorize Limit')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Edit Retailer Details */}
      {showEditModal && (
        <ModalPortal onClose={() => !submitting && setShowEditModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white mb-4">{t('retailers.editCustomerDetails', 'Edit Customer Details')}</h3>
            <form onSubmit={handleUpdateInfo} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.businessName', 'Business Name')}</label>
                <input
                  type="text"
                  required
                  value={editForm.business_name}
                  onChange={e => setEditForm({ ...editForm, business_name: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.phone', 'Phone')}</label>
                <input
                  type="text"
                  required
                  value={editForm.phone}
                  onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.address', 'Address')}</label>
                <input
                  type="text"
                  value={editForm.address}
                  onChange={e => setEditForm({ ...editForm, address: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.zone', 'Zone')}</label>
                <input
                  type="text"
                  value={editForm.zone}
                  onChange={e => setEditForm({ ...editForm, zone: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-purple-500 hover:bg-purple-600 text-white keep-white transition"
                >
                  {submitting ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal: Record Payment Against Open Sale */}
      {showPaymentModal && (
        <ModalPortal onClose={() => !submitting && setShowPaymentModal(false)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-white mb-2">{t('retailers.recordSettlementTitle', 'Record Settlement Payment')}</h3>
            <p className="text-xs text-slate-400 mb-4">
              {t('retailers.recordSettlementHint', 'Apply customer payment against an open sale credit balance.')}
            </p>
            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.selectOpenSale', 'Select Open Sale')}</label>
                <select
                  value={paymentForm.sale_key}
                  onChange={e => {
                    const selected = openSales.find(s => `${s.sale_type || 'sale'}:${s.sale_id}` === e.target.value);
                    setPaymentForm({
                      ...paymentForm,
                      sale_key: e.target.value,
                      sale_id: selected ? String(selected.sale_id) : '',
                      sale_type: selected?.sale_type || 'sale',
                      amount: selected ? String(selected.balance) : '',
                    });
                  }}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                >
                  {openSales.map(s => {
                    const key = `${s.sale_type || 'sale'}:${s.sale_id}`;
                    return (
                      <option key={key} value={key}>
                        {s.reference || `${t('sales.salePrefix', 'Sale')} #${s.sale_id}`} — {t('common.total', 'Total')}: {formatETB(s.total)} ({t('retailers.openBalanceShort', 'Open Balance')}: {formatETB(s.balance)})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('expenses.paymentAmountEtb', 'Payment Amount (ETB)')}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={paymentForm.amount}
                  onChange={e => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white tabular-nums text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">{t('common.method', 'Method')}</label>
                <select
                  value={paymentForm.method}
                  onChange={e => setPaymentForm({ ...paymentForm, method: e.target.value })}
                  className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                >
                  <option value="cash">{t('pos.cash', 'Cash')}</option>
                  <option value="bank">{t('pos.bank', 'Bank Transfer')}</option>
                  <option value="mobile">{t('pos.mobile', 'Mobile Money')}</option>
                </select>
              </div>

              {(paymentForm.method === 'bank' || paymentForm.method === 'mobile') && (
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">{t('retailers.referenceTxId', 'Reference / Tx ID')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. TXN987654"
                    value={paymentForm.reference}
                    onChange={e => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                    className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-green-500 hover:bg-green-600 text-white keep-white transition"
                >
                  {submitting ? t('common.recording', 'Recording...') : t('sales.recordPayment', 'Record Payment')}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* Modal: View Sale Line Items */}
      {selectedSaleDetail && (
        <ModalPortal onClose={() => setSelectedSaleDetail(null)}>
          <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-lg w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-white">
                {t('retailers.saleReceiptItemsTitle', 'Sale #{{id}} Receipt Items', { id: selectedSaleDetail.sale_id })}
              </h3>
              <button
                onClick={() => setSelectedSaleDetail(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="divide-y divide-white/5 max-h-72 overflow-y-auto mb-4">
              {selectedSaleDetail.items.map(item => (
                <div key={item.item_id} className="py-2.5 flex justify-between items-center text-sm">
                  <div>
                    <p className="font-medium text-white">{item.product_name} {item.size || ''}</p>
                    <p className="text-xs text-slate-400">
                      {item.quantity} {item.sale_unit || t('common.units', 'units')} @ {formatETB(item.unit_price)}
                    </p>
                  </div>
                  <p className="font-semibold text-white tabular-nums">{formatETB(item.line_total)}</p>
                </div>
              ))}
            </div>

            <div className="border-t border-white/10 pt-3 space-y-1 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>{t('common.subtotal', 'Subtotal')}:</span>
                <span className="tabular-nums">{formatETB(selectedSaleDetail.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>{t('common.deliveryFee', 'Delivery Fee')}:</span>
                <span className="tabular-nums">{formatETB(selectedSaleDetail.delivery_fee)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-white pt-1 border-t border-white/5">
                <span>{t('common.total', 'Total')}:</span>
                <span className="tabular-nums">{formatETB(selectedSaleDetail.total)}</span>
              </div>
              <div className="flex justify-between text-emerald-400">
                <span>{t('sales.paid', 'Paid')}:</span>
                <span className="tabular-nums">{formatETB(selectedSaleDetail.amount_paid)}</span>
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <button
                onClick={() => setSelectedSaleDetail(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                {t('common.close', 'Close')}
              </button>
            </div>
          </div>
        </ModalPortal>
      )}
    </AdminPageShell>
  );
}
