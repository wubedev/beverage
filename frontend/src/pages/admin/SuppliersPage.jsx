import { Fragment, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { listSuppliers, createSupplier, updateSupplier, listCategories, getSupplierAnalytics } from '../../services/api.service';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';
import { useAuth } from '../../context/AuthContext';
import { formatETB, formatDate } from '../../utils/format';

function ExpandedPurchaseDetails({ supplierId }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadPurchases();
  }, [supplierId]);

  async function loadPurchases() {
    try {
      setLoading(true);
      const result = await getSupplierAnalytics(supplierId);
      if (result.success) {
        setData(result.data);
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <tr>
        <td colSpan={8} className="py-4 px-8 bg-slate-800/30">
          <div className="text-slate-400 text-sm">{t('suppliers.loadingPurchaseDetails', 'Loading purchase details...')}</div>
        </td>
      </tr>
    );
  }

  if (error) {
    return (
      <tr>
        <td colSpan={8} className="py-4 px-8 bg-slate-800/30">
          <div className="text-red-400 text-sm">{t('common.error', 'Error')}: {error}</div>
        </td>
      </tr>
    );
  }

  if (!data || !data.purchases || data.purchases.length === 0) {
    return (
      <tr>
        <td colSpan={8} className="py-4 px-8 bg-slate-800/30">
          <div className="text-slate-400 text-sm">{t('suppliers.noPurchasesForSupplier', 'No purchases found for this supplier.')}</div>
        </td>
      </tr>
    );
  }

  const { purchases } = data;

  return (
    <tr>
      <td colSpan={8} className="py-4 px-8 bg-slate-800/30">
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-slate-300 mb-3">
            {t('suppliers.purchaseHistoryCount', 'Purchase History ({{count}} transactions)', { count: purchases.length })}
          </h4>
          <div className="overflow-x-auto rounded-lg border border-white/10">
            <table className="w-full text-xs">
              <thead className="bg-slate-900/60">
                <tr>
                  <th className="py-2 px-3 text-left text-slate-400 font-medium">{t('common.date', 'Date')}</th>
                  <th className="py-2 px-3 text-left text-slate-400 font-medium">{t('common.products', 'Products')}</th>
                  <th className="py-2 px-3 text-right text-slate-400 font-medium">{t('common.total', 'Total')}</th>
                  <th className="py-2 px-3 text-right text-slate-400 font-medium">{t('sales.paid', 'Paid')}</th>
                  <th className="py-2 px-3 text-right text-slate-400 font-medium">{t('common.balance', 'Balance')}</th>
                  <th className="py-2 px-3 text-left text-slate-400 font-medium">{t('common.method', 'Method')}</th>
                  <th className="py-2 px-3 text-left text-slate-400 font-medium">{t('common.status', 'Status')}</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((purchase) => (
                  <tr key={purchase.purchase_id} className="border-t border-white/5 hover:bg-white/5">
                    <td className="py-2 px-3 text-slate-300">
                      {formatDate(purchase.date)}
                    </td>
                    <td className="py-2 px-3 text-slate-300">
                      {purchase.items && purchase.items.length > 0 ? (
                        <div className="space-y-1">
                          {purchase.items.slice(0, 2).map((item, itemIdx) => (
                            <div key={itemIdx} className="flex items-center gap-2">
                              <span className="font-medium">{item.product_name}</span>
                              {item.size && <span className="text-slate-500">{item.size}</span>}
                              <span className="text-slate-500">× {item.quantity}</span>
                              <span className="text-slate-500">@ {formatETB(item.unit_cost)}</span>
                            </div>
                          ))}
                          {purchase.items.length > 2 && (
                            <div className="text-slate-500 italic">{t('suppliers.plusMoreItems', '+ {{count}} more items', { count: purchase.items.length - 2 })}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-medium text-slate-300">{formatETB(purchase.total)}</td>
                    <td className="py-2 px-3 text-right text-slate-300">{formatETB(purchase.amount_paid)}</td>
                    <td className="py-2 px-3 text-right">
                      {purchase.balance > 0 ? (
                        <span className="text-red-400 font-semibold">{formatETB(purchase.balance)}</span>
                      ) : (
                        <span className="text-green-400">{t('sales.paid', 'Paid')}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-slate-300">
                      {purchase.payment_method ? t(`pos.${purchase.payment_method}`, purchase.payment_method) : <span className="text-slate-500">—</span>}
                    </td>
                    <td className="py-2 px-3">
                      {purchase.payment_status === 'paid' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-green-500/15 text-green-400">{t('sales.paid', 'Paid')}</span>
                      )}
                      {purchase.payment_status === 'partial' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-yellow-500/15 text-yellow-400">{t('sales.partial', 'Partial')}</span>
                      )}
                      {purchase.payment_status === 'unpaid' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-400">{t('sales.unpaid', 'Unpaid')}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </td>
    </tr>
  );
}

export default function SuppliersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  const [items, setItems]           = useState([]);
  const [categories, setCategories] = useState([]);
  const [showForm, setShowForm]     = useState(false);
  const [form, setForm]             = useState({ name: '', phone: '', email: '', address: '', category_ids: [] });
  const [editId, setEditId]         = useState(null);
  const [error, setError]           = useState('');
  const [q, setQ]                   = useState('');
  const [searching, setSearching]   = useState(false);
  const [expandedSupplier, setExpandedSupplier] = useState(null);

  const load = async (search = q) => {
    const [sRes, cRes] = await Promise.all([listSuppliers(search, !isStaff), listCategories()]);
    if (sRes.success) setItems(sRes.data);
    if (cRes.success) setCategories(cRes.data);
  };
  useEffect(() => { load(''); }, []);

  const handleSearch = async (e) => {
    e.preventDefault();
    setSearching(true);
    await load(q);
    setSearching(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const data = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      address: form.address.trim() || null,
      category_ids: form.category_ids.length > 0 ? form.category_ids : undefined,
    };
    const res = editId ? await updateSupplier(editId, data) : await createSupplier(data);
    if (res.success) {
      load(q);
      setShowForm(false);
      setEditId(null);
      setForm({ name: '', phone: '', email: '', address: '', category_ids: [] });
    } else {
      setError(res.message);
    }
  };

  const toggleCategory = (catId) => {
    setForm(f => ({
      ...f,
      category_ids: f.category_ids.includes(catId)
        ? f.category_ids.filter(id => id !== catId)
        : [...f.category_ids, catId]
    }));
  };

  const toggleExpand = (supplierId) => {
    setExpandedSupplier(expandedSupplier === supplierId ? null : supplierId);
  };

  return (
    <AdminPageShell accent="#14b8a6">
      <PageHeader
        title={t('navigation.suppliers', 'Suppliers')}
        subtitle={t('suppliers.subtitle', 'Vendor management with purchase details')}
        fallbackTo="/admin"
        action={!isStaff && (
          <button
            type="button"
            onClick={() => {
              setError('');
              setEditId(null);
              setForm({ name: '', phone: '', email: '', address: '', category_ids: [] });
              setShowForm(!showForm);
            }}
            className={showForm
              ? 'bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]'
              : 'bg-teal-500 hover:bg-teal-600 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]'
            }
          >
            {showForm ? t('common.cancel', 'Cancel') : `+ ${t('suppliers.addSupplier', 'Add Supplier')}`}
          </button>
        )}
      />

      {/* Search bar */}
      <form onSubmit={handleSearch} className="flex gap-2 mb-5">
        <input
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={t('suppliers.searchPlaceholder', 'Search by name or phone…')}
          className="flex-1 bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500/50 min-h-[44px]"
        />
        <button
          type="submit"
          disabled={searching}
          className="bg-teal-500 hover:bg-teal-600 disabled:opacity-50 text-white keep-white px-4 py-2 rounded-lg text-sm font-medium transition min-h-[44px]"
        >
          {searching ? '…' : t('common.search', 'Search')}
        </button>
        {q && (
          <button type="button" onClick={() => { setQ(''); load(''); }}
            className="bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-3 py-2 rounded-lg text-sm transition min-h-[44px]">
            {t('common.clear', 'Clear')}
          </button>
        )}
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-slate-900/60 border border-white/5 p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3 shadow-xl shadow-black/20"
        >
          <input
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
            placeholder={`${t('common.name', 'Name')} *`}
            required
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500/50 focus:ring-1 focus:ring-teal-500/30"
          />
          <input
            value={form.phone}
            onChange={e => setForm({ ...form, phone: e.target.value })}
            placeholder={t('suppliers.phonePlaceholder', 'Phone (unique identifier)')}
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500/50 focus:ring-1 focus:ring-teal-500/30"
          />
          <input
            value={form.email}
            onChange={e => setForm({ ...form, email: e.target.value })}
            placeholder={t('common.email', 'Email')}
            type="email"
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500/50 focus:ring-1 focus:ring-teal-500/30"
          />
          <input
            value={form.address}
            onChange={e => setForm({ ...form, address: e.target.value })}
            placeholder={t('common.address', 'Address')}
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-teal-500/50 focus:ring-1 focus:ring-teal-500/30"
          />
          <div className="col-span-1 sm:col-span-2">
            <p className="text-sm font-medium text-slate-300 mb-2">{t('common.categories', 'Categories')}:</p>
            <div className="flex flex-wrap gap-3">
              {categories.map(c => (
                <label key={c.category_id} className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.category_ids.includes(c.category_id)}
                    onChange={() => toggleCategory(c.category_id)}
                    className="rounded bg-slate-800 border-white/10 text-teal-500 focus:ring-teal-500 focus:ring-offset-slate-900"
                  />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="col-span-1 sm:col-span-2 flex items-center gap-3">
            <button
              type="submit"
              className="bg-teal-500 hover:bg-teal-600 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            >
              {editId ? t('common.update', 'Update') : t('common.create', 'Create')}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditId(null);
                setForm({ name: '', phone: '', email: '', address: '', category_ids: [] });
              }}
              className="bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-2xl bg-slate-900/70 border border-white/5 shadow-xl shadow-black/20">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-900/60 border-b border-white/10">
            <tr>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.name', 'Name')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.phone', 'Phone')}</th>
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.categories', 'Categories')}</th>
              {!isStaff && (
                <>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('suppliers.totalPurchased', 'Total Purchased')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('suppliers.totalPaid', 'Total Paid')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('suppliers.outstanding', 'Outstanding')}</th>
                </>
              )}
              <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('common.active', 'Active')}</th>
              {!isStaff && (
                <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.actions', 'Actions')}</th>
              )}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={isStaff ? 4 : 8} className="py-6 px-4 text-center text-slate-400">
                  {t('suppliers.noSuppliersFound', 'No suppliers found')}
                </td>
              </tr>
            ) : (
              items.map(i => (
                <Fragment key={i.supplier_id}>
                  <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="py-3 px-4 font-medium">
                      {isStaff ? (
                        <span className="text-slate-200">{i.name}</span>
                      ) : (
                        <Link to={`/admin/suppliers/${i.supplier_id}`} className="text-teal-400 hover:text-teal-300 hover:underline transition-colors">
                          {i.name}
                        </Link>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-300 font-mono text-xs">
                      {i.phone && !String(i.phone).startsWith('unknown-') ? i.phone : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{i.categories?.map(c => c.name).join(', ') || '—'}</td>
                    {!isStaff && (
                      <>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-300">
                          {formatETB(i.total_purchased || 0)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums text-slate-300">
                          {formatETB(i.total_paid || 0)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {Number(i.outstanding_debt || i.outstanding) > 0 ? (
                            <span className="text-red-400 font-semibold">{formatETB(i.outstanding_debt || i.outstanding)}</span>
                          ) : (
                            <span className="text-green-400 text-xs">{t('sales.paid', 'Paid')}</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-3 px-4 text-center">
                      {i.is_active ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/15 text-green-400 border border-green-500/20">{t('common.active', 'Active')}</span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/15 text-red-400 border border-red-500/20">{t('common.inactive', 'Inactive')}</span>
                      )}
                    </td>
                    {!isStaff && (
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center gap-2 justify-end">
                          <button
                            onClick={() => toggleExpand(i.supplier_id)}
                            className="text-teal-400 hover:text-teal-300 text-xs font-medium transition min-h-[44px] inline-flex items-center gap-1"
                          >
                            {expandedSupplier === i.supplier_id ? (
                              <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                                </svg>
                                {t('common.hide', 'Hide')}
                              </>
                            ) : (
                              <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                                {t('common.details', 'Details')}
                              </>
                            )}
                          </button>
                          <Link
                            to={`/admin/suppliers/${i.supplier_id}`}
                            className="text-teal-400 hover:text-teal-300 text-xs font-medium transition min-h-[44px] inline-flex items-center"
                          >
                            {t('common.view', 'View')}
                          </Link>
                          <button
                            onClick={() => {
                              setEditId(i.supplier_id);
                              setForm({
                                name: i.name,
                                phone: i.phone && !String(i.phone).startsWith('unknown-') ? i.phone : '',
                                email: i.email || '',
                                address: i.address || '',
                                category_ids: i.categories?.map(c => c.category_id) || []
                              });
                              setShowForm(true);
                            }}
                            className="text-slate-400 hover:text-white text-xs font-medium transition min-h-[44px] inline-flex items-center"
                          >
                            {t('common.edit', 'Edit')}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                  {!isStaff && expandedSupplier === i.supplier_id && (
                    <ExpandedPurchaseDetails supplierId={i.supplier_id} />
                  )}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AdminPageShell>
  );
}
