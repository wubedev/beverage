import { useTranslation } from 'react-i18next';
import { formatETB } from '../../utils/format';

export default function FinancialSummaryCard({ title, amount, colorClass = 'text-white' }) {
  const { t } = useTranslation();

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-6 shadow-xl shadow-black/20">
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{title}</h3>
      <p className={`text-2xl font-bold mt-2 tabular-nums ${colorClass}`}>
        {formatETB(amount, t('common.currency', 'ETB'))}
      </p>
    </div>
  );
}
