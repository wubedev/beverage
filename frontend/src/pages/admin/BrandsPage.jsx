import { useState, useEffect } from 'react';
import { listBrands, createBrand, updateBrand, deleteBrand } from '../../services/api.service';

export default function BrandsPage() {
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => { const r = await listBrands(); if (r.success) setItems(r.data); };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const res = editId ? await updateBrand(editId, { name }) : await createBrand({ name });
    if (res.success) { load(); setName(''); setEditId(null); } else setError(res.message);
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Brands</h1>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      <form onSubmit={handleSubmit} className="flex gap-2 mb-4">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Brand name" required className="border rounded px-3 py-2 flex-1" />
        <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">{editId ? 'Update' : 'Add'}</button>
        {editId && <button type="button" onClick={() => { setEditId(null); setName(''); }} className="px-4 py-2 border rounded">Cancel</button>}
      </form>
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Name</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(i => (
          <tr key={i.brand_id} className="border-t"><td className="p-2">{i.name}</td>
          <td className="p-2 text-right"><button onClick={() => { setEditId(i.brand_id); setName(i.name); }} className="text-blue-600 text-xs mr-2">Edit</button><button onClick={async () => { if(confirm('Delete?')){ await deleteBrand(i.brand_id); load(); }}} className="text-red-600 text-xs">Delete</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
