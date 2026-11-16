import { useState, useEffect } from 'react';
import { getDashboardKpis, getDailySales, getSalesByCategory } from '../../services/api.service';
import { formatETB } from '../../utils/format';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899'];

export default function DashboardPage() {
  const [kpis, setKpis] = useState(null);
  const [daily, setDaily] = useState([]);
  const [byCategory, setByCategory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getDashboardKpis(),
      getDailySales('limit=30'),
      getSalesByCategory(),
    ]).then(([kRes, dRes, cRes]) => {
      if (kRes.success) setKpis(kRes.data);
      if (dRes.success) setDaily(dRes.data.reverse());
      if (cRes.success) setByCategory(cRes.data);
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="text-center py-10">Loading...</div>;

  const kpiCards = kpis ? [
    { label: 'Sales This Month', value: kpis.sales_this_month, color: 'blue' },
    { label: 'Revenue', value: formatETB(kpis.revenue_this_month), color: 'green' },
    { label: 'Collections', value: formatETB(kpis.collections_this_month), color: 'emerald' },
    { label: 'Outstanding', value: formatETB(kpis.total_receivable), color: 'yellow' },
    { label: 'Low Stock', value: kpis.low_stock_count, color: 'red' },
    { label: 'Expiring Soon', value: kpis.expiring_soon_count, color: 'orange' },
    { label: 'Inventory Value', value: formatETB(kpis.inventory_value), color: 'purple' },
  ] : [];

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Dashboard</h1>

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 mb-8">
        {kpiCards.map((k, i) => (
          <div key={i} className="bg-white rounded-lg shadow p-4">
            <p className="text-xs text-gray-500 uppercase">{k.label}</p>
            <p className="text-lg font-bold mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg shadow p-4">
          <h2 className="font-semibold mb-4">Daily Sales (Last 30 Days)</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={daily}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="sale_date" tick={{ fontSize: 10 }} />
              <YAxis />
              <Tooltip />
              <Bar dataKey="total_revenue" fill="#3B82F6" name="Revenue" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="bg-white rounded-lg shadow p-4">
          <h2 className="font-semibold mb-4">Sales by Category</h2>
          {byCategory.length > 0 ? (
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={byCategory} dataKey="total_revenue" nameKey="category_name" cx="50%" cy="50%" outerRadius={100} label>
                  {byCategory.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => formatETB(v)} />
              </PieChart>
            </ResponsiveContainer>
          ) : <p className="text-gray-500 text-center py-10">No sales data yet</p>}
        </div>
      </div>
    </div>
  );
}
