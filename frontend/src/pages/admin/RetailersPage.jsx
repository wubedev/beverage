import { useState, useEffect } from 'react';
import { listRetailers, createRetailer, approveRetailer, getRetailerDebt } from '../../services/api.service';
import { formatETB } from '../../utils/format';

export default function RetailersPage() {
  const [items, setItems] = useState([]);
  const [debt, setDebt] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ business_name: '', phone: '', address: '', zone: '' });
  const [error, setError] = useState('');

  const load = async () => {
    const [rRes, dRes] = await Promise.all([listRetailers(), getRetailerDebt()]);
    if (rRes.success) setItems(rRes.data);
    if (dRes.success) setDebt(dRes.data);
  };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const res = await createRetailer(form);
    if (res.success) { load(); setShowForm(false); setForm({ business_name: '', phone: '', address: '', zone: '' }); }
    else setError(res.message);
  };

  const handleApprove = async (id) => {
    const limit = prompt('Credit limit (ETB):', '0'); if (limit === null) return;
    const res = await approveRetailer(id, { credit_limit: parseFloat(limit) });
    if (res.success) load(); else alert(res.message);
  };

  const getDebt = (id) => debt.find(d => d.retailer_id === id)?.total_debt || 0;

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Retailers</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add Retailer'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <input value={form.business_name} onChange={e => setForm({...form, business_name: e.target.value})} placeholder="Business name" required className="border rounded px-3 py-2" />
          <input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="Phone" required className="border rounded px-3 py-2" />
          <input value={form.address} onChange={e => setForm({...form, address: e.target.value})} placeholder="Address" className="border rounded px-3 py-2" />
          <input value={form.zone} onChange={e => setForm({...form, zone: e.target.value})} placeholder="Zone" className="border rounded px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">Create</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Business</th><th className="p-2">Phone</th><th className="p-2">Zone</th><th className="p-2">Approved</th><th className="p-2">Credit Limit</th><th className="p-2">Debt</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(r => (
          <tr key={r.retailer_id} className="border-t"><td className="p-2">{r.business_name}</td><td className="p-2">{r.phone}</td><td className="p-2">{r.zone || '-'}</td>
          <td className="p-2 text-center">{r.is_approved ? <span className="text-green-600">✓</span> : <span className="text-yellow-600">Pending</span>}</td>
          <td className="p-2 text-right">{formatETB(r.credit_limit)}</td><td className="p-2 text-right text-red-600">{formatETB(getDebt(r.retailer_id))}</td>
          <td className="p-2 text-right">{!r.is_approved && <button onClick={() => handleApprove(r.retailer_id)} className="text-blue-600 text-xs">Approve</button>}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
