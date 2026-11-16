import { useState, useEffect } from 'react';
import { listSales, getSale, voidSale } from '../../services/api.service';
import { formatETB, formatDateTime } from '../../utils/format';

export default function SalesPage() {
  const [sales, setSales] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const res = await listSales();
    if (res.success) setSales(res.data);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const viewSale = async (id) => {
    const res = await getSale(id);
    if (res.success) setSelected(res.data);
  };

  const handleVoid = async (id) => {
    const reason = prompt('Void reason:');
    if (!reason) return;
    const res = await voidSale(id, { reason });
    if (res.success) { load(); setSelected(null); }
    else alert(res.message);
  };

  if (loading) return <div className="text-center py-10">Loading...</div>;

  if (selected) return (
    <div>
      <button onClick={() => setSelected(null)} className="text-blue-600 mb-4">← Back</button>
      <h1 className="text-2xl font-bold mb-4">Sale #{selected.sale_id}</h1>
      <div className="bg-white rounded shadow p-4 mb-4">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div><span className="text-gray-500">Retailer:</span> {selected.retailer_name}</div>
          <div><span className="text-gray-500">Sold by:</span> {selected.sold_by_name}</div>
          <div><span className="text-gray-500">Status:</span> <span className={`font-medium ${selected.status === 'completed' ? 'text-green-600' : selected.status === 'voided' ? 'text-red-600' : 'text-yellow-600'}`}>{selected.status}</span></div>
          <div><span className="text-gray-500">Date:</span> {formatDateTime(selected.created_at)}</div>
          <div><span className="text-gray-500">Subtotal:</span> {formatETB(selected.subtotal)}</div>
          <div><span className="text-gray-500">Delivery Fee:</span> {formatETB(selected.delivery_fee)}</div>
          <div><span className="text-gray-500">Total:</span> <strong>{formatETB(selected.total)}</strong></div>
          <div><span className="text-gray-500">Delivery:</span> {selected.delivery_type}</div>
        </div>
        {selected.void_reason && <p className="text-red-600 mt-2">Void reason: {selected.void_reason}</p>}
      </div>
      <h2 className="font-bold mb-2">Items</h2>
      <table className="w-full bg-white rounded shadow text-sm mb-4">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Product</th><th className="p-2">Qty</th><th className="p-2">Price</th><th className="p-2">Total</th></tr></thead>
        <tbody>{selected.items?.map(i => (
          <tr key={i.item_id} className="border-t"><td className="p-2">{i.product_name} {i.size} ({i.container})</td><td className="p-2 text-center">{i.quantity}</td><td className="p-2 text-right">{formatETB(i.unit_price)}</td><td className="p-2 text-right">{formatETB(i.line_total)}</td></tr>
        ))}</tbody>
      </table>
      <h2 className="font-bold mb-2">Payments</h2>
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Date</th><th className="p-2">Amount</th><th className="p-2">Method</th><th className="p-2">Reference</th></tr></thead>
        <tbody>{selected.payments?.map(p => (
          <tr key={p.payment_id} className="border-t"><td className="p-2">{formatDateTime(p.created_at)}</td><td className="p-2 text-right">{formatETB(p.amount)}</td><td className="p-2 text-center">{p.method}</td><td className="p-2">{p.reference || '-'}</td></tr>
        ))}</tbody>
      </table>
      {selected.status === 'completed' && (
        <button onClick={() => handleVoid(selected.sale_id)} className="mt-4 bg-red-600 text-white px-4 py-2 rounded">Void Sale</button>
      )}
    </div>
  );

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Sales</h1>
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50">
          <tr><th className="p-2 text-left">#</th><th className="p-2 text-left">Retailer</th><th className="p-2">Total</th><th className="p-2">Paid</th><th className="p-2">Balance</th><th className="p-2">Status</th><th className="p-2">Date</th><th className="p-2"></th></tr>
        </thead>
        <tbody>
          {sales.map(s => (
            <tr key={s.sale_id} className="border-t hover:bg-gray-50">
              <td className="p-2">{s.sale_id}</td>
              <td className="p-2">{s.retailer_name}</td>
              <td className="p-2 text-right">{formatETB(s.total)}</td>
              <td className="p-2 text-right">{formatETB(s.total_paid)}</td>
              <td className="p-2 text-right">{formatETB(s.balance)}</td>
              <td className="p-2 text-center"><span className={`px-2 py-0.5 rounded text-xs ${s.status === 'completed' ? 'bg-green-100 text-green-700' : s.status === 'voided' ? 'bg-red-100 text-red-700' : 'bg-yellow-100 text-yellow-700'}`}>{s.status}</span></td>
              <td className="p-2 text-xs">{formatDateTime(s.created_at)}</td>
              <td className="p-2"><button onClick={() => viewSale(s.sale_id)} className="text-blue-600 text-xs">View</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
