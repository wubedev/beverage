import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import DynamicPurchaseForm from '../../components/DynamicPurchaseForm';
import { listPurchases, getPurchase, voidPurchase, recordPurchasePayment } from '../../services/api.service';
import { formatETB, formatDateTime } from '../../utils/format';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';

export default function PurchasesPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  const [purchases, setPurchases] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loadingList, setLoadingList] = useState(true);

  // Quick payment modal state for recording payment directly from table or details
  const [paymentModalPurchase, setPaymentModalPurchase] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState('');
  const [paying, setPaying] = useState(false);
  const [paySuccessMsg, setPaySuccessMsg] = useState('');

  const load = useCallback(async () => {
    setLoadingList(true);
    const pRes = await listPurchases().catch(() => ({ success: false, data: [] }));
    if (pRes.success) {
      setPurchases(pRes.data);
    } else {
      setPurchases([]);
    }
    setLoadingList(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const viewPurchase = async id => {
    const res = await getPurchase(id);
    if (res.success) setSelected(res.data);
  };

  const openPaymentModal = (purchase) => {
    setPaymentModalPurchase(purchase);
    setPayAmount(String(Number(purchase.balance || 0).toFixed(2)));
    setPayMethod('cash');
    setPayRef('');
    setPayError('');
  };

  const closePaymentModal = () => {
    setPaymentModalPurchase(null);
    setPayAmount('');
    setPayRef('');
    setPayError('');
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentModalPurchase) return;
    setPayError('');
    setPaying(true);
    try {
      const res = await recordPurchasePayment(paymentModalPurchase.purchase_id, {
        amount: parseFloat(payAmount),
        method: payMethod,
        reference: payRef.trim() || undefined,
      });

      if (res.success) {
        setPaySuccessMsg(t('purchases.paymentRecordedSuccess', 'Payment of {{amount}} recorded for Purchase #{{id}}.', { amount: formatETB(payAmount), id: paymentModalPurchase.purchase_id }));
        closePaymentModal();
        await load();
        if (selected && selected.purchase_id === paymentModalPurchase.purchase_id) {
          const updated = await getPurchase(selected.purchase_id);
          if (updated.success) setSelected(updated.data);
        }
        setTimeout(() => setPaySuccessMsg(''), 5000);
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
    const res = await voidPurchase(id, { reason });
    if (res.success) { 
      load(); 
      setSelected(null); 
    } else {
      alert(res.message);
    }
  };

  /* ── Detail view ────────────────────────────────────────────────── */
  if (selected) return (
    <AdminPageShell accent="#3b82f6">
      <div className="max-w-4xl mx-auto space-y-4">
        <div>
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="text-sm text-blue-400 hover:text-blue-300 font-medium inline-flex items-center gap-1 min-h-[36px]"
          >
            ← {t('purchases.backToHistory', 'Back to Purchases History')}
          </button>
        </div>
        <PageHeader 
          title={t('purchases.purchaseNumberTitle', 'Purchase #{{id}}', { id: selected.purchase_id })} 
          subtitle={t('purchases.detailSubtitle', 'Detailed purchase breakdown and payments ledger')} 
          showBack={false}
        />

        <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('suppliers.supplierCol', 'Supplier')}</span>
              <span className="text-white font-medium text-base">{selected.supplier_name || '—'}</span>
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('purchases.purchasedBy', 'Purchased By')}</span>
              <span className="text-slate-300 text-sm">{selected.purchased_by_name || '—'}</span>
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('common.status', 'Status')}</span>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold mt-1 ${
                selected.status === 'completed' ? 'bg-green-500/15 text-green-400 border border-green-500/30'
                : selected.status === 'voided' ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
              }`}>
                {t(`sales.status.${String(selected.status || '').toLowerCase()}`, selected.status)}
              </span>
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('common.date', 'Date')}</span>
              <span className="text-slate-300 text-xs">{formatDateTime(selected.created_at)}</span>
            </div>
          </div>

          {!isStaff && (
            <div className="grid grid-cols-3 gap-4 pt-4 mt-4 border-t border-white/5 text-sm">
              <div>
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('pos.grandTotal', 'Grand Total')}</span>
                <span className="text-lg font-bold text-white tabular-nums">{formatETB(selected.total_cost)}</span>
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('purchases.amountPaid', 'Amount Paid')}</span>
                <span className="text-lg font-bold text-green-400 tabular-nums">{formatETB(selected.amount_paid)}</span>
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">{t('purchases.outstandingBalance', 'Outstanding Balance')}</span>
                <span className={`text-lg font-bold tabular-nums ${Number(selected.balance) > 0 ? 'text-red-400' : 'text-slate-400'}`}>
                  {formatETB(selected.balance)}
                </span>
              </div>
            </div>
          )}

          {selected.notes && (
            <p className="text-slate-300 mt-4 text-xs border-t border-white/5 pt-3">
              <span className="text-slate-400 font-semibold">{t('common.notes', 'Notes')}:</span> {selected.notes}
            </p>
          )}
        </div>

        {/* Purchase Items */}
        {selected.items?.length > 0 && (
          <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5">
            <h2 className="font-bold mb-3 text-white text-sm">{t('purchases.purchasedItems', 'Purchased Items')}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-800/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">{t('products.productName', 'Product')}</th>
                    <th className="py-2.5 px-3">{t('products.size', 'Size')}</th>
                    <th className="py-2.5 px-3 text-right">{t('orders.quantity', 'Quantity')}</th>
                    <th className="py-2.5 px-3 text-center">{t('stock.unitCol', 'Unit')}</th>
                    {!isStaff && (
                      <>
                        <th className="py-2.5 px-3 text-right">{t('purchases.costPerUnit', 'Cost / Unit')}</th>
                        <th className="py-2.5 px-3 text-right">{t('purchases.lineTotal', 'Line Total')}</th>
                      </>
                    )}
                    <th className="py-2.5 px-3">{t('reports.expiryDateCol', 'Expiry Date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.items.map(i => (
                    <tr key={i.item_id} className="border-b border-white/5 hover:bg-white/5">
                      <td className="py-2.5 px-3 text-white font-medium">{i.product_name}</td>
                      <td className="py-2.5 px-3 text-slate-300">{i.size || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-300 text-right">{i.quantity}</td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="px-2 py-0.5 rounded text-xs bg-slate-800 text-slate-300 border border-white/10">
                          {i.purchase_unit || 'Crate'}
                        </span>
                      </td>
                      {!isStaff && (
                        <>
                          <td className="py-2.5 px-3 text-slate-300 text-right">{formatETB(i.unit_cost)}</td>
                          <td className="py-2.5 px-3 text-white font-semibold text-right">{formatETB(i.line_total)}</td>
                        </>
                      )}
                      <td className="py-2.5 px-3 text-slate-400 text-xs">{formatDateTime(i.expiry_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Payments History */}
        {!isStaff && selected.payments?.length > 0 && (
          <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5">
            <h2 className="font-bold mb-3 text-white text-sm">{t('purchases.paymentLedgerRecords', 'Payment Ledger Records')}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-800/60 border-b border-white/10 text-xs text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">{t('common.date', 'Date')}</th>
                    <th className="py-2.5 px-3 text-right">{t('sales.amountCol', 'Amount')}</th>
                    <th className="py-2.5 px-3 text-center">{t('pos.methodLabel', 'Method')}</th>
                    <th className="py-2.5 px-3">{t('stock.col.reference', 'Reference')}</th>
                    <th className="py-2.5 px-3">{t('purchases.recordedBy', 'Recorded By')}</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.payments.map(p => (
                    <tr key={p.payment_id} className="border-b border-white/5 hover:bg-white/5">
                      <td className="py-2.5 px-3 text-slate-300 text-xs">{formatDateTime(p.created_at)}</td>
                      <td className="py-2.5 px-3 text-green-400 font-semibold text-right">{formatETB(p.amount)}</td>
                      <td className="py-2.5 px-3 text-slate-300 text-center uppercase text-xs">{p.method}</td>
                      <td className="py-2.5 px-3 text-slate-400 text-xs font-mono">{p.reference || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-300 text-xs">{p.recorded_by_name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {!isStaff && (
          <div className="flex gap-3 pt-2">
            {selected.status === 'completed' && Number(selected.balance) > 0 && (
              <button
                type="button"
                onClick={() => openPaymentModal(selected)}
                className="bg-green-600 hover:bg-green-500 text-white keep-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-green-600/20 transition-all min-h-[44px]"
              >
                {t('purchases.recordPaymentDue', 'Record Payment ({{amount}} Due)', { amount: formatETB(selected.balance) })}
              </button>
            )}

            {selected.status === 'completed' && (
              <button 
                onClick={() => handleVoid(selected.purchase_id)} 
                className="bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 rounded-xl px-4 py-2.5 text-sm font-semibold transition min-h-[44px]"
              >
                {t('purchases.voidPurchase', 'Void Purchase')}
              </button>
            )}
          </div>
        )}
      </div>
    </AdminPageShell>
  );

  /* ── Main List view ──────────────────────────────────────────────────── */
  return (
    <AdminPageShell accent="#3b82f6">
      <div className="max-w-6xl mx-auto space-y-6">
        <PageHeader 
          title={t('navigation.purchases', 'Purchases')} 
          subtitle={isStaff ? t('purchases.staffSubtitle', 'Supplier deliveries & inventory intake') : t('purchases.adminSubtitle', 'Supplier orders, inventory intake & payments')} 
          fallbackTo="/admin" 
        />

        {paySuccessMsg && (
          <div className="p-4 rounded-xl bg-green-500/10 border border-green-500/30 text-green-300 text-sm font-medium">
            ✓ {paySuccessMsg}
          </div>
        )}

        {/* 1. Dynamic Purchase Form */}
        <div className="rounded-2xl bg-slate-900/80 border border-white/5 p-6">
          <DynamicPurchaseForm onSuccess={load} />
        </div>

        {/* 2. Purchase History Table */}
        <div className="rounded-2xl bg-slate-900/80 border border-white/5 p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white">{t('purchases.purchaseHistoryTitle', 'Purchase History')}</h2>
              <p className="text-xs text-slate-400">{t('purchases.purchaseHistorySub', 'Complete record of supplier intakes and payments.')}</p>
            </div>
            <button
              type="button"
              onClick={load}
              className="text-xs text-blue-400 hover:text-blue-300 font-semibold px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20"
            >
              ↻ {t('purchases.refreshHistory', 'Refresh History')}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-800/60 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">{t('suppliers.supplierCol', 'Supplier')}</th>
                  <th className="py-3 px-3">{t('common.date', 'Date')}</th>
                  <th className="py-3 px-3">{t('orders.itemsTitle', 'Items')}</th>
                  {!isStaff && (
                    <>
                      <th className="py-3 px-3 text-right">{t('orders.total', 'Total')}</th>
                      <th className="py-3 px-3 text-right">{t('receipts.paidLabel', 'Paid')}</th>
                      <th className="py-3 px-3 text-right">{t('purchases.outstandingCol', 'Outstanding')}</th>
                      <th className="py-3 px-3 text-center">{t('purchases.paymentStatusCol', 'Payment Status')}</th>
                    </>
                  )}
                  <th className="py-3 px-3 text-center">{t('common.status', 'Status')}</th>
                  <th className="py-3 px-3 text-center">{t('common.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {loadingList ? (
                  <tr>
                    <td colSpan={isStaff ? 6 : 10} className="py-8 text-center text-slate-400">{t('purchases.loadingRecords', 'Loading purchase records…')}</td>
                  </tr>
                ) : purchases.length === 0 ? (
                  <tr>
                    <td colSpan={isStaff ? 6 : 10} className="py-8 text-center text-slate-400">{t('purchases.noPurchasesYet', 'No purchases recorded yet.')}</td>
                  </tr>
                ) : (
                  purchases.map(p => {
                    const hasBalance = Number(p.balance) > 0;
                    const itemsSummary = p.items && p.items.length > 0
                      ? (p.items.length === 1
                          ? `${p.items[0].product_name} (${p.items[0].quantity} ${p.items[0].purchase_unit || 'Crate'})`
                          : t('purchases.itemsUnitsSummary', '{{items}} items ({{units}} units)', {
                              items: p.items.length,
                              units: p.items.reduce((s, it) => s + Number(it.quantity || 0), 0),
                            }))
                      : '—';

                    return (
                      <tr key={p.purchase_id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                        <td className="py-3 px-3 text-slate-400 font-mono text-xs font-semibold">#{p.purchase_id}</td>
                        <td className="py-3 px-3 font-medium text-white">{p.supplier_name || '—'}</td>
                        <td className="py-3 px-3 text-slate-400 text-xs whitespace-nowrap">{formatDateTime(p.created_at)}</td>
                        <td className="py-3 px-3 text-slate-300 text-xs">{itemsSummary}</td>
                        {!isStaff && (
                          <>
                            <td className="py-3 px-3 text-right font-bold text-white tabular-nums">{formatETB(p.total_cost)}</td>
                            <td className="py-3 px-3 text-right text-green-400 tabular-nums">{formatETB(p.amount_paid)}</td>
                            <td className="py-3 px-3 text-right tabular-nums">
                              {hasBalance ? (
                                <span className="text-red-400 font-semibold">{formatETB(p.balance)}</span>
                              ) : (
                                <span className="text-slate-400">0.00 ETB</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                p.payment_status === 'paid' ? 'bg-green-500/15 text-green-400 border border-green-500/30'
                                : p.payment_status === 'partial' ? 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                                : 'bg-red-500/15 text-red-400 border border-red-500/30'
                              }`}>
                                {p.payment_status === 'paid' ? t('purchases.payPaid', 'Paid') : p.payment_status === 'partial' ? t('purchases.payPartial', 'Partial') : t('purchases.payUnpaid', 'Unpaid')}
                              </span>
                            </td>
                          </>
                        )}
                        <td className="py-3 px-3 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            p.status === 'completed' ? 'bg-green-500/15 text-green-400'
                            : p.status === 'voided' ? 'bg-red-500/15 text-red-400'
                            : 'bg-slate-700 text-slate-300'
                          }`}>
                            {t(`sales.status.${String(p.status || '').toLowerCase()}`, p.status)}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center space-x-2">
                          <button
                            type="button"
                            onClick={() => viewPurchase(p.purchase_id)}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition"
                          >
                            {t('common.view', 'View')}
                          </button>
                          {!isStaff && p.status === 'completed' && hasBalance && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(p)}
                              className="px-2.5 py-1 text-xs font-semibold rounded bg-green-500/10 text-green-400 hover:bg-green-500/20 transition"
                            >
                              {t('sales.recordPaymentBtn', 'Record Payment')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Payment Modal */}
        {paymentModalPurchase && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <div className="bg-slate-900 border border-white/10 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="font-bold text-white text-base">
                  {t('purchases.recordSupplierPayment', 'Record Supplier Payment')}
                </h3>
                <button
                  type="button"
                  onClick={closePaymentModal}
                  className="text-slate-400 hover:text-white text-sm"
                >
                  ✕
                </button>
              </div>

              <div className="bg-slate-800/60 rounded-xl p-3 border border-white/5 space-y-1 text-xs text-slate-300">
                <p><strong>{t('purchases.purchaseColon', 'Purchase:')}</strong> #{paymentModalPurchase.purchase_id} ({paymentModalPurchase.supplier_name})</p>
                <p><strong>{t('purchases.totalCostColon', 'Total Cost:')}</strong> {formatETB(paymentModalPurchase.total_cost)}</p>
                <p><strong>{t('purchases.alreadyPaidColon', 'Already Paid:')}</strong> {formatETB(paymentModalPurchase.amount_paid)}</p>
                <p className="text-red-400 font-bold text-sm pt-1">
                  <strong>{t('purchases.remainingBalanceColon', 'Remaining Balance:')}</strong> {formatETB(paymentModalPurchase.balance)}
                </p>
              </div>

              {payError && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                  {payError}
                </div>
              )}

              <form onSubmit={handleRecordPayment} className="space-y-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {t('purchases.paymentAmountRequired', 'Payment Amount (ETB) *')}
                    </label>
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(Number(paymentModalPurchase.balance || 0).toFixed(2)))}
                      className="text-xs text-blue-400 hover:text-blue-300 font-semibold"
                    >
                      {t('sales.fillBalanceBtn', 'Fill Balance ({{amount}})', { amount: formatETB(paymentModalPurchase.balance) })}
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={Number(paymentModalPurchase.balance)}
                    required
                    value={payAmount}
                    onChange={e => setPayAmount(e.target.value)}
                    className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      {t('purchases.paymentMethodRequired', 'Payment Method *')}
                    </label>
                    <select
                      value={payMethod}
                      onChange={e => setPayMethod(e.target.value)}
                      className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="cash">{t('pos.methodCash', 'Cash')}</option>
                      <option value="bank">{t('pos.methodBank', 'Bank Transfer')}</option>
                      <option value="mobile">{t('pos.methodMobile', 'Mobile Money')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">
                      {t('stock.col.reference', 'Reference')}
                    </label>
                    <input
                      type="text"
                      value={payRef}
                      onChange={e => setPayRef(e.target.value)}
                      placeholder={payMethod === 'cash' ? t('common.optional', 'Optional') : t('common.requiredStar', 'Required *')}
                      required={payMethod === 'bank' || payMethod === 'mobile'}
                      className="w-full bg-slate-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closePaymentModal}
                    className="px-4 py-2 rounded-lg text-slate-300 hover:text-white text-xs font-semibold bg-slate-800"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={paying}
                    className="px-5 py-2 rounded-lg text-white keep-white text-xs font-bold bg-green-600 hover:bg-green-500 disabled:opacity-50"
                  >
                    {paying ? t('sales.recording', 'Recording...') : t('sales.recordPaymentBtn', 'Record Payment')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminPageShell>
  );
}
