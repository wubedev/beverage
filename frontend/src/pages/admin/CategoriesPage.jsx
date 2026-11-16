import { useState, useEffect } from 'react';
import { listCategories, createCategory, updateCategory, deleteCategory } from '../../services/api.service';

export default function CategoriesPage() {
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => { const r = await listCategories(); if (r.success) setItems(r.data); };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = { name, description: desc || undefined };
    const res = editId ? await updateCategory(editId, data) : await createCategory(data);
    if (res.success) { load(); setName(''); setDesc(''); setEditId(null); }
    else setError(res.message);
  };

  const handleEdit = (item) => { setEditId(item.category_id); setName(item.name); setDesc(item.description || ''); };
  const handleDelete = async (id) => { if (confirm('Delete?')) { await deleteCategory(id); load(); } };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Categories</h1>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      <form onSubmit={handleSubmit} className="flex gap-2 mb-4">
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Name" required className="border rounded px-3 py-2 flex-1" />
        <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="Description" className="border rounded px-3 py-2 flex-1" />
        <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">{editId ? 'Update' : 'Add'}</button>
        {editId && <button type="button" onClick={() => { setEditId(null); setName(''); setDesc(''); }} className="px-4 py-2 border rounded">Cancel</button>}
      </form>
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Name</th><th className="p-2 text-left">Description</th><th className="p-2"></th></tr></thead>
        <tbody>{items.map(i => (
          <tr key={i.category_id} className="border-t"><td className="p-2">{i.name}</td><td className="p-2 text-gray-500">{i.description || '-'}</td>
          <td className="p-2 text-right"><button onClick={() => handleEdit(i)} className="text-blue-600 text-xs mr-2">Edit</button><button onClick={() => handleDelete(i.category_id)} className="text-red-600 text-xs">Delete</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
