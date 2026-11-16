import { useState, useEffect } from 'react';
import { listDeliveryRates, createDeliveryRate, updateDeliveryRate, deleteDeliveryRate, listCategories } from '../../services/api.service';
import { formatETB } from '../../utils/format';

export default function DeliveryRatesPage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ category_id: '', zone: '', fee_per_order: '', fee_per_crate: '' });
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    const [rRes, cRes] = await Promise.all([listDeliveryRates(), listCategories()]);
    if (rRes.success) setItems(rRes.data);
    if (cRes.success) setCategories(cRes.data);
  };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = { ...form, category_id: parseInt(form.category_id), fee_per_order: parseFloat(form.fee_per_order), fee_per_crate: parseFloat(form.fee_per_crate) };
    const res = editId ? await updateDeliveryRate(editId, { zone: data.zone, fee_per_order: data.fee_per_order, fee_per_crate: data.fee_per_crate }) : await createDeliveryRate(data);
    if (res.success) { load(); setShowForm(false); setEditId(null); setForm({ category_id: '', zone: '', fee_per_order: '', fee_per_crate: '' }); }
    else setError(res.message);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Delivery Rates</h1>
        <button onClick={() => { setShowForm(!showForm); setEditId(null); }} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add Rate'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 flex gap-3">
          <select value={form.category_id} onChange={e => setForm({...form, category_id: e.target.value})} required className="border rounded px-3 py-2" disabled={!!editId}>
            <option value="">Category...</option>{categories.map(c => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
          </select>
          <input value={form.zone} onChange={e => setForm({...form, zone: e.target.value})} placeholder="Zone" required className="border rounded px-3 py-2 flex-1" />
          <input type="number" step="0.01" value={form.fee_per_order} onChange={e => setForm({...form, fee_per_order: e.target.value})} placeholder="Fee/order" required className="border rounded px-3 py-2 w-28" />
          <input type="number" step="0.01" value={form.fee_per_crate} onChange={e => setForm({...form, fee_per_crate: e.target.value})} placeholder="Fee/crate" required className="border rounded px-3 py-2 w-28" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">{editId ? 'Update' : 'Add'}</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Category</th><th className="p-2">Zone</th><th className="p-2">Fee/Order</th><th className="p-2">Fee/Crate</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(r => (
          <tr key={r.rate_id} className="border-t"><td className="p-2">{r.category_name}</td><td className="p-2">{r.zone}</td>
          <td className="p-2 text-right">{formatETB(r.fee_per_order)}</td><td className="p-2 text-right">{formatETB(r.fee_per_crate)}</td>
          <td className="p-2 text-right">
            <button onClick={() => { setEditId(r.rate_id); setForm({ category_id: String(r.category_id), zone: r.zone, fee_per_order: String(r.fee_per_order), fee_per_crate: String(r.fee_per_crate) }); setShowForm(true); }} className="text-blue-600 text-xs mr-2">Edit</button>
            <button onClick={async () => { if(confirm('Delete?')){ await deleteDeliveryRate(r.rate_id); load(); }}} className="text-red-600 text-xs">Delete</button>
          </td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
