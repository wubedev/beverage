import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ProductForm from '../../components/product/ProductForm';
import { getApiProduct, createApiProduct, updateApiProduct } from '../../services/api.service';
import BackButton from '../../components/common/BackButton';

export default function AddProductPage({ isEdit = false }) {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(isEdit);
  const [initialData, setInitialData] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (isEdit && id) {
      setInitialLoading(true);
      getApiProduct(id)
        .then((res) => {
          if (res.success && res.data) {
            setInitialData(res.data);
          } else {
            setError(res.message || t('products.failedToLoadOne', 'Failed to load product'));
          }
        })
        .catch((err) => {
          setError(err.message || t('products.errorLoadingOne', 'Error loading product'));
        })
        .finally(() => {
          setInitialLoading(false);
        });
    }
  }, [isEdit, id]);

  const handleSubmit = async (payload) => {
    setLoading(true);
    setError('');
    setSuccessMsg('');

    try {
      if (isEdit && id) {
        const { sizes: _ignored, ...updatePayload } = payload;
        const res = await updateApiProduct(id, updatePayload);
        if (res.success) {
          setSuccessMsg(t('products.updatedSuccess', 'Product "{{name}}" updated successfully!', { name: payload.name }));
          setTimeout(() => {
            navigate('/admin/products');
          }, 1200);
        } else {
          setError(res.message || t('products.failedToSave', 'Failed to save product'));
        }
      } else if (Array.isArray(payload.sizes) && payload.sizes.length > 1) {
        const { sizes, ...basePayload } = payload;
        const created = [];
        const failed = [];
        for (const sz of sizes) {
          try {
            const r = await createApiProduct({ ...basePayload, size: sz });
            if (r?.success) {
              created.push(sz);
            } else {
              failed.push(`${sz}: ${r?.message || t('common.failed', 'Failed')}`);
            }
          } catch (e) {
            failed.push(`${sz}: ${e.message || t('common.error', 'Error')}`);
          }
        }
        if (created.length > 0 && failed.length === 0) {
          setSuccessMsg(
            t('products.createdVariantsSuccess', 'Created {{count}} variants of "{{name}}" ({{variants}})!', {
              count: created.length,
              name: payload.name,
              variants: created.join(', '),
            })
          );
          setTimeout(() => {
            navigate('/admin/products');
          }, 1200);
        } else if (created.length > 0) {
          setSuccessMsg(t('products.createdPartial', 'Created {{variants}} for "{{name}}".', { variants: created.join(', '), name: payload.name }));
          setError(t('products.someSizesFailed', 'Some sizes failed: {{details}}', { details: failed.join(' | ') }));
        } else {
          setError(failed.join(' | ') || t('products.failedToSavePlural', 'Failed to save products'));
        }
      } else {
        const { sizes: _ignored, ...createPayload } = payload;
        const res = await createApiProduct(createPayload);
        if (res.success) {
          setSuccessMsg(t('products.createdSuccess', 'Product "{{name}}" created successfully!', { name: payload.name }));
          setTimeout(() => {
            navigate('/admin/products');
          }, 1200);
        } else {
          setError(res.message || t('products.failedToSave', 'Failed to save product'));
        }
      }
    } catch (err) {
      setError(err.message || t('products.networkErrorSave', 'Network error while saving product'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-100 py-8 px-4 sm:px-6 lg:px-8 overflow-hidden">
      {/* Background Glows & Ambience */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none -z-0" />
      <div className="absolute top-1/3 right-10 w-96 h-96 bg-sky-600/10 rounded-full blur-3xl pointer-events-none -z-0" />
      <div className="absolute bottom-10 left-1/3 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none -z-0" />

      <div className="relative max-w-4xl mx-auto z-10 space-y-6">
        <BackButton fallbackTo="/admin/products" />
        {/* Navigation / Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 mb-1.5">
              <Link to="/admin" className="hover:text-red-400 transition-colors">{t('navigation.admin', 'Admin')}</Link>
              <span>/</span>
              <Link to="/admin/products" className="hover:text-red-400 transition-colors">{t('navigation.adminProducts', 'Products')}</Link>
              <span>/</span>
              <span className="text-red-400 font-bold">{isEdit ? t('products.editProduct', 'Edit Product') : t('products.addNew', 'Add New')}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-3">
              <span>{isEdit ? `✏️ ${t('products.editProduct', 'Edit Product')}` : `✨ ${t('products.addNewProductTitle', 'Add New Product')}`}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-xl">
              {t('products.addPageSubtitle', 'Add beverage inventory with strict category enforcement: single size for Water & Juice, brand for Soft Drinks.')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/admin/products"
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 text-xs font-bold transition shadow-sm flex items-center gap-2 min-h-[44px]"
            >
              <span>←</span>
              <span>{t('products.backToProducts', 'Back to Products')}</span>
            </Link>
          </div>
        </div>

        {/* Feedback Alerts */}
        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-900 dark:bg-red-950/80 dark:border-red-800/80 dark:text-red-200 text-xs sm:text-sm flex items-start gap-3 shadow-xl shadow-red-950/10 dark:shadow-red-950/30 animate-shake">
            <span className="text-xl shrink-0">⚠️</span>
            <div className="flex-1 font-semibold leading-relaxed">{error}</div>
          </div>
        )}

        {successMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 dark:bg-emerald-950/80 dark:border-emerald-800/80 dark:text-emerald-200 text-xs sm:text-sm flex items-start gap-3 shadow-xl shadow-emerald-950/10 dark:shadow-emerald-950/30 animate-fadeIn">
            <span className="text-xl shrink-0">✅</span>
            <div className="flex-1 font-bold leading-relaxed">{successMsg}</div>
          </div>
        )}

        {/* Main Card Container */}
        <div className="rounded-3xl bg-slate-900/70 border border-slate-800/90 backdrop-blur-xl p-6 sm:p-8 md:p-10 shadow-2xl shadow-slate-950/80 ring-1 ring-white/5">
          {initialLoading ? (
            <div className="py-24 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <svg className="animate-spin h-10 w-10 text-red-500" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
              </svg>
              <p className="text-sm font-semibold tracking-wide text-slate-300">{t('products.loadingProductInfo', 'Loading product information...')}</p>
            </div>
          ) : (
            <ProductForm
              initialData={initialData}
              onSubmit={handleSubmit}
              onCancel={() => navigate('/admin/products')}
              loading={loading}
            />
          )}
        </div>
      </div>
    </div>
  );
}
