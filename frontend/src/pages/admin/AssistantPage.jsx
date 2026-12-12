import { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { assistantChat, assistantListTools } from '../../services/api.service';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { useChartTheme } from '../../utils/chartTheme';

const ADMIN_PROMPTS = [
  { key: 'assistant.promptOnlineOrders', label: 'Online orders & customers', query: 'Show me online orders summary, fulfillment status, Chapa breakdown, and unique customers.' },
  { key: 'assistant.promptTodayPerf', label: "Today's performance", query: "How much did we sell today? Give today's performance overview." },
  { key: 'assistant.promptAvailableCash', label: 'Available cash & balance', query: "What is the owner's available cash balance, receivables, inventory value, and total payables right now?" },
  { key: 'assistant.promptMonthlyProfit', label: 'Monthly profit', query: 'How much profit did we make this month? Compare that with last month.' },
  { key: 'assistant.promptLowStock', label: 'Low stock', query: 'Which products are below reorder level right now?' },
  { key: 'assistant.promptExpiring', label: 'Expiring products', query: 'Which batches are close to expiry and at risk of expiring before sale?' },
  { key: 'assistant.promptRetailerDebts', label: 'Retailer debts', query: 'How much do retailers owe us and who are our biggest debtors?' },
  { key: 'assistant.promptSupplierDebts', label: 'Supplier debts', query: 'How much do we owe suppliers right now?' },
  { key: 'assistant.promptExpenses', label: 'Expense breakdown', query: 'What are our biggest expenses this month?' },
  { key: 'assistant.promptForecast', label: 'Sales forecast', query: 'Predict next month sales, profit, and which products we should prioritize purchasing.' },
];

const MANAGER_PROMPTS = [
  { key: 'assistant.promptOnlineOrders', label: 'Online orders & customers', query: 'Show me online orders summary, fulfillment status, Chapa breakdown, and unique customers.' },
  { key: 'assistant.promptTodayPerf', label: "Today's performance", query: "How much did we sell today? Give today's performance overview." },
  { key: 'assistant.promptMonthlyProfit', label: 'Monthly profit', query: 'How much profit did we make this month? Compare that with last month.' },
  { key: 'assistant.promptLowStock', label: 'Low stock', query: 'Which products are below reorder level right now?' },
  { key: 'assistant.promptExpiring', label: 'Expiring products', query: 'Which batches are close to expiry and at risk of expiring before sale?' },
  { key: 'assistant.promptRetailerDebts', label: 'Retailer debts', query: 'How much do retailers owe us and who are our biggest debtors?' },
  { key: 'assistant.promptSupplierDebts', label: 'Supplier debts', query: 'How much do we owe suppliers right now?' },
  { key: 'assistant.promptExpenses', label: 'Expense breakdown', query: 'What are our biggest expenses this month?' },
  { key: 'assistant.promptForecast', label: 'Sales forecast', query: 'Predict next month sales, profit, and which products we should prioritize purchasing.' },
];

const STAFF_PROMPTS = [
  { key: 'assistant.promptStaffOnlineOrders', label: 'Online orders', query: 'Show online orders summary, fulfillment statuses, and unique ordering customers.' },
  { key: 'assistant.promptInventorySummary', label: 'Inventory summary', query: 'Give me a summary of current inventory and stock by category.' },
  { key: 'assistant.promptLowStock', label: 'Low stock', query: 'Which products are below reorder level right now?' },
  { key: 'assistant.promptExpiring', label: 'Expiring products', query: 'Which stock batches are expiring within 30 days?' },
  { key: 'assistant.promptDamageSummary', label: 'Damage summary', query: 'Show recent damaged stock reports and pending approvals.' },
];

const DONUT_PALETTE = ['#10b981', '#f59e0b', '#ef4444', '#38bdf8', '#a855f7', '#ec4899'];

function KpiIcon({ icon }) {
  const cls = 'w-4 h-4 opacity-80 shrink-0';
  switch (icon) {
    case 'cash':
    case 'revenue':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'profit':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M3 17l6-6 4 4 8-8M14 7h7v7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'users':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'check':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'clock':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" strokeLinecap="round" />
        </svg>
      );
    case 'cancel':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <circle cx="12" cy="12" r="9" />
          <path d="M15 9l-6 6M9 9l6 6" strokeLinecap="round" />
        </svg>
      );
    case 'orders':
    case 'inventory':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={cls}>
          <rect x="3" y="10" width="4" height="10" rx="1" />
          <rect x="10" y="6" width="4" height="14" rx="1" />
          <rect x="17" y="3" width="4" height="17" rx="1" />
        </svg>
      );
  }
}

function renderInlineMarkdown(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      const isNegativeEtb = /^-\s*ETB|ETB\s*-/i.test(inner);
      const isEtb = /ETB\s*[-\d,]+/i.test(inner);
      return (
        <strong
          key={idx}
          className={`font-semibold ${
            isNegativeEtb
              ? 'text-rose-300'
              : isEtb
                ? 'text-emerald-300'
                : 'text-white'
          }`}
        >
          {inner}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedAssistantText({ text }) {
  const lines = String(text || '').split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="border-slate-800 my-2.5" />);
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      blocks.push(
        <div
          key={`h-${i}`}
          className={
            level === 1
              ? 'text-base font-bold text-white mt-3 mb-1.5 pb-1 border-b border-slate-800'
              : level === 2
                ? 'text-sm font-bold text-sky-300 mt-3 mb-1'
                : 'text-xs font-bold uppercase tracking-wider text-slate-300 mt-2.5 mb-1'
          }
        >
          {renderInlineMarkdown(content)}
        </div>
      );
      i++;
      continue;
    }

    // Markdown table block
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      if (tableLines.length >= 2) {
        const parseCells = (row) =>
          row
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseCells(tableLines[0]);
        const bodyStart = /^\|?[\s:-]+\|/.test(tableLines[1]) ? 2 : 1;
        const bodyRows = tableLines.slice(bodyStart).map(parseCells);
        blocks.push(
          <div key={`mdtbl-${i}`} className="my-2.5 rounded-xl bg-slate-950/70 border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-900/90 text-[11px] uppercase text-slate-400">
                <tr>
                  {headers.map((h, idx) => (
                    <th key={idx} className="py-2 px-3 font-semibold whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {bodyRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-900/50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-3 whitespace-nowrap">
                        {renderInlineMarkdown(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 my-1.5 text-slate-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Callout / Note block (> ...)
    if (trimmed.startsWith('>')) {
      const noteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        noteLines.push(lines[i].trim().replace(/^>\s*/, ''));
        i++;
      }
      const joined = noteLines.join(' ');
      const isWarn = /not tracked|unavailable|warning|risk|alert|caution/i.test(joined);
      blocks.push(
        <div
          key={`quote-${i}`}
          className={`my-2 px-3.5 py-2.5 rounded-r-xl border-l-4 text-xs sm:text-sm ${
            isWarn
              ? 'border-amber-400 bg-amber-500/10 text-amber-100'
              : 'border-sky-400 bg-sky-500/10 text-sky-100'
          }`}
        >
          {renderInlineMarkdown(joined)}
        </div>
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 my-1.5 text-slate-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed my-1.5 text-slate-200">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
    i++;
  }

  return <div className="space-y-0.5 text-sm">{blocks}</div>;
}

const CARD_TONE_STYLES = {
  positive: 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300',
  negative: 'border-rose-500/30 bg-rose-950/20 text-rose-300',
  info: 'border-teal-500/30 bg-teal-950/20 text-teal-300',
  warning: 'border-amber-500/30 bg-amber-950/20 text-amber-300',
  neutral: 'border-slate-700 bg-slate-950/70 text-white',
};

function AssistantSummaryCards({ cards }) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  return (
    <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
      {cards.map((card, idx) => {
        const toneCls = CARD_TONE_STYLES[card.tone] || CARD_TONE_STYLES.neutral;
        return (
          <div key={idx} className={`rounded-xl border p-3 shadow-sm ${toneCls}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 truncate">
                {card.label}
              </p>
              <KpiIcon icon={card.icon} />
            </div>
            <p className="text-base font-bold tabular-nums mt-1 truncate">{card.value}</p>
            {card.subtitle && (
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">{card.subtitle}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function AssistantChart({ chart }) {
  const { t } = useTranslation();
  const chartTheme = useChartTheme();
  if (!chart?.data?.length) return null;

  const isEtb = (chart.unit || 'ETB').toUpperCase() === 'ETB';
  const formatTooltip = (val) => {
    const n = Number(val || 0);
    return isEtb
      ? `ETB ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : `${n.toLocaleString('en-US')} ${chart.unit || ''}`.trim();
  };

  return (
    <div className="mt-3 p-4 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-100">{chart.title}</div>
        {chart.unit && (
          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-400">
            {chart.unit}
          </span>
        )}
      </div>
      <div className="w-full h-60">
        <ResponsiveContainer width="100%" height="100%">
          {chart.type === 'donut' ? (
            <PieChart>
              <Pie
                data={chart.data}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="48%"
                innerRadius={52}
                outerRadius={80}
                paddingAngle={3}
              >
                {chart.data.map((entry, idx) => (
                  <Cell key={entry.label || idx} fill={entry.color || DONUT_PALETTE[idx % DONUT_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={formatTooltip}
                contentStyle={chartTheme.tooltipStyle}
                itemStyle={chartTheme.tooltipItemStyle}
                labelStyle={chartTheme.tooltipLabelStyle}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: chartTheme.axisFill }} />
            </PieChart>
          ) : chart.type === 'line' ? (
            <LineChart data={chart.data} margin={{ top: 8, right: 14, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: chartTheme.axisFill }} />
              <YAxis tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
              <Tooltip
                formatter={formatTooltip}
                contentStyle={chartTheme.tooltipStyle}
                itemStyle={chartTheme.tooltipItemStyle}
                labelStyle={chartTheme.tooltipLabelStyle}
              />
              <Line
                type="monotone"
                dataKey="value"
                name={chart.unit || t('assistant.chartValue', 'Value')}
                stroke="#38bdf8"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: '#38bdf8' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          ) : chart.type === 'horizontal_bar' ? (
            <BarChart data={chart.data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
              <XAxis type="number" tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
              <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 10, fill: chartTheme.axisLabelFill }} />
              <Tooltip
                formatter={formatTooltip}
                contentStyle={chartTheme.tooltipStyle}
                itemStyle={chartTheme.tooltipItemStyle}
                labelStyle={chartTheme.tooltipLabelStyle}
              />
              <Bar dataKey="value" name={chart.unit || t('assistant.chartValue', 'Value')} fill="#38bdf8" radius={[0, 4, 4, 0]} />
            </BarChart>
          ) : chart.type === 'grouped_bar' ? (
            <BarChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: chartTheme.axisFill }} />
              <YAxis tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
              <Tooltip
                formatter={formatTooltip}
                contentStyle={chartTheme.tooltipStyle}
                itemStyle={chartTheme.tooltipItemStyle}
                labelStyle={chartTheme.tooltipLabelStyle}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: chartTheme.axisFill }} />
              <Bar dataKey="revenue" name={t('assistant.currentRevenue', 'Current / Revenue')} fill="#38bdf8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="net_profit" name={t('assistant.previousNetProfit', 'Previous / Net Profit')} fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          ) : (
            <BarChart data={chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridStroke} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: chartTheme.axisFill }} />
              <YAxis tick={{ fontSize: 10, fill: chartTheme.axisFill }} />
              <Tooltip
                formatter={formatTooltip}
                contentStyle={chartTheme.tooltipStyle}
                itemStyle={chartTheme.tooltipItemStyle}
                labelStyle={chartTheme.tooltipLabelStyle}
              />
              <Bar dataKey="value" name={chart.unit || 'ETB'} fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function renderTableCell(cell, colName = '') {
  const str = String(cell ?? '');
  if (/status/i.test(colName)) {
    const upper = str.toUpperCase();
    const cls = /SUCCESS|DELIVERED|COMPLETED|PAID/.test(upper)
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : /PENDING|INITIATED|PROCESSING|ASSIGNED|DISPATCH|TRANSIT/.test(upper)
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : /FAIL|CANCEL|EXPIRED|VOID|CRITICAL/.test(upper)
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
          : 'bg-slate-800 text-slate-300 border-slate-700';
    return (
      <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${cls}`}>
        {str}
      </span>
    );
  }
  return str;
}

function AssistantTable({ table }) {
  if (!table?.columns?.length || !table?.rows?.length) return null;
  return (
    <div className="mt-3 rounded-xl bg-slate-950/75 border border-slate-800 overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-slate-800 text-xs font-bold text-slate-100">
        {table.title}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-300">
          <thead className="bg-slate-900/90 text-[11px] uppercase text-slate-400">
            <tr>
              {table.columns.map((col, idx) => (
                <th key={idx} className="py-2 px-3 font-semibold whitespace-nowrap">{col}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {table.rows.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-slate-900/50">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="py-2 px-3 whitespace-nowrap tabular-nums">
                    {renderTableCell(cell, table.columns[cIdx])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AssistantPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const storageKey = `wube_ai_chat_${user?.user_id || 'anon'}`;

  const welcomeMessage = useMemo(
    () => ({
      role: 'assistant',
      text:
        user?.role === 'staff'
          ? t('assistant.welcomeStaff', '## BeveraFlow AI Assistant (Read-Only Operational Mode)\nAsk me about inventory levels, low stock, expiring batches, damage reports, or online order statuses.')
          : user?.role === 'admin'
            ? t('assistant.welcomeAdmin', '## BeveraFlow AI Business Assistant (Read-Only)\nAsk me about sales, **owner available cash**, net profit, expenses, retailer debts, supplier payables, inventory, or forecasts.')
            : t('assistant.welcomeManager', '## BeveraFlow AI Business Assistant (Read-Only)\nAsk me about sales, net profit, expenses, retailer debts, supplier payables, inventory, or forecasts.'),
      summary_cards: [],
      charts: [],
      tables: [],
      tools_used: [],
    }),
    [user?.role, t]
  );

  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [welcomeMessage];
  });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastFailedText, setLastFailedText] = useState('');
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  const quickPrompts =
    user?.role === 'staff'
      ? STAFF_PROMPTS
      : user?.role === 'admin'
        ? ADMIN_PROMPTS
        : MANAGER_PROMPTS;

  useEffect(() => {
    assistantListTools()
      .then((res) => {
        if (res?.success && res.data?.status) setAiStatus(res.data.status);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-24)));
    } catch {
      // Ignore storage quota errors
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, storageKey]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [input]);

  const sendMessage = async (rawText) => {
    const userMsg = String(rawText || '').trim();
    if (!userMsg || loading) return;

    setInput('');
    setLastFailedText('');

    const historyPayload = messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.isError)
      .slice(-16)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    try {
      const res = await assistantChat(userMsg, historyPayload);
      if (res?.success && res.data) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: res.data.response,
            reporting_period: res.data.reporting_period || null,
            summary_cards: res.data.summary_cards || [],
            charts: res.data.charts || [],
            tables: res.data.tables || [],
            tools_used: res.data.tools_used || [],
            usage: res.data.usage || null,
            model: res.data.model || null,
          },
        ]);
      } else {
        setLastFailedText(userMsg);
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            isError: true,
            retryQuery: userMsg,
            text: res?.message || t('assistant.unableToRespond', 'Unable to get a response from Gemini AI.'),
          },
        ]);
      }
    } catch (err) {
      setLastFailedText(userMsg);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          isError: true,
          retryQuery: userMsg,
          text: err?.message || t('assistant.networkError', 'Network error contacting AI Assistant.'),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleCopy = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text || '');
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx((curr) => (curr === idx ? null : curr)), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleClear = () => {
    setMessages([welcomeMessage]);
    setLastFailedText('');
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  };

  return (
    <AdminPageShell accent="#3b82f6">
      <div className="max-w-6xl mx-auto flex flex-col h-[calc(100vh-8rem)] min-h-[560px]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <PageHeader
            title={t('assistant.title', 'BeveraFlow AI Assistant')}
            subtitle={t('assistant.subtitle', 'Read-only Gemini analyst • Authorized ERP & financial insights')}
            fallbackTo="/admin"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full border bg-blue-950/60 text-blue-300 border-blue-700/50">
              {t('assistant.readOnlyMode', 'Read-Only Mode')}
            </span>
            {aiStatus && (
              <span
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                  aiStatus.configured
                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                    : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
                }`}
              >
                {aiStatus.configured ? `Gemini (${aiStatus.model})` : t('assistant.geminiOffline', 'Gemini Offline')}
              </span>
            )}
            <button
              type="button"
              onClick={handleClear}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition min-h-[36px]"
            >
              {t('assistant.newConversation', '+ New Conversation')}
            </button>
          </div>
        </div>

        {/* Suggested Quick Questions */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {quickPrompts.map((p) => (
            <button
              key={p.key}
              type="button"
              disabled={loading}
              onClick={() => sendMessage(p.query)}
              className="px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-medium transition disabled:opacity-50"
            >
              {t(p.key, p.label)}
            </button>
          ))}
        </div>

        {/* Chat Thread */}
        <div className="flex-1 overflow-y-auto rounded-2xl bg-slate-900/70 border border-white/5 p-4 sm:p-6 shadow-xl shadow-black/20 mb-4 space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-4xl px-4 py-3 ${
                  m.role === 'user'
                    ? 'bg-red-600 text-white keep-white rounded-2xl rounded-br-sm text-sm whitespace-pre-wrap'
                    : m.isError
                    ? 'bg-red-950/60 text-red-200 rounded-2xl rounded-bl-sm border border-red-800/60 text-sm'
                    : 'bg-slate-900/95 text-slate-200 rounded-2xl rounded-bl-sm border border-slate-800 w-full sm:w-auto sm:min-w-[320px]'
                }`}
              >
                {m.role === 'assistant' && !m.isError ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-800/70">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-400">
                          {t('assistant.analystBadge', 'BeveraFlow Business Analyst')}
                        </span>
                        {m.reporting_period && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-200 border border-blue-500/30">
                            {t('reports.periodLabel', 'Period:')} {m.reporting_period}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(m.text, i)}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                      >
                        {copiedIdx === i ? t('assistant.copied', '✓ Copied') : t('assistant.copy', 'Copy')}
                      </button>
                    </div>

                    <FormattedAssistantText text={m.text} />

                    <AssistantSummaryCards cards={m.summary_cards} />
                    {Array.isArray(m.charts) && m.charts.map((c) => <AssistantChart key={c.id} chart={c} />)}
                    {Array.isArray(m.tables) && m.tables.map((tb, idx) => <AssistantTable key={idx} table={tb} />)}

                    {m.tools_used?.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                        <span className="font-semibold text-slate-500">{t('assistant.dataSources', 'Data sources:')}</span>
                        {m.tools_used.map((tool) => (
                          <span key={tool} className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {tool}
                          </span>
                        ))}
                        {m.usage?.total_tokens > 0 && (
                          <span className="ml-auto text-slate-500">{m.usage.total_tokens} {t('assistant.tokensUnit', 'tokens')}</span>
                        )}
                      </div>
                    )}
                  </>
                ) : m.isError ? (
                  <div className="space-y-2">
                    <p>{m.text}</p>
                    {(m.retryQuery || lastFailedText) && !loading && (
                      <button
                        type="button"
                        onClick={() => sendMessage(m.retryQuery || lastFailedText)}
                        className="px-2.5 py-1 rounded-lg bg-red-600/30 hover:bg-red-600/50 text-red-200 border border-red-500/40 text-xs font-semibold transition"
                      >
                        ↻ {t('assistant.retryQuestion', 'Retry question')}
                      </button>
                    )}
                  </div>
                ) : (
                  <div>{m.text}</div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2.5 text-slate-300 text-xs py-2 px-3 rounded-xl bg-slate-800/40 border border-slate-800 w-fit">
              <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-ping" />
              <span>{t('assistant.analyzing', 'Analyzing authorized BeveraFlow data with Gemini...')}</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Bar */}
        <form onSubmit={handleSubmit} className="flex items-end gap-2 sm:gap-3">
          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={2000}
              placeholder={t('assistant.inputPlaceholderFull', 'Ask about sales, available cash, profit, stock, expiry, debts, or forecasts... (Enter to send, Shift+Enter for new line)')}
              className="w-full resize-none bg-slate-800/60 border border-white/10 rounded-xl px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500/60 focus:ring-1 focus:ring-blue-500/30 min-h-[44px] max-h-36"
              disabled={loading}
            />
          </div>
          <button
            type="submit"
            className="bg-red-600 hover:bg-red-500 text-white keep-white px-6 py-2.5 rounded-xl text-sm font-semibold transition min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            disabled={loading || !input.trim()}
          >
            {loading ? t('assistant.sending', 'Sending...') : t('assistant.send', 'Send')}
          </button>
        </form>
      </div>
    </AdminPageShell>
  );
}
