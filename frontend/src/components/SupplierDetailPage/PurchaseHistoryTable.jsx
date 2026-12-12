import { useTranslation } from 'react-i18next';
import { formatETB, formatDate } from '../../utils/format';

export default function PurchaseHistoryTable({ purchases }) {
  const { t } = useTranslation();

  if (!purchases || purchases.length === 0) {
    return (
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-6 shadow-xl shadow-black/20">
        <h3 className="text-base font-semibold text-white mb-2">{t('suppliers.purchaseHistory', 'Purchase History')}</h3>
        <p className="text-slate-400 text-sm">{t('suppliers.noPurchasesForSupplier', 'No purchases found for this supplier.')}</p>
      </div>
    );
  }

  const getStatusBadge = (status) => {
    switch (status) {
      case 'paid':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-green-500/15 text-green-400 border border-green-500/20">{t('sales.paid', 'Paid')}</span>;
      case 'partial':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-yellow-500/15 text-yellow-400 border border-yellow-500/20">{t('sales.partial', 'Partial')}</span>;
      case 'unpaid':
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-red-500/15 text-red-400 border border-red-500/20">{t('sales.unpaid', 'Unpaid')}</span>;
      default:
        return <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-500/15 text-slate-300">{status}</span>;
    }
  };

  const renderProducts = (items) => {
    if (!items || items.length === 0) return '—';

    const displayItems = items.slice(0, 3);
    const remaining = items.length - 3;

    return (
      <div className="text-xs space-y-1">
        {displayItems.map((item, idx) => (
          <div key={idx}>
            <span className="font-medium text-white">{item.product_name}</span>
            {item.size && <span className="text-slate-400"> {item.size}</span>}
            <span className="text-slate-400"> × {item.quantity} {item.purchase_unit || t('common.crate', 'Crate')}</span>
          </div>
        ))}
        {remaining > 0 && (
          <div className="text-slate-500 italic">{t('suppliers.plusMoreCount', '+ {{count}} more', { count: remaining })}</div>
        )}
      </div>
    );
  };

  const getMethodLabel = (method) => {
    if (!method) return <span className="text-slate-500">—</span>;
    switch (method) {
      case 'cash':
        return t('pos.cash', 'Cash');
      case 'bank':
        return t('pos.bank', 'Bank Transfer');
      case 'mobile':
        return t('pos.mobile', 'Mobile Money');
      default:
        return method;
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-6 shadow-xl shadow-black/20">
      <h3 className="text-base font-semibold text-white mb-4">{t('suppliers.purchaseHistory', 'Purchase History')}</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-900/60 border-b border-white/10">
            <tr>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">#</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.date', 'Date')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('suppliers.productsPurchased', 'Products Purchased')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.total', 'Total')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('sales.paid', 'Paid')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.balance', 'Balance')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.method', 'Method')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('common.status', 'Status')}</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((purchase) => (
              <tr key={purchase.purchase_id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                <td className="py-3 px-4 text-slate-400 font-mono text-xs">#{purchase.purchase_id}</td>
                <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{formatDate(purchase.date)}</td>
                <td className="py-3 px-4 text-slate-300">{renderProducts(purchase.items)}</td>
                <td className="py-3 px-4 text-white text-right font-medium tabular-nums">{formatETB(purchase.total)}</td>
                <td className="py-3 px-4 text-slate-300 text-right tabular-nums">{formatETB(purchase.amount_paid)}</td>
                <td className="py-3 px-4 text-right tabular-nums">
                  <span className={purchase.balance > 0 ? 'text-red-400 font-semibold' : 'text-green-400'}>
                    {formatETB(purchase.balance)}
                  </span>
                </td>
                <td className="py-3 px-4 text-slate-300">{getMethodLabel(purchase.payment_method)}</td>
                <td className="py-3 px-4 text-center">{getStatusBadge(purchase.payment_status)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
