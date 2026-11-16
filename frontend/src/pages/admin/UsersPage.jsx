import { useState, useEffect } from 'react';
import { getUsersApi, createUserApi, updateUserApi } from '../../services/auth.service';

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ username: '', email: '', password: '', full_name: '', role: 'staff', phone: '' });
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const load = async () => { const r = await getUsersApi(); if (r.success) setUsers(r.data); };
  useEffect(() => { load(); }, []);

  const handleSubmit = async (e) => {
    e.preventDefault(); setError('');
    const data = editId ? {} : { ...form };
    if (editId) { if (form.full_name) data.full_name = form.full_name; if (form.role) data.role = form.role; if (form.is_active !== undefined) data.is_active = form.is_active; }
    const res = editId ? await updateUserApi(editId, data) : await createUserApi(data);
    if (res.success) { load(); setShowForm(false); setEditId(null); setForm({ username: '', email: '', password: '', full_name: '', role: 'staff', phone: '' }); }
    else setError(res.message);
  };

  const toggleActive = async (user) => {
    const res = await updateUserApi(user.user_id, { is_active: !user.is_active });
    if (res.success) load(); else alert(res.message);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Users</h1>
        <button onClick={() => { setShowForm(!showForm); setEditId(null); }} className="bg-blue-600 text-white px-4 py-2 rounded">{showForm ? 'Cancel' : 'Add User'}</button>
      </div>
      {error && <div className="bg-red-50 text-red-700 p-2 rounded mb-2">{error}</div>}
      {showForm && !editId && (
        <form onSubmit={handleSubmit} className="bg-white rounded shadow p-4 mb-4 grid grid-cols-2 gap-3">
          <input value={form.username} onChange={e => setForm({...form, username: e.target.value})} placeholder="Username" required className="border rounded px-3 py-2" />
          <input value={form.email} onChange={e => setForm({...form, email: e.target.value})} placeholder="Email" required className="border rounded px-3 py-2" />
          <input type="password" value={form.password} onChange={e => setForm({...form, password: e.target.value})} placeholder="Password (min 8)" required className="border rounded px-3 py-2" />
          <input value={form.full_name} onChange={e => setForm({...form, full_name: e.target.value})} placeholder="Full name" required className="border rounded px-3 py-2" />
          <select value={form.role} onChange={e => setForm({...form, role: e.target.value})} className="border rounded px-3 py-2">
            <option value="admin">Admin</option><option value="manager">Manager</option><option value="staff">Staff</option><option value="retailer">Retailer</option><option value="driver">Driver</option>
          </select>
          <input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} placeholder="Phone" className="border rounded px-3 py-2" />
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded">Create</button>
        </form>
      )}
      <table className="w-full bg-white rounded shadow text-sm">
        <thead className="bg-gray-50"><tr><th className="p-2 text-left">Name</th><th className="p-2">Email</th><th className="p-2">Role</th><th className="p-2">Active</th><th className="p-2"></th></tr></thead>
        <tbody>{users.map(u => (
          <tr key={u.user_id} className="border-t"><td className="p-2">{u.full_name}</td><td className="p-2">{u.email}</td>
          <td className="p-2 text-center capitalize">{u.role}</td><td className="p-2 text-center">{u.is_active ? '✓' : '✗'}</td>
          <td className="p-2 text-right"><button onClick={() => toggleActive(u)} className={`text-xs ${u.is_active ? 'text-red-600' : 'text-green-600'}`}>{u.is_active ? 'Deactivate' : 'Activate'}</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
