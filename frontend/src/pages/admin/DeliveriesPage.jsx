import { useState, useEffect } from 'react';
import * as api from '../../services/api.service';
import { formatDateTime } from '../../utils/format';

export default function DeliveriesPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = async () => { const res = await api.getDashboardKpis(); /* Use online deliveries endpoint */ setLoading(false); };

  useEffect(() => {
    fetch('/api/online/deliveries', { headers: { Authorization: `Bearer ${localStorage.getItem('wube_token')}` } })
      .then(r => r.json()).then(r => { if (r.success) setItems(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const assign = async (id) => {
    const driverId = prompt('Driver user ID:'); if (!driverId) return;
    const res = await fetch(`/api/online/deliveries/${id}/assign`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('wube_token')}` }, body: JSON.stringify({ driver_id: parseInt(driverId) }) });
    const data = await res.json();
    if (data.success) window.location.reload(); else alert(data.message);
  };

  const markDone = async (id) => {
    const res = await fetch(`/api/online/deliveries/${id}/delivered`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('wube_token')}` } });
    const data = await res.json();
    if (data.success) window.location.reload(); else alert(data.message);
  };

  if (loading) return <div className="text-center py-10">Loading...</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Deliveries</h1>
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2">#</th><th className="p-2">Sale</th><th className="p-2">Retailer</th><th className="p-2">Driver</th><th className="p-2">Status</th><th className="p-2">Date</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(d => (
          <tr key={d.delivery_id} className="border-t"><td className="p-2">{d.delivery_id}</td><td className="p-2">#{d.sale_id}</td><td className="p-2">{d.retailer_name}</td>
          <td className="p-2">{d.driver_name || '-'}</td>
          <td className="p-2"><span className={`px-2 py-0.5 rounded text-xs ${d.status === 'delivered' ? 'bg-green-100 text-green-700' : d.status === 'in_transit' ? 'bg-blue-100 text-blue-700' : 'bg-yellow-100 text-yellow-700'}`}>{d.status}</span></td>
          <td className="p-2 text-xs">{formatDateTime(d.created_at)}</td>
          <td className="p-2 text-right">
            {d.status === 'pending' && <button onClick={() => assign(d.delivery_id)} className="text-blue-600 text-xs mr-2">Assign</button>}
            {['assigned','in_transit'].includes(d.status) && <button onClick={() => markDone(d.delivery_id)} className="text-green-600 text-xs">Delivered</button>}
          </td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
