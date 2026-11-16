import { useState, useEffect } from 'react';
import { listDamageReports, createDamageReport, approveDamage, rejectDamage, getStockByBatch } from '../../services/api.service';
import { formatETB, formatDateTime } from '../../utils/format';

export default function DamagesPage() {
  const [items, setItems] = useState([]);
  const [batches, setBatches] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ batch_id: '', product_id: '', quantity: '', reason: '' });
  const [error, setError] = useState('');

  const load = async () => {
    const [dRes, bRes] = await Promise.all([listDamageReports(), getStockByBatch()]);
    if (dRes.success) setItems(dRes.data);
    if (bRes.success) setBatches(bRes.data.filter(b => b.quantity_on_hand > 0));
  };
  useEffect(() => { load(); }, []);

  const handleBatchSelect = (batchId) => {
    const batch = batches.find(b => b.batch_id === parseInt(batchId));
    setForm(f => ({ ...f, batch_id: batchId, product_id: batch ? String(batch.product_id) : '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const res = await createDamageReport({ batch_id: parseInt(form.batch_id), product_id: parseInt(form.product_id), quantity: parseInt(form.quantity), reason: form.reason });
    if (res.success) { load(); setShowForm(false); setForm({ batch_id: '', product_id: '', quantity: '', reason: '' }); }
    else setError(res.message);
  };

  const handleApprove = async (id) => { const res = await approveDamage(id); if (res.success) load(); else alert(res.message); };
  const handleReject = async (id) => { const res = await rejectDamage(id); if (res.success) load(); else alert(res.message); };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Damage Reports</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Report Damage'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <select value={form.batch_id} onChange={e => handleBatchSelect(e.target.value)} required className="border rounded px-3 py-2 col-span-2">
            <option value="">Select batch...</option>
            {batches.map(b => <option key={b.batch_id} value={b.batch_id}>#{b.batch_id} - {b.product_name} {b.size} ({b.quantity_on_hand} on hand)</option>)}
          </select>
          <input type="number" value={form.quantity} onChange={e => setForm({...form, quantity: e.target.value})} placeholder="Quantity" required className="border rounded px-3 py-2" />
          <input value={form.reason} onChange={e => setForm({...form, reason: e.target.value})} placeholder="Reason" required className="border rounded px-3 py-2" />
          <button type="submit" className="bg-red-600 text-white px-4 py-2 rounded">Submit Report</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Product</th><th className="p-2">Batch</th><th className="p-2">Qty</th><th className="p-2">Value</th><th className="p-2">Reason</th><th className="p-2">Status</th><th className="p-2">Reported</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(d => (
          <tr key={d.damage_id} className="border-t">
            <td className="p-2">{d.product_name} {d.size}</td><td className="p-2 text-center">#{d.batch_id}</td><td className="p-2 text-center">{d.quantity}</td>
            <td className="p-2 text-right">{formatETB(d.damage_value)}</td><td className="p-2">{d.reason}</td>
            <td className="p-2 text-center"><span className={`px-2 py-0.5 rounded text-xs ${d.status === 'approved' ? 'bg-green-100 text-green-700' : d.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>{d.status}</span></td>
            <td className="p-2 text-xs">{d.reported_by_name} · {formatDateTime(d.created_at)}</td>
            <td className="p-2 text-right">{d.status === 'pending' && (<>
              <button onClick={() => handleApprove(d.damage_id)} className="text-green-600 text-xs mr-2">Approve</button>
              <button onClick={() => handleReject(d.damage_id)} className="text-red-600 text-xs">Reject</button>
            </>)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
