import { useTranslation } from 'react-i18next';
import { formatETB } from '../../utils/format';

export default function PaymentMethodBreakdownCard({ summary }) {
  const { t } = useTranslation();
  const bankMobilePaid = Number(summary.total_paid_bank || 0) + Number(summary.total_paid_mobile || 0);

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-6 shadow-xl shadow-black/20">
      <h3 className="text-base font-semibold text-white mb-4">
        {t('suppliers.paymentMethodBreakdown', 'Payment Method Breakdown')}
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl bg-slate-800/50 border border-white/5 p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wider">{t('suppliers.cashPaid', 'Cash Paid')}</p>
          <p className="text-xl font-bold text-green-400 mt-1 tabular-nums">{formatETB(summary.total_paid_cash || 0)}</p>
        </div>
        <div className="rounded-xl bg-slate-800/50 border border-white/5 p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wider">{t('suppliers.bankMobilePaid', 'Bank / Mobile Paid')}</p>
          <p className="text-xl font-bold text-blue-400 mt-1 tabular-nums">{formatETB(bankMobilePaid)}</p>
        </div>
        <div className="rounded-xl bg-slate-800/50 border border-white/5 p-4">
          <p className="text-xs text-slate-400 uppercase tracking-wider">{t('suppliers.creditPayable', 'Credit / Payable')}</p>
          <p className="text-xl font-bold text-red-400 mt-1 tabular-nums">{formatETB(summary.outstanding || 0)}</p>
        </div>
      </div>
    </div>
  );
}
