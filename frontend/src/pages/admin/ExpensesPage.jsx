import { useState, useEffect } from 'react';
import { listExpenses, createExpense, deleteExpense } from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';

export default function ExpensesPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ description: '', amount: '', category: '', expense_date: '' });
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');

  const load = async () => { const r = await listExpenses(); if (r.success) setItems(r.data); };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const res = await createExpense({ ...form, amount: parseFloat(form.amount), expense_date: form.expense_date || undefined });
    if (res.success) { load(); setShowForm(false); setForm({ description: '', amount: '', category: '', expense_date: '' }); }
    else setError(res.message);
  };

  const total = items.reduce((s, i) => s + Number(i.amount), 0);

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Expenses</h1>
        <div className="flex items-center gap-4">
          <span className="text-lg font-bold text-red-600">Total: {formatETB(total)}</span>
          <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add Expense'}</button>
        </div>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <input value={form.description} onChange={e => setForm({...form, description: e.target.value})} placeholder="Description" required className="border rounded px-3 py-2" />
          <input type="number" step="0.01" value={form.amount} onChange={e => setForm({...form, amount: e.target.value})} placeholder="Amount" required className="border rounded px-3 py-2" />
          <input value={form.category} onChange={e => setForm({...form, category: e.target.value})} placeholder="Category (e.g. utilities)" required className="border rounded px-3 py-2" />
          <input type="date" value={form.expense_date} onChange={e => setForm({...form, expense_date: e.target.value})} className="border rounded px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">Save</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Description</th><th className="p-2">Category</th><th className="p-2">Amount</th><th className="p-2">Date</th><th className="p-2">By</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(i => (
          <tr key={i.expense_id} className="border-t"><td className="p-2">{i.description}</td><td className="p-2">{i.category}</td><td className="p-2 text-right">{formatETB(i.amount)}</td>
          <td className="p-2">{formatDate(i.expense_date)}</td><td className="p-2">{i.recorded_by_name}</td>
          <td className="p-2 text-right"><button onClick={async () => { if(confirm('Delete?')){ await deleteExpense(i.expense_id); load(); }}} className="text-red-600 text-xs">Delete</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
