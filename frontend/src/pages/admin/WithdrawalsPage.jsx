import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { listWithdrawals, createWithdrawal } from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';

export default function WithdrawalsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ amount: '', reason: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const r = await listWithdrawals();
    if (r.success) setItems(r.data);
  };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const res = await createWithdrawal({
      amount: parseFloat(form.amount),
      reason: form.reason || undefined,
    });
    if (res.success) {
      load();
      setShowForm(false);
      setForm({ amount: '', reason: '' });
    } else {
      setError(res.message);
    }
  };

  return (
    <AdminPageShell accent="#f59e0b">
      <PageHeader
        title={t('expenses.ownerWithdrawals', 'Owner Withdrawals')}
        subtitle={t('expenses.cashWithdrawals', 'Cash withdrawals')}
        fallbackTo="/admin"
        action={
          <button
            onClick={() => setShowForm(!showForm)}
            className={showForm
              ? "bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
              : "bg-red-500 hover:bg-red-600 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            }
          >
            {showForm ? t('common.cancel', 'Cancel') : t('expenses.newWithdrawal', 'New Withdrawal')}
          </button>
        }
      />

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-slate-900/60 border border-white/5 p-5 mb-6 flex flex-wrap items-center gap-3 shadow-xl shadow-black/20"
        >
          <input
            type="number"
            step="0.01"
            value={form.amount}
            onChange={e => setForm({ ...form, amount: e.target.value })}
            placeholder={`${t('expenses.amountEtb', 'Amount (ETB)')} *`}
            required
            className="flex-1 min-w-[200px] bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/30"
          />
          <input
            value={form.reason}
            onChange={e => setForm({ ...form, reason: e.target.value })}
            placeholder={t('expenses.reasonPurpose', 'Reason / Purpose')}
            className="flex-1 min-w-[240px] bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50 focus:ring-1 focus:ring-amber-500/30"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="bg-amber-500 hover:bg-amber-600 text-white keep-white font-medium px-4 py-2.5 rounded-lg text-sm transition min-h-[44px]"
            >
              {t('expenses.saveWithdrawal', 'Save Withdrawal')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setForm({ amount: '', reason: '' });
              }}
              className="bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-900/60 border-b border-white/10">
            <tr>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.amount', 'Amount')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.reason', 'Reason')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.date', 'Date')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.by', 'By')}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 px-4 text-center text-slate-400">
                  {t('expenses.noWithdrawals', 'No withdrawals found')}
                </td>
              </tr>
            ) : (
              items.map(i => (
                <tr key={i.withdrawal_id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="py-3 px-4 text-white font-medium text-right tabular-nums">{formatETB(i.amount)}</td>
                  <td className="py-3 px-4 text-slate-300">{i.reason || '—'}</td>
                  <td className="py-3 px-4 text-slate-300">{formatDate(i.withdrawal_date)}</td>
                  <td className="py-3 px-4 text-slate-300">{i.withdrawn_by_name}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminPageShell>
  );
}
