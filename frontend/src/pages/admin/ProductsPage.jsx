import { useState, useEffect } from 'react';
import { listProducts, createProduct, updateProduct, listCategories, listBrands, getProductPriceHistory } from '../../services/api.service';
import { formatETB, formatDateTime } from '../../utils/format';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [priceHistory, setPriceHistory] = useState(null);
  const [form, setForm] = useState({ category_id: '', brand_id: '', name: '', size: '', container: 'pet', unit_price: '', reorder_level: '10' });
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    const [pRes, cRes, bRes] = await Promise.all([listProducts(), listCategories(), listBrands()]);
    if (pRes.success) setProducts(pRes.data);
    if (cRes.success) setCategories(cRes.data);
    if (bRes.success) setBrands(bRes.data);
  };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = { ...form, category_id: parseInt(form.category_id), brand_id: parseInt(form.brand_id), unit_price: parseFloat(form.unit_price), reorder_level: parseInt(form.reorder_level) };
    const res = editId ? await updateProduct(editId, data) : await createProduct(data);
    if (res.success) { load(); setShowForm(false); setEditId(null); setForm({ category_id: '', brand_id: '', name: '', size: '', container: 'pet', unit_price: '', reorder_level: '10' }); }
    else setError(res.message);
  };

  const viewPriceHistory = async (id) => {
    const res = await getProductPriceHistory(id);
    if (res.success) setPriceHistory(res.data);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Products</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add Product'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <select value={form.category_id} onChange={e => setForm({...form, category_id: e.target.value})} required className="border rounded px-3 py-2">
            <option value="">Category...</option>{categories.map(c => <option key={c.category_id} value={c.category_id}>{c.name}</option>)}
          </select>
          <select value={form.brand_id} onChange={e => setForm({...form, brand_id: e.target.value})} required className="border rounded px-3 py-2">
            <option value="">Brand...</option>{brands.map(b => <option key={b.brand_id} value={b.brand_id}>{b.name}</option>)}
          </select>
          <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Name" required className="border rounded px-3 py-2" />
          <input value={form.size} onChange={e => setForm({...form, size: e.target.value})} placeholder="Size (e.g. 0.5L)" required className="border rounded px-3 py-2" />
          <select value={form.container} onChange={e => setForm({...form, container: e.target.value})} className="border rounded px-3 py-2">
            <option value="pet">PET</option><option value="glass">Glass</option>
          </select>
          <input type="number" step="0.01" value={form.unit_price} onChange={e => setForm({...form, unit_price: e.target.value})} placeholder="Price (ETB)" required className="border rounded px-3 py-2" />
          <input type="number" value={form.reorder_level} onChange={e => setForm({...form, reorder_level: e.target.value})} placeholder="Reorder level" className="border rounded px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">{editId ? 'Update' : 'Create'}</button>
        </form>
      )}
      {priceHistory && (
        <div className="bg-white rounded shadow p-4 mb-4">
          <div className="flex justify-between"><h2 className="font-bold">Price History</h2><button onClick={() => setPriceHistory(null)} className="text-gray-500">✕</button></div>
          <table className="w-full text-sm mt-2"><thead><tr><th className="p-1 text-left">Date</th><th className="p-1">Old</th><th className="p-1">New</th><th className="p-1">By</th></tr></thead>
          <tbody>{priceHistory.map(h => (<tr key={h.history_id} className="border-t"><td className="p-1">{formatDateTime(h.changed_at)}</td><td className="p-1 text-right">{formatETB(h.old_price)}</td><td className="p-1 text-right">{formatETB(h.new_price)}</td><td className="p-1">{h.changed_by_name}</td></tr>))}</tbody></table>
        </div>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Name</th><th className="p-2">Size</th><th className="p-2">Type</th><th className="p-2">Brand</th><th className="p-2">Category</th><th className="p-2">Price</th><th className="p-2">Reorder</th><th className="p-2">Active</th><th className="p-2"></th></tr></thead>
        <tbody>{products.map(p => (
          <tr key={p.product_id} className="border-t hover:bg-gray-50">
            <td className="p-2">{p.name}</td><td className="p-2 text-center">{p.size}</td><td className="p-2 text-center">{p.container}</td>
            <td className="p-2">{p.brand_name}</td><td className="p-2">{p.category_name}</td><td className="p-2 text-right">{formatETB(p.unit_price)}</td>
            <td className="p-2 text-center">{p.reorder_level}</td><td className="p-2 text-center">{p.is_active ? '✓' : '✗'}</td>
            <td className="p-2 text-right"><button onClick={() => viewPriceHistory(p.product_id)} className="text-blue-600 text-xs mr-2">History</button>
            <button onClick={() => { setEditId(p.product_id); setForm({ category_id: String(p.category_id), brand_id: String(p.brand_id), name: p.name, size: p.size, container: p.container, unit_price: String(p.unit_price), reorder_level: String(p.reorder_level) }); setShowForm(true); }} className="text-blue-600 text-xs">Edit</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
