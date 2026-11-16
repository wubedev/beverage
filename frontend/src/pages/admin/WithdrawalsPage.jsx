import { useState, useEffect } from 'react';
import { listWithdrawals, createWithdrawal } from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';

export default function WithdrawalsPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ amount: '', reason: '', withdrawal_date: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');

  const load = async () => { const r = await listWithdrawals(); if (r.success) setItems(r.data); };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const res = await createWithdrawal({ amount: parseFloat(form.amount), reason: form.reason || undefined, withdrawal_date: form.withdrawal_date || undefined });
    if (res.success) { load(); setShowForm(false); setForm({ amount: '', reason: '', withdrawal_date: '' }); }
    else setError(res.message);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Owner Withdrawals</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'New Withdrawal'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 flex gap-3">
          <input type="number" step="0.01" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="Amount" required className="border rounded px-3 py-2 flex-1" />
          <input value={form.reason} onChange={e => setForm({...form, reason: e.target.value})} placeholder="Reason" className="border rounded px-3 py-2 flex-1" />
          <input type="date" value={form.withdrawal_date} onChange={e => setForm({...form, withdrawal_date: e.target.value})} className="border rounded px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">Save</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2">Amount</th><th className="p-2 text-left">Reason</th><th className="p-2">Date</th><th className="p-2">By</th></tr></thead>
        <tbody>{items.map(i => (
          <tr key={i.withdrawal_id} className="border-t"><td className="p-2 text-right">{formatETB(i.amount)}</td><td className="p-2">{i.reason || '-'}</td>
          <td className="p-2">{formatDate(i.withdrawal_date)}</td><td className="p-2">{i.withdrawn_by_name}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
