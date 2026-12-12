import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import PurchaseSaleForm from '../../components/PurchaseSaleForm';
import { listSales, getSale, voidSale, recordSalePayment, handleAuthHttpStatus } from '../../services/api.service';
import { getToken, API_URL } from '../../utils/tokenUtils';
import { formatETB, formatDateTime } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';

export default function SalesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canVoidSale = ['admin', 'manager'].includes(user?.role);
  const [sales,       setSales]       = useState([]);
  const [selected,    setSelected]    = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [payAmount,   setPayAmount]   = useState('');
  const [payMethod,   setPayMethod]   = useState('cash');
  const [payRef,      setPayRef]      = useState('');
  const [payError,    setPayError]    = useState('');
  const [paying,      setPaying]      = useState(false);

  const load = useCallback(async () => {
    setLoadingList(true);
    const headers = { Authorization: `Bearer ${getToken()}` };

    const [sRes, qRes] = await Promise.all([
      listSales().catch(() => ({ success: false, data: [] })),
      fetch(`${API_URL}/sales/quick-list`, { headers })
        .then(async (r) => {
          const data = await r.json().catch(() => ({ success: false, data: [] }));
          handleAuthHttpStatus(r.status, data, true);
          return data;
        })
        .catch(() => ({ success: false, data: [] })),
    ]);

    const full  = (sRes.success ? sRes.data : []).map(s => ({
      ...s,
      _type: 'full',
    }));
    const quick = (qRes.success ? qRes.data : []).map(s => ({
      ...s,
      _type:            'quick',
      sale_id:          `Q${s.quick_sale_id}`,
      product_total:    Number(s.product_total ?? (s.quantity_crate * s.price)),
      delivery_cost:    Number(s.delivery_cost  ?? 0),
      grand_total:      Number(s.grand_total    ?? s.total),
      shop_paid_delivery: Boolean(s.shop_paid_delivery),
      status:           'quick',
    }));

    const merged = [...full, ...quick].sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
    setSales(merged);
    setLoadingList(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const viewSale = async id => {
    setPayError('');
    setPayAmount('');
    setPayRef('');
    const res = await getSale(id);
    if (res.success) setSelected(res.data);
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setPayError('');
    const amt = parseFloat(payAmount);
    const bal = Number(selected.balance);
    if (!amt || amt <= 0) {
      return setPayError(t('sales.invalidPaymentAmount', 'Please enter a valid payment amount.'));
    }
    if (amt > bal + 0.001) {
      return setPayError(t('sales.amountExceedsRemainingBalance', 'Amount ({{amt}}) cannot be greater than remaining balance ({{bal}}). Please enter an amount less than or equal to {{bal}}.', { amt: formatETB(amt), bal: formatETB(bal) }));
    }
    setPaying(true);
    try {
      const res = await recordSalePayment(selected.sale_id, {
        amount: amt,
        method: payMethod,
        reference: payRef.trim() || undefined,
      });
      if (res.success) {
        setSelected(res.data);
        setPayAmount('');
        setPayRef('');
        load();
      } else {
        setPayError(res.message || t('sales.paymentFailed', 'Payment failed'));
      }
    } catch {
      setPayError(t('sales.networkErrorPayment', 'Network error recording payment'));
    } finally {
      setPaying(false);
    }
  };

  const handleVoid = async id => {
    const reason = prompt(t('sales.voidReasonPrompt', 'Void reason:'));
    if (!reason) return;
    const res = await voidSale(id, { reason });
    if (res.success) { load(); setSelected(null); }
    else alert(res.message);
  };

  /* ── Detail view ────────────────────────────────────────────────── */
  if (selected) return (
    <AdminPageShell accent="#f59e0b">
      <div className="max-w-3xl mx-auto">
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="text-sm text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1 min-h-[36px]"
          >
            ← {t('sales.backToSales', 'Back to Sales')}
          </button>
        </div>
        <PageHeader title={t('sales.saleNumberTitle', 'Sale #{{id}}', { id: selected.sale_id })} subtitle={t('sales.saleDetailsSub', 'Sale details')} showBack={false} />

        <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 mb-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-slate-400">{t('roles.retailer', 'Retailer')}:</span>{' '}
              {selected.retailer_id ? (
                <a href={`/admin/retailers/${selected.retailer_id}`} className="text-purple-400 hover:text-purple-300 font-medium">
                  {selected.retailer_name}
                </a>
              ) : (
                <span className="text-slate-300">{selected.retailer_name || '—'}</span>
              )}
            </div>
            <div><span className="text-slate-400">{t('receipts.customerLabel', 'Customer')}:</span> <span className="text-slate-300">{selected.customer_name || '—'}</span></div>
            <div><span className="text-slate-400">{t('common.phone', 'Phone')}:</span> <span className="text-slate-300">{selected.customer_phone || '—'}</span></div>
            <div><span className="text-slate-400">{t('receipts.soldByLabel', 'Sold by')}:</span> <span className="text-slate-300">{selected.sold_by_name}</span></div>
            <div>
              <span className="text-slate-400">{t('common.status', 'Status')}:</span>{' '}
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                selected.status === 'completed' ? 'bg-green-500/15 text-green-400'
                : selected.status === 'voided' ? 'bg-red-500/15 text-red-400'
                : 'bg-yellow-500/15 text-yellow-400'
              }`}>{t(`sales.status.${String(selected.status || '').toLowerCase()}`, selected.status)}</span>
            </div>
            <div><span className="text-slate-400">{t('common.date', 'Date')}:</span> <span className="text-slate-300">{formatDateTime(selected.created_at)}</span></div>
            <div><span className="text-slate-400">{t('orders.subtotal', 'Subtotal')}:</span> <span className="text-slate-300">{formatETB(selected.subtotal)}</span></div>
            <div><span className="text-slate-400">{t('orders.deliveryFee', 'Delivery Fee')}:</span> <span className="text-slate-300">{formatETB(selected.delivery_fee)}</span></div>
            <div><span className="text-slate-400">{t('orders.total', 'Total')}:</span> <span className="text-white font-semibold tabular-nums">{formatETB(selected.total)}</span></div>
          </div>
          {selected.void_reason && <p className="text-red-400 mt-2 text-sm">{t('sales.voidReasonLabel', 'Void reason:')}{' '}{selected.void_reason}</p>}
        </div>

        {selected.items?.length > 0 && (
          <>
            <h2 className="font-bold mb-2 text-white">{t('orders.itemsTitle', 'Items')}</h2>
            <div className="overflow-x-auto mb-4">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-900/60 border-b border-white/10"><tr>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('products.productName', 'Product')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('sales.qtyUnitCol', 'Qty & Unit')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('sales.priceCol', 'Price')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('orders.total', 'Total')}</th>
                </tr></thead>
                <tbody>{selected.items.map(i => (
                  <tr key={i.item_id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="py-3 px-4 text-slate-300">{i.product_name} {i.size} {i.container ? `(${i.container})` : ''}</td>
                    <td className="py-3 px-4 text-slate-300 text-right tabular-nums">{i.quantity} {i.sale_unit || 'Crate'}</td>
                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(i.unit_price)}</td>
                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(i.line_total)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}

        {selected.payments?.length > 0 && (
          <>
            <h2 className="font-bold mb-2 text-white">{t('sales.paymentsTitle', 'Payments')}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-900/60 border-b border-white/10"><tr>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.date', 'Date')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('sales.amountCol', 'Amount')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('pos.methodLabel', 'Method')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('stock.col.reference', 'Reference')}</th>
                </tr></thead>
                <tbody>{selected.payments.map(p => (
                  <tr key={p.payment_id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="py-3 px-4 text-slate-300">{formatDateTime(p.created_at)}</td>
                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(p.amount)}</td>
                    <td className="py-3 px-4 text-slate-300 text-center">{p.method}</td>
                    <td className="py-3 px-4 text-slate-300">{p.reference || '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}

        {selected.status === 'completed' && Number(selected.balance) > 0 && (
          <form onSubmit={handleRecordPayment} className="mt-6 rounded-2xl bg-slate-900/70 border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-white text-sm">{t('sales.recordCustomerPayment', 'Record Customer Payment')}</h3>
              <button
                type="button"
                onClick={() => setPayAmount(String(Number(selected.balance).toFixed(2)))}
                className="text-xs text-amber-400 hover:text-amber-300 font-medium"
              >
                {t('sales.fillBalanceBtn', 'Fill Balance ({{amount}})', { amount: formatETB(selected.balance) })}
              </button>
            </div>
            {payError && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">{payError}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={Number(selected.balance)}
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
                placeholder={t('sales.amountEtbPlaceholder', 'Amount (ETB)')}
                required
                className={`bg-slate-800/60 border rounded-lg px-3 py-2 text-sm text-white ${
                  (parseFloat(payAmount) || 0) > Number(selected.balance) + 0.001
                    ? 'border-red-500 ring-1 ring-red-500/40'
                    : 'border-white/10'
                }`}
              />
              <select
                value={payMethod}
                onChange={e => setPayMethod(e.target.value)}
                className="bg-slate-800/60 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
              >
                <option value="cash">{t('pos.methodCash', 'Cash')}</option>
                <option value="bank">{t('pos.methodBank', 'Bank Transfer')}</option>
                <option value="mobile">{t('pos.methodMobile', 'Mobile Money')}</option>
              </select>
            </div>
            {(parseFloat(payAmount) || 0) > Number(selected.balance) + 0.001 && (
              <p className="text-xs text-red-400 font-semibold">
                ⚠ {t('sales.amountExceedsBalanceHint', 'Amount exceeds remaining balance ({{bal}}). Please enter an amount less than or equal to {{bal}}.', { bal: formatETB(selected.balance) })}
              </p>
            )}
            <button
              type="submit"
              disabled={paying}
              className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white keep-white px-4 py-2 rounded-lg text-sm font-semibold min-h-[40px]"
            >
              {paying ? t('sales.recording', 'Recording...') : t('sales.recordPaymentBtn', 'Record Payment')}
            </button>
          </form>
        )}

        {selected.status === 'completed' && canVoidSale && (
          <button onClick={() => handleVoid(selected.sale_id)} className="mt-4 bg-red-500 hover:bg-red-600 text-white keep-white rounded-lg px-4 py-2 text-sm font-medium transition min-h-[44px]">
            {t('sales.voidSale', 'Void Sale')}
          </button>
        )}
      </div>
    </AdminPageShell>
  );

  /* ── List view ──────────────────────────────────────────────────── */
  return (
    <AdminPageShell accent="#f59e0b">
      <div className="max-w-6xl mx-auto">
        <PageHeader title={t('sales.title', 'Sales')} subtitle={t('sales.subtitle', 'Transaction history & quick sales')} fallbackTo="/admin" />

        <div className="rounded-2xl bg-slate-900/80 border border-white/5 p-6">
          <PurchaseSaleForm mode="sell" onSuccess={load} />
        </div>

        <div className="overflow-x-auto mt-6">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900/60 border-b border-white/10">
              <tr>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">#</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('receipts.customerLabel', 'Customer')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('products.productName', 'Product')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('products.size', 'Size')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('orders.subtotal', 'Subtotal')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('receipts.deliveryLabel', 'Delivery')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('pos.grandTotal', 'Grand Total')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('receipts.paidLabel', 'Paid')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('receipts.balanceLabel', 'Balance')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('common.type', 'Type')}</th>
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.date', 'Date')}</th>
                <th className="py-3 px-4"></th>
              </tr>
            </thead>
            <tbody>
              {loadingList ? (
                <tr><td colSpan={12} className="py-3 px-4 text-center text-slate-400">{t('common.loading', 'Loading…')}</td></tr>
              ) : sales.length === 0 ? (
                <tr><td colSpan={12} className="py-3 px-4 text-center text-slate-400">{t('sales.noSalesYet', 'No sales yet')}</td></tr>
              ) : sales.map((s, i) => {
                // Compute display values
                const isFull        = s._type === 'full';
                const productTotal  = isFull  ? (s.subtotal ?? s.total) : s.product_total;
                const deliveryCost  = isFull  ? (s.delivery_fee ?? 0)   : (s.delivery_cost ?? 0);
                const grandTotal    = isFull  ? s.total                  : (s.grand_total ?? s.total);
                const paid          = isFull  ? s.total_paid             : Number(s.amount_paid ?? grandTotal);
                const balance       = isFull  ? s.balance                : Number(s.balance ?? Math.max(0, grandTotal - paid));
                const shopDelivery  = isFull  ? false                    : s.shop_paid_delivery;
                const customerLabel = s.customer_name || s.retailer_name || '—';
                const productLabel  = s._type === 'quick' && s.product
                  ? s.product
                  : (s.items ? t('sales.itemsCountLabel', '{{count}} item(s)', { count: s.items.length }) : '—');

                return (
                  <tr key={s.sale_id ?? i} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="py-3 px-4 text-slate-400 font-mono text-xs">{s.sale_id}</td>
                    <td className="py-3 px-4 text-slate-300 font-medium">{customerLabel}</td>
                    <td className="py-3 px-4 text-slate-300 text-xs">{productLabel}</td>
                    <td className="py-3 px-4 text-slate-300 text-xs">{s.size || '—'}</td>

                    {/* Subtotal */}
                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(productTotal)}</td>

                    {/* Delivery */}
                    <td className="py-3 px-4 text-right">
                      {Number(deliveryCost) > 0 ? (
                        <span className="text-blue-400 font-medium">{formatETB(deliveryCost)}</span>
                      ) : shopDelivery ? (
                        <span className="text-blue-400 text-xs">{t('sales.freeDelivery', 'Free')} 🚚</span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                      {shopDelivery && (
                        <span className="ml-1 inline-block bg-blue-500/15 text-blue-400 text-xs px-1.5 py-0.5 rounded-full font-medium">
                          🚚 {t('sales.shopPaidTag', 'Shop-paid')}
                        </span>
                      )}
                    </td>

                    {/* Grand total — bold */}
                    <td className="py-3 px-4 text-right text-white font-semibold tabular-nums">{formatETB(grandTotal)}</td>

                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(paid)}</td>
                    <td className="py-3 px-4 text-slate-300 text-right">{formatETB(balance)}</td>

                    {/* Type / status badge */}
                    <td className="py-3 px-4 text-center">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        s._type === 'quick'          ? 'bg-blue-500/15 text-blue-400'
                        : s.status === 'completed'   ? 'bg-green-500/15 text-green-400'
                        : s.status === 'voided'      ? 'bg-red-500/15 text-red-400'
                                                     : 'bg-yellow-500/15 text-yellow-400'
                      }`}>
                        {s._type === 'quick' ? t('sales.typeQuick', 'quick') : t(`sales.status.${String(s.status || '').toLowerCase()}`, s.status)}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">{formatDateTime(s.created_at)}</td>
                    <td className="py-3 px-4">
                      {isFull && (
                        <button onClick={() => viewSale(s.sale_id)} className="text-red-400 hover:text-red-300 text-xs transition min-h-[44px]">
                          {t('common.view', 'View')}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPageShell>
  );
}
