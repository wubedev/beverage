import { useState, useEffect } from 'react';
import { getMonthlyPnl, getCashFlow, getBalanceSnapshot, getProductProfit, closeMonth, getMonthlySnapshots, exportCsv } from '../../services/api.service';
import { formatETB } from '../../utils/format';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

export default function ReportsPage() {
  const [tab, setTab] = useState('pnl');
  const [pnl, setPnl] = useState([]);
  const [cashFlow, setCashFlow] = useState([]);
  const [balance, setBalance] = useState(null);
  const [productProfit, setProductProfit] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getMonthlyPnl(), getCashFlow(), getBalanceSnapshot(), getProductProfit(), getMonthlySnapshots()])
      .then(([pRes, cRes, bRes, ppRes, sRes]) => {
        if (pRes.success) setPnl(Array.isArray(pRes.data) ? pRes.data : pRes.data ? [pRes.data] : []);
        if (cRes.success) setCashFlow(Array.isArray(cRes.data) ? cRes.data : cRes.data ? [cRes.data] : []);
        if (bRes.success) setBalance(bRes.data);
        if (ppRes.success) setProductProfit(ppRes.data);
        if (sRes.success) setSnapshots(sRes.data);
        setLoading(false);
      });
  }, []);

  const handleCloseMonth = async () => {
    const month = prompt('Close month (YYYY-MM-01):', new Date().toISOString().slice(0, 8) + '01');
    if (!month) return;
    const res = await closeMonth({ month });
    if (res.success) { alert('Month closed!'); const sRes = await getMonthlySnapshots(); if (sRes.success) setSnapshots(sRes.data); }
    else alert(res.message);
  };

  const handleExport = async (report) => {
    const res = await exportCsv(report);
    if (typeof res === 'string' || res.success === undefined) {
      // CSV response
      const blob = new Blob([typeof res === 'string' ? res : JSON.stringify(res)], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${report}.csv`; a.click();
    }
  };

  if (loading) return <div className="text-center py-10">Loading...</div>;

  const tabs = [{ key: 'pnl', label: 'P&L' }, { key: 'cashflow', label: 'Cash Flow' }, { key: 'balance', label: 'Balance' }, { key: 'product', label: 'Product Profit' }, { key: 'snapshots', label: 'Snapshots' }];

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Reports</h1>
        <div className="flex gap-2">
          <button onClick={handleCloseMonth} className="bg-green-600 text-white px-4 py-2 rounded text-sm">Close Month</button>
          <button onClick={() => handleExport('monthly-pnl')} className="bg-gray-600 text-white px-3 py-2 rounded text-sm">Export P&L</button>
        </div>
      </div>
      <div className="flex gap-2 mb-4">{tabs.map(t => (
        <button key={t.key} onClick={() => setTab(t.key)} className={`px-4 py-2 rounded text-sm ${tab === t.key ? 'bg-blue-600 text-white' : 'bg-white border'}`}>{t.label}</button>
      ))}</div>

      {tab === 'pnl' && (
        <div>
          <div className="bg-white rounded shadow p-4 mb-4">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={pnl}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis /><Tooltip formatter={v => formatETB(v)} />
                <Bar dataKey="revenue" fill="#3B82F6" name="Revenue" /><Bar dataKey="cost_of_goods" fill="#EF4444" name="COGS" /><Bar dataKey="net_profit" fill="#10B981" name="Net Profit" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full bg-white rounded shadow text-sm">
            <thead className="bg-gray-50"><tr><th className="p-2">Month</th><th className="p-2">Revenue</th><th className="p-2">COGS</th><th className="p-2">Gross</th><th className="p-2">Expenses</th><th className="p-2">Damage</th><th className="p-2">Net Profit</th></tr></thead>
            <tbody>{pnl.map((r, i) => (
              <tr key={i} className="border-t"><td className="p-2">{r.month}</td><td className="p-2 text-right">{formatETB(r.revenue)}</td><td className="p-2 text-right">{formatETB(r.cost_of_goods)}</td>
              <td className="p-2 text-right">{formatETB(r.gross_profit)}</td><td className="p-2 text-right">{formatETB(r.expenses)}</td><td className="p-2 text-right">{formatETB(r.damage_loss)}</td>
              <td className={`p-2 text-right font-bold ${Number(r.net_profit) >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatETB(r.net_profit)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {tab === 'cashflow' && (
        <div>
          <div className="bg-white rounded shadow p-4 mb-4">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={cashFlow}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis /><Tooltip formatter={v => formatETB(v)} />
                <Line type="monotone" dataKey="cash_in" stroke="#3B82F6" name="Cash In" /><Line type="monotone" dataKey="cash_out" stroke="#EF4444" name="Cash Out" /><Line type="monotone" dataKey="net_cash_flow" stroke="#10B981" name="Net" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full bg-white rounded shadow text-sm">
            <thead className="bg-gray-50"><tr><th className="p-2">Month</th><th className="p-2">Cash In</th><th className="p-2">Suppliers</th><th className="p-2">Expenses</th><th className="p-2">Withdrawals</th><th className="p-2">Cash Out</th><th className="p-2">Net</th></tr></thead>
            <tbody>{cashFlow.map((r, i) => (
              <tr key={i} className="border-t"><td className="p-2">{r.month}</td><td className="p-2 text-right">{formatETB(r.cash_in)}</td><td className="p-2 text-right">{formatETB(r.cash_out_suppliers)}</td>
              <td className="p-2 text-right">{formatETB(r.cash_out_expenses)}</td><td className="p-2 text-right">{formatETB(r.cash_out_withdrawals)}</td><td className="p-2 text-right">{formatETB(r.cash_out)}</td>
              <td className={`p-2 text-right font-bold ${Number(r.net_cash_flow) >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatETB(r.net_cash_flow)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {tab === 'balance' && balance && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded shadow p-6 text-center"><p className="text-gray-500 text-sm">Inventory Value</p><p className="text-2xl font-bold text-blue-600">{formatETB(balance.inventory_value)}</p></div>
          <div className="bg-white rounded shadow p-6 text-center"><p className="text-gray-500 text-sm">Total Receivable</p><p className="text-2xl font-bold text-green-600">{formatETB(balance.total_receivable)}</p></div>
          <div className="bg-white rounded shadow p-6 text-center"><p className="text-gray-500 text-sm">Total Payable</p><p className="text-2xl font-bold text-red-600">{formatETB(balance.total_payable)}</p></div>
        </div>
      )}

      {tab === 'product' && (
        <table className="w-full bg-white rounded shadow text-sm">
          <thead className="bg-gray-50"><tr><th className="p-2 text-left">Product</th><th className="p-2">Sold</th><th className="p-2">Revenue</th><th className="p-2">Cost</th><th className="p-2">Profit</th></tr></thead>
          <tbody>{productProfit.map((p, i) => (
            <tr key={i} className="border-t"><td className="p-2">{p.product_name} {p.size} ({p.container})</td><td className="p-2 text-center">{p.total_sold}</td>
            <td className="p-2 text-right">{formatETB(p.total_revenue)}</td><td className="p-2 text-right">{formatETB(p.total_cost)}</td>
            <td className={`p-2 text-right font-bold ${Number(p.profit) >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatETB(p.profit)}</td></tr>
          ))}</tbody>
        </table>
      )}

      {tab === 'snapshots' && (
        <table className="w-full bg-white rounded shadow text-sm">
          <thead className="bg-gray-50"><tr><th className="p-2">Month</th><th className="p-2">Revenue</th><th className="p-2">COGS</th><th className="p-2">Net Profit</th><th className="p-2">Cash Flow</th><th className="p-2">Inventory</th></tr></thead>
          <tbody>{snapshots.map(s => (
            <tr key={s.snapshot_id} className="border-t"><td className="p-2">{s.month}</td><td className="p-2 text-right">{formatETB(s.revenue)}</td><td className="p-2 text-right">{formatETB(s.cost_of_goods)}</td>
            <td className={`p-2 text-right font-bold ${Number(s.net_profit) >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatETB(s.net_profit)}</td>
            <td className={`p-2 text-right ${Number(s.cash_flow) >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatETB(s.cash_flow)}</td>
            <td className="p-2 text-right">{formatETB(s.inventory_value)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
