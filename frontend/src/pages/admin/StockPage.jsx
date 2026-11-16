import { useState, useEffect } from 'react';
import { getStockByProduct, getStockByBatch, getExpiringBatches, getLowStock } from '../../services/api.service';
import { formatETB, formatDate } from '../../utils/format';

export default function StockPage() {
  const [tab, setTab] = useState('product');
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadTab = async (t) => {
    setLoading(true); setTab(t);
    let res;
    switch (t) {
      case 'product': res = await getStockByProduct(); break;
      case 'batch': res = await getStockByBatch(); break;
      case 'expiring': res = await getExpiringBatches(); break;
      case 'low': res = await getLowStock(); break;
    }
    if (res?.success) setData(res.data);
    setLoading(false);
  };

  useEffect(() => { loadTab('product'); }, []);

  const tabs = [{ key: 'product', label: 'By Product' }, { key: 'batch', label: 'By Batch' }, { key: 'expiring', label: 'Expiring' }, { key: 'low', label: 'Low Stock' }];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Stock</h1>
      <div className="flex gap-2 mb-4">{tabs.map(t => (
        <button key={t.key} onClick={() => loadTab(t.key)} className={`px-4 py-2 rounded ${tab === t.key ? 'bg-blue-600 text-white' : 'bg-white border'}`}>{t.label}</button>
      ))}</div>
      {loading ? <p>Loading...</p> : (
        <table className="w-full bg-white rounded shadow text-sm">
          <thead className="bg-gray-50">
            {tab === 'product' && <tr><th className="p-2 text-left">Product</th><th className="p-2">Size</th><th className="p-2">Type</th><th className="p-2">On Hand</th><th className="p-2">Value</th><th className="p-2">Reorder</th></tr>}
            {tab === 'batch' && <tr><th className="p-2 text-left">Product</th><th className="p-2">Batch</th><th className="p-2">Received</th><th className="p-2">On Hand</th><th className="p-2">Cost</th><th className="p-2">Expiry</th></tr>}
            {tab === 'expiring' && <tr><th className="p-2 text-left">Product</th><th className="p-2">Batch</th><th className="p-2">On Hand</th><th className="p-2">Expiry</th><th className="p-2">Days Left</th></tr>}
            {tab === 'low' && <tr><th className="p-2 text-left">Product</th><th className="p-2">On Hand</th><th className="p-2">Reorder Level</th></tr>}
          </thead>
          <tbody>{data.map((r, i) => (
            <tr key={i} className="border-t">
              {tab === 'product' && <><td className="p-2">{r.product_name}</td><td className="p-2 text-center">{r.size}</td><td className="p-2 text-center">{r.container}</td><td className="p-2 text-center">{r.total_on_hand}</td><td className="p-2 text-right">{formatETB(r.total_value)}</td><td className="p-2 text-center">{r.reorder_level}</td></>}
              {tab === 'batch' && <><td className="p-2">{r.product_name}</td><td className="p-2 text-center">#{r.batch_id}</td><td className="p-2 text-center">{r.quantity_received}</td><td className="p-2 text-center">{r.quantity_on_hand}</td><td className="p-2 text-right">{formatETB(r.unit_cost)}</td><td className="p-2 text-center">{formatDate(r.expiry_date)}</td></>}
              {tab === 'expiring' && <><td className="p-2">{r.product_name}</td><td className="p-2 text-center">#{r.batch_id}</td><td className="p-2 text-center">{r.quantity_on_hand}</td><td className="p-2 text-center">{formatDate(r.expiry_date)}</td><td className={`p-2 text-center font-bold ${r.days_until_expiry <= 0 ? 'text-red-600' : r.days_until_expiry <= 7 ? 'text-yellow-600' : 'text-green-600'}`}>{r.days_until_expiry}</td></>}
              {tab === 'low' && <><td className="p-2">{r.product_name} {r.size} ({r.container})</td><td className="p-2 text-center text-red-600 font-bold">{r.total_on_hand}</td><td className="p-2 text-center">{r.reorder_level}</td></>}
            </tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
