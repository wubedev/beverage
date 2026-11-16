import { useState, useEffect } from 'react';
import { listPurchases, createPurchase, getPurchase, voidPurchase, listSuppliers, listProducts, createSupplierPayment, getSupplierDebt } from '../../services/api.service';
import { formatETB, formatDateTime, formatDate } from '../../utils/format';

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [supplierDebt, setSupplierDebt] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ supplier_id: '', items: [{ product_id: '', quantity: '', unit_cost: '', expiry_date: '' }], notes: '' });
  const [error, setError] = useState('');

  const load = async () => {
    const [pRes, sRes, prRes, dRes] = await Promise.all([listPurchases(), listSuppliers(), listProducts(), getSupplierDebt()]);
    if (pRes.success) setPurchases(pRes.data);
    if (sRes.success) setSuppliers(sRes.data);
    if (prRes.success) setProducts(prRes.data);
    if (dRes.success) setSupplierDebt(dRes.data);
  };
  useEffect(() => { load(); }, []);

  const addItem = () => setForm(f => ({ ...f, items: [...f.items, { product_id: '', quantity: '', unit_cost: '', expiry_date: '' }] }));
  const updateItem = (idx, field, value) => setForm(f => ({ ...f, items: f.items.map((item, i) => i === idx ? { ...item, [field]: value } : item) }));
  const removeItem = (idx) => setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = { supplier_id: parseInt(form.supplier_id), notes: form.notes || undefined,
      items: form.items.map(i => ({ product_id: parseInt(i.product_id), quantity: parseInt(i.quantity), unit_cost: parseFloat(i.unit_cost), expiry_date: i.expiry_date }))
    };
    const res = await createPurchase(data);
    if (res.success) { load(); setShowForm(false); setForm({ supplier_id: '', items: [{ product_id: '', quantity: '', unit_cost: '', expiry_date: '' }], notes: '' }); }
    else setError(res.message);
  };

  const handlePaySupplier = async (supplierId) => {
    const amount = prompt('Payment amount:'); if (!amount) return;
    const method = prompt('Method (cash/bank/mobile):', 'cash'); if (!method) return;
    const res = await createSupplierPayment({ supplier_id: supplierId, amount: parseFloat(amount), method });
    if (res.success) load(); else alert(res.message);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Purchases</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'New Purchase'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4">
          <select value={form.supplier_id} onChange={e => setForm({...form, supplier_id: e.target.value})} required className="border rounded px-3 py-2 mb-3 w-full">
            <option value="">Select supplier...</option>{suppliers.map(s => <option key={s.supplier_id} value={s.supplier_id}>{s.name}</option>)}
          </select>
          {form.items.map((item, idx) => (
            <div key={idx} className="flex gap-2 mb-2">
              <select value={item.product_id} onChange={e => updateItem(idx, 'product_id', e.target.value)} required className="border rounded px-2 py-1 flex-1">
                <option value="">Product...</option>{products.map(p => <option key={p.product_id} value={p.product_id}>{p.name} {p.size} ({p.container})</option>)}
              </select>
              <input type="number" value={item.quantity} onChange={e => updateItem(idx, 'quantity', e.target.value)} placeholder="Qty" required className="border rounded px-2 py-1 w-20" />
              <input type="number" step="0.01" value={item.unit_cost} onChange={e => updateItem(idx, 'unit_cost', e.target.value)} placeholder="Cost" required className="border rounded px-2 py-1 w-24" />
              <input type="date" value={item.expiry_date} onChange={e => updateItem(idx, 'expiry_date', e.target.value)} required className="border rounded px-2 py-1" />
              {form.items.length > 1 && <button type="button" onClick={() => removeItem(idx)} className="text-red-600">✕</button>}
            </div>
          ))}
          <button type="button" onClick={addItem} className="text-blue-600 text-sm mb-3">+ Add item</button>
          <input value={form.notes} onChange={e => setForm({...form, notes: e.target.value})} placeholder="Notes" className="border rounded px-3 py-2 w-full mb-3" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">Create Purchase</button>
        </form>
      )}
      {supplierDebt.length > 0 && (
        <div className="bg-white rounded shadow p-4 mb-4">
          <h2 className="font-bold mb-2">Supplier Debt</h2>
          <div className="flex flex-wrap gap-3">{supplierDebt.filter(d => Number(d.total_debt) > 0).map(d => (
            <div key={d.supplier_id} className="border rounded p-2 text-sm">
              <p className="font-medium">{d.supplier_name}</p><p className="text-red-600">{formatETB(d.total_debt)}</p>
              <button onClick={() => handlePaySupplier(d.supplier_id)} className="text-blue-600 text-xs mt-1">Pay</button>
            </div>
          ))}</div>
        </div>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">#</th><th className="p-2 text-left">Supplier</th><th className="p-2">Total</th><th className="p-2">Status</th><th className="p-2">Date</th><th className="p-2">By</th></tr></thead>
        <tbody>{purchases.map(p => (
          <tr key={p.purchase_id} className="border-t"><td className="p-2">{p.purchase_id}</td><td className="p-2">{p.supplier_name}</td><td className="p-2 text-right">{formatETB(p.total_cost)}</td>
          <td className="p-2 text-center"><span className={`px-2 py-0.5 rounded text-xs ${p.status === 'completed' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{p.status}</span></td>
          <td className="p-2 text-xs">{formatDateTime(p.created_at)}</td><td className="p-2 text-xs">{p.purchased_by_name}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
