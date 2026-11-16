'use strict';

const { query } = require('../conf/db.config');

// Fixed tools — each runs one named query, no free SQL

async function getKpis() {
  const { rows } = await query('SELECT * FROM v_dashboard_kpis');
  return rows[0];
}

async function getMonthlyPnl(month) {
  if (month) {
    const { rows } = await query('SELECT * FROM v_monthly_pnl WHERE month = $1', [month]);
    return rows[0] || null;
  }
  const { rows } = await query('SELECT * FROM v_monthly_pnl ORDER BY month DESC LIMIT 12');
  return rows;
}

async function getLowStock() {
  const { rows } = await query('SELECT * FROM v_low_stock ORDER BY product_name');
  return rows;
}

async function getExpiring() {
  const { rows } = await query('SELECT * FROM v_expiring_batches ORDER BY expiry_date');
  return rows;
}

async function getDebtors() {
  const { rows } = await query('SELECT * FROM v_retailer_debt WHERE total_debt > 0 ORDER BY total_debt DESC');
  return rows;
}

async function getTopProducts(n = 10) {
  const { rows } = await query('SELECT * FROM v_product_profit ORDER BY total_revenue DESC LIMIT $1', [n]);
  return rows;
}

async function getCashFlow() {
  const { rows } = await query('SELECT * FROM v_cash_flow ORDER BY month DESC LIMIT 12');
  return rows;
}

async function getBalance() {
  const { rows } = await query('SELECT * FROM v_balance_snapshot');
  return rows[0];
}

const TOOLS = {
  get_kpis: { fn: getKpis, desc: 'Get current dashboard KPIs' },
  get_monthly_pnl: { fn: getMonthlyPnl, desc: 'Get monthly P&L (optionally for a specific month)' },
  get_low_stock: { fn: getLowStock, desc: 'Get products below reorder level' },
  get_expiring: { fn: getExpiring, desc: 'Get batches expiring within 30 days' },
  get_debtors: { fn: getDebtors, desc: 'Get retailers who owe money' },
  get_top_products: { fn: getTopProducts, desc: 'Get top N products by revenue' },
  get_cash_flow: { fn: getCashFlow, desc: 'Get cash flow by month' },
  get_balance: { fn: getBalance, desc: 'Get current balance snapshot' },
};

async function runTool(toolName, params = {}) {
  const tool = TOOLS[toolName];
  if (!tool) return { error: `Unknown tool: ${toolName}` };

  try {
    const result = await tool.fn(params.month || params.n);
    return { success: true, data: result };
  } catch (err) {
    return { error: err.message };
  }
}

function listTools() {
  return Object.entries(TOOLS).map(([name, { desc }]) => ({ name, description: desc }));
}

// Simple rule-based chat (no AI model required)
async function chat(message) {
  const msg = message.toLowerCase();
  let response;

  if (msg.includes('kpi') || msg.includes('dashboard') || msg.includes('overview')) {
    const kpis = await getKpis();
    response = `📊 Dashboard KPIs:\n- Sales this month: ${kpis.sales_this_month}\n- Revenue: ETB ${kpis.revenue_this_month}\n- Collections: ETB ${kpis.collections_this_month}\n- Outstanding: ETB ${kpis.total_receivable}\n- Low stock items: ${kpis.low_stock_count}\n- Expiring soon: ${kpis.expiring_soon_count}\n- Inventory value: ETB ${kpis.inventory_value}`;
  } else if (msg.includes('low stock') || msg.includes('reorder')) {
    const items = await getLowStock();
    if (items.length === 0) response = '✅ No products are below reorder level.';
    else response = `⚠️ ${items.length} products below reorder:\n` + items.map(i => `- ${i.product_name} ${i.size} (${i.container}): ${i.total_on_hand} on hand, reorder at ${i.reorder_level}`).join('\n');
  } else if (msg.includes('expir')) {
    const items = await getExpiring();
    if (items.length === 0) response = '✅ No batches expiring within 30 days.';
    else response = `⚠️ ${items.length} batches expiring soon:\n` + items.map(i => `- ${i.product_name} ${i.size}: ${i.quantity_on_hand} crates, expires ${i.expiry_date} (${i.days_until_expiry} days)`).join('\n');
  } else if (msg.includes('debt') || msg.includes('owe') || msg.includes('credit')) {
    const debtors = await getDebtors();
    if (debtors.length === 0) response = '✅ No outstanding retailer debts.';
    else response = `💰 ${debtors.length} retailers with outstanding debt:\n` + debtors.map(d => `- ${d.business_name}: ETB ${d.total_debt}`).join('\n');
  } else if (msg.includes('top product') || msg.includes('best sell')) {
    const top = await getTopProducts(5);
    response = `🏆 Top 5 products by revenue:\n` + top.map((p, i) => `${i + 1}. ${p.product_name} ${p.size}: ETB ${p.total_revenue} (${p.total_sold} crates)`).join('\n');
  } else if (msg.includes('cash flow') || msg.includes('cashflow')) {
    const cf = await getCashFlow();
    if (cf.length === 0) response = 'No cash flow data yet.';
    else response = `💵 Cash flow (last ${cf.length} months):\n` + cf.map(c => `- ${c.month}: In ETB ${c.cash_in}, Out ETB ${c.cash_out}, Net ETB ${c.net_cash_flow}`).join('\n');
  } else if (msg.includes('profit') || msg.includes('p&l') || msg.includes('pnl')) {
    const pnl = await getMonthlyPnl();
    if (!pnl || (Array.isArray(pnl) && pnl.length === 0)) response = 'No P&L data yet.';
    else {
      const rows = Array.isArray(pnl) ? pnl : [pnl];
      response = `📈 Monthly P&L:\n` + rows.map(r => `- ${r.month}: Revenue ETB ${r.revenue}, COGS ETB ${r.cost_of_goods}, Net ETB ${r.net_profit}`).join('\n');
    }
  } else if (msg.includes('balance') || msg.includes('inventory value') || msg.includes('snapshot')) {
    const bal = await getBalance();
    response = `🏦 Balance Snapshot:\n- Inventory value: ETB ${bal.inventory_value}\n- Total receivable: ETB ${bal.total_receivable}\n- Total payable: ETB ${bal.total_payable}`;
  } else {
    response = `I can help with:\n- Dashboard / KPIs\n- Low stock alerts\n- Expiring batches\n- Retailer debts\n- Top products\n- Cash flow\n- Profit & Loss\n- Balance snapshot\n\nJust ask about any of these topics!`;
  }

  return response;
}

module.exports = { runTool, listTools, chat, TOOLS };
