import { useTranslation } from 'react-i18next';

export default function SupplierInfoCard({ supplier }) {
  const { t } = useTranslation();

  return (
    <div className="bg-slate-900/70 border border-white/5 rounded-2xl shadow-xl shadow-black/20 p-6">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h2 className="text-2xl font-bold text-white">{supplier.name}</h2>
          <p className="text-slate-400">{supplier.phone}</p>
        </div>
        <span className={`px-3 py-1 rounded-full text-sm font-semibold ${
          supplier.is_active ? 'bg-green-500/15 text-green-400 border border-green-500/20' : 'bg-red-500/15 text-red-400 border border-red-500/20'
        }`}>
          {supplier.is_active ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
        </span>
      </div>

      {supplier.email && (
        <p className="text-slate-300 mb-2">{supplier.email}</p>
      )}
      
      {supplier.address && (
        <p className="text-slate-300 mb-2">{supplier.address}</p>
      )}

      {supplier.categories && supplier.categories.length > 0 && (
        <div className="mt-4">
          <p className="text-sm text-slate-400 mb-2">{t('common.categories', 'Categories')}:</p>
          <div className="flex flex-wrap gap-2">
            {supplier.categories.map(cat => (
              <span key={cat.category_id} className="px-2 py-1 bg-blue-500/15 text-blue-300 border border-blue-500/20 rounded text-sm">
                {cat.category_name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
