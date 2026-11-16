import { useState, useEffect } from 'react';
import { listSuppliers, createSupplier, updateSupplier, listCategories } from '../../services/api.service';

export default function SuppliersPage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '', email: '', address: '', category_ids: [] });
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    const [sRes, cRes] = await Promise.all([listSuppliers(), listCategories()]);
    if (sRes.success) setItems(sRes.data);
    if (cRes.success) setCategories(cRes.data);
  };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = { ...form, category_ids: form.category_ids.length > 0 ? form.category_ids : undefined };
    const res = editId ? await updateSupplier(editId, data) : await createSupplier(data);
    if (res.success) { load(); setShowForm(false); setEditId(null); setForm({ name: '', phone: '', email: '', address: '', category_ids: [] }); }
    else setError(res.message);
  };

  const toggleCategory = (catId) => {
    setForm(f => ({ ...f, category_ids: f.category_ids.includes(catId) ? f.category_ids.filter(id => id !== catId) : [...f.category_ids, catId] }));
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Suppliers</h1>
        <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add Supplier'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="Name" required className="border rounded px-3 py-2" />
          <input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="Phone" className="border rounded px-3 py-2" />
          <input value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="Email" className="border rounded px-3 py-2" />
          <input value={form.address} onChange={e => setForm({...form, address: e.target.value})} placeholder="Address" className="border rounded px-3 py-2" />
          <div className="col-span-2"><p className="text-sm mb-1">Categories:</p>
            <div className="flex flex-wrap gap-2">{categories.map(c => (
              <label key={c.category_id} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.category_ids.includes(c.category_id)} onChange={() => toggleCategory(c.category_id)} />{c.name}</label>
            ))}</div></div>
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">{editId ? 'Update' : 'Create'}</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Name</th><th className="p-2">Phone</th><th className="p-2">Email</th><th className="p-2">Categories</th><th className="p-2">Active</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(i => (
          <tr key={i.supplier_id} className="border-t"><td className="p-2">{i.name}</td><td className="p-2">{i.phone || '-'}</td><td className="p-2">{i.email || '-'}</td>
          <td className="p-2">{i.categories?.map(c => c.name).join(', ') || '-'}</td><td className="p-2 text-center">{i.is_active ? '✓' : '✗'}</td>
          <td className="p-2 text-right"><button onClick={() => { setEditId(i.supplier_id); setForm({ name: i.name, phone: i.phone || '', email: i.email || '', address: i.address || '', category_ids: i.categories?.map(c => c.category_id) || [] }); setShowForm(true); }} className="text-blue-600 text-xs">Edit</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
