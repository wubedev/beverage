import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CATEGORY_META } from '../../utils/productImages';

const CATEGORIES = [
  { id: 'All', labelKey: 'products.allCategories', label: 'All Beverages', accent: '#ef4444', fillBg: '#dc2626' },
  { id: 'Water', labelKey: 'store.catWaterShort', label: 'Water', accent: '#06b6d4', fillBg: '#0e7490', image: CATEGORY_META.Water.image },
  { id: 'Soft Drinks', labelKey: 'store.catSoftDrinksShort', label: 'Soft Drinks', accent: '#ef4444', fillBg: '#dc2626', image: CATEGORY_META['Soft Drinks'].image },
  { id: 'Juice', labelKey: 'store.catJuiceShort', label: 'Juice', accent: '#f59e0b', fillBg: '#b45309', image: CATEGORY_META.Juice.image },
];

export default function CategoryFilter({ currentCategory, onSelectCategory, categories = null }) {
  const { t } = useTranslation();
  const [, setSearchParams] = useSearchParams();

  const categoryItems = Array.isArray(categories) && categories.length > 0
    ? [
        CATEGORIES[0],
        ...categories.map((c) => {
          const name = typeof c === 'string' ? c : c.name;
          const preset = CATEGORIES.find((x) => x.id === name);
          return preset || {
            id: name,
            label: name,
            accent: '#3b82f6',
            fillBg: '#1d4ed8',
            image: CATEGORY_META[name]?.image || null,
          };
        }),
      ]
    : CATEGORIES;

  const handlePillClick = (catId) => {
    onSelectCategory(catId);
    if (catId === 'All') {
      setSearchParams({});
    } else {
      setSearchParams({ category: catId });
    }
  };

  return (
    <div className="sticky top-16 z-30 py-3.5 backdrop-blur-xl bg-white/85 dark:bg-slate-950/85 border-b border-slate-200 dark:border-slate-800/80 shadow-sm transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0" role="tablist" aria-label={t('products.category', 'Category')}>
          {categoryItems.map((cat) => {
            const isActive = currentCategory === cat.id;
            const displayLabel = cat.labelKey ? t(cat.labelKey, cat.label) : cat.label;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handlePillClick(cat.id)}
                data-cursor="button"
                data-cursor-accent={cat.accent}
                style={isActive ? { backgroundColor: cat.fillBg, boxShadow: `0 6px 22px ${cat.accent}45` } : undefined}
                className={`px-4 sm:px-5 py-2 min-h-[44px] rounded-full text-xs sm:text-sm font-bold tracking-wide transition-[transform,background-color,box-shadow,border-color] duration-250 active:scale-95 flex items-center gap-2 ${
                  isActive
                    ? 'text-white scale-[1.03] keep-white border border-transparent'
                    : 'bg-slate-100 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-500'
                }`}
              >
                {cat.image && (
                  <img
                    src={cat.image}
                    alt={displayLabel}
                    width={24}
                    height={24}
                    loading="lazy"
                    decoding="async"
                    className="w-6 h-6 rounded-full object-cover border border-white/30 shrink-0"
                  />
                )}
                <span>{displayLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
