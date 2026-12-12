import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PurchaseHistoryTable from '../../components/SupplierDetailPage/PurchaseHistoryTable';
import FinancialSummaryCard from '../../components/SupplierDetailPage/FinancialSummaryCard';
import PaymentMethodBreakdownCard from '../../components/SupplierDetailPage/PaymentMethodBreakdownCard';
import { getSupplierAnalytics } from '../../services/api.service';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { formatETB, formatDateTime } from '../../utils/format';

export default function SupplierDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    loadSupplierData();
  }, [id]);

  async function loadSupplierData() {
    try {
      setLoading(true);
      setError(null);
      const result = await getSupplierAnalytics(id);
      if (result.success) {
        setData(result.data);
      } else {
        setError(result.message || t('suppliers.loadFailed', 'Failed to load supplier data'));
      }
    } catch (err) {
      setError(err.message || t('suppliers.loadError', 'An error occurred while loading supplier data'));
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <AdminPageShell accent="#14b8a6">
        <PageHeader title={t('suppliers.analyticsTitle', 'Supplier Analytics')} subtitle={t('common.loadingDetails', 'Loading details...')} fallbackTo="/admin/suppliers" />
        <div className="flex items-center justify-center py-20 text-slate-400 text-sm">{t('suppliers.loadingData', 'Loading supplier data...')}</div>
      </AdminPageShell>
    );
  }

  if (error || !data) {
    return (
      <AdminPageShell accent="#14b8a6">
        <PageHeader title={t('suppliers.analyticsTitle', 'Supplier Analytics')} subtitle={t('suppliers.profileSubtitle', 'Supplier profile')} fallbackTo="/admin/suppliers" />
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {error || t('suppliers.noData', 'No data available for this supplier')}
        </div>
      </AdminPageShell>
    );
  }

  const { supplier, summary, purchases, payments } = data;

  return (
    <AdminPageShell accent="#14b8a6">
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader
          title={supplier.name}
          subtitle={`${supplier.phone || t('common.noPhone', 'No phone')}${supplier.categories?.length ? ` · ${supplier.categories.map(c => c.name || c).join(', ')}` : ''}`}
          fallbackTo="/admin/suppliers"
        />

        {/* Summary cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FinancialSummaryCard
            title={t('suppliers.totalPurchased', 'Total Purchased')}
            amount={summary.total_spent || 0}
          />
          <FinancialSummaryCard
            title={t('suppliers.totalPaid', 'Total Paid')}
            amount={summary.total_paid || 0}
            colorClass="text-green-400"
          />
          <FinancialSummaryCard
            title={t('suppliers.outstandingPayable', 'Outstanding Payable')}
            amount={summary.outstanding || 0}
            colorClass={Number(summary.outstanding) > 0 ? 'text-red-400' : 'text-green-400'}
          />
        </div>

        {/* Payment method breakdown */}
        <PaymentMethodBreakdownCard summary={summary} />

        {/* Purchase history table */}
        <PurchaseHistoryTable purchases={purchases} />

        {/* Payment history */}
        <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-6 shadow-xl shadow-black/20">
          <h3 className="text-base font-semibold text-white mb-4">{t('suppliers.paymentHistory', 'Payment History')}</h3>
          {payments && payments.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-900/60 border-b border-white/10">
                  <tr>
                    <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.date', 'Date')}</th>
                    <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('purchases.purchaseLabel', 'Purchase')}</th>
                    <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.amount', 'Amount')}</th>
                    <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.method', 'Method')}</th>
                    <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.reference', 'Reference')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment, idx) => (
                    <tr key={payment.payment_id || idx} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4 text-slate-300">{formatDateTime(payment.paid_at)}</td>
                      <td className="py-3 px-4 text-slate-400 font-mono text-xs">#{payment.purchase_id}</td>
                      <td className="py-3 px-4 text-white text-right font-medium tabular-nums">{formatETB(payment.amount)}</td>
                      <td className="py-3 px-4 text-slate-300 capitalize">{t(`pos.${payment.method}`, payment.method)}</td>
                      <td className="py-3 px-4 text-slate-400">{payment.reference || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-slate-400 text-sm">{t('suppliers.noPaymentHistory', 'No payment history available')}</p>
          )}
        </div>
      </div>
    </AdminPageShell>
  );
}
