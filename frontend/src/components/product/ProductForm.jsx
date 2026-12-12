import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { normalizeDriveUrl } from '../../utils/driveImage';
import { getProductImage } from '../../utils/productImages';
import { listCategories, listBrands, createBrand, createCategory } from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';

export default function ProductForm({
  initialData = null,
  onSubmit,
  onCancel,
  loading = false,
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  // State for catalogue data from API
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingBrands, setLoadingBrands] = useState(false);
  const [catalogueError, setCatalogueError] = useState(null);

  // Inline Add New Category state (Admin only - requires Category Name + Brand Name)
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryBrandName, setNewCategoryBrandName] = useState('');
  const [newCategoryUnit, setNewCategoryUnit] = useState('Crate');
  const [newCategoryRequiresSize, setNewCategoryRequiresSize] = useState(false);
  const [newCategorySizesText, setNewCategorySizesText] = useState('0.25L, 0.5L, 1L, 2L');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categorySaveError, setCategorySaveError] = useState('');

  // Inline Add New Brand state (Admin only)
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);
  const [brandSaveError, setBrandSaveError] = useState('');

  // Form state
  const [categoryId, setCategoryId] = useState(initialData?.category_id || null);
  const [brandId, setBrandId] = useState(initialData?.brand_id || null);
  const [name, setName] = useState(initialData?.name || '');
  const [nameTouched, setNameTouched] = useState(Boolean(initialData?.name));
  const [size, setSize] = useState(initialData?.size || '');
  const [selectedSizes, setSelectedSizes] = useState(
    initialData?.size ? [initialData.size] : []
  );
  const [customSize, setCustomSize] = useState('');
  const [container, setContainer] = useState(initialData?.container || 'pet');
  const [price, setPrice] = useState(initialData?.price ?? initialData?.unit_price ?? '');
  const [imageUrl, setImageUrl] = useState(initialData?.image_url || '');
  const [description, setDescription] = useState(initialData?.description || '');
  const [active, setActive] = useState(initialData?.active ?? initialData?.is_active ?? true);
  const [imageError, setImageError] = useState(false);
  const [errors, setErrors] = useState({});

  // Load categories on mount
  useEffect(() => {
    loadCategories();
  }, []);

  // Load brands when category changes
  useEffect(() => {
    if (categoryId) {
      loadBrands(categoryId);
    } else {
      setBrands([]);
      setBrandId(null);
    }
  }, [categoryId]);

  const loadCategories = async () => {
    setLoadingCategories(true);
    setCatalogueError(null);
    try {
      const res = await listCategories();
      if (!res?.success) throw new Error(res?.message || 'Failed to load categories');
      const allCats = res.data || [];
      const visibleCats = initialData ? allCats : allCats.filter((c) => c.is_active !== false);
      setCategories(visibleCats);

      if (initialData?.category_id && !categoryId) {
        setCategoryId(initialData.category_id);
      }
    } catch (error) {
      console.error('Failed to load categories:', error);
      setCatalogueError('Failed to load categories. Please refresh the page.');
    } finally {
      setLoadingCategories(false);
    }
  };

  const loadBrands = async (catId) => {
    setLoadingBrands(true);
    try {
      const res = await listBrands();
      if (!res?.success) throw new Error(res?.message || 'Failed to load brands');
      const filtered = (res.data || []).filter(
        (b) => Number(b.category_id) === Number(catId) && (initialData ? true : b.is_active !== false)
      );
      setBrands(filtered);

      if (brandId && Number(initialData?.category_id) !== Number(catId)) {
        setBrandId(null);
      }
    } catch (error) {
      console.error('Failed to load brands:', error);
      setBrands([]);
    } finally {
      setLoadingBrands(false);
    }
  };

  const handleCreateCategoryInline = async () => {
    if (!isAdmin) return;
    const cleanCat = newCategoryName.trim();
    const cleanBrand = newCategoryBrandName.trim();
    if (!cleanCat) {
      setCategorySaveError('Category name is required');
      return;
    }
    if (!cleanBrand) {
      setCategorySaveError('Brand name is required when adding a new category');
      return;
    }
    const parsedSizes = newCategoryRequiresSize
      ? newCategorySizesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    if (newCategoryRequiresSize && parsedSizes.length === 0) {
      setCategorySaveError('Enter at least one size (e.g. 0.5L, 1L) or disable Requires Size');
      return;
    }

    setSavingCategory(true);
    setCategorySaveError('');
    try {
      const catRes = await createCategory({
        name: cleanCat,
        category_unit: newCategoryUnit,
        requires_size: newCategoryRequiresSize,
        allowed_sizes: parsedSizes,
        default_container: newCategoryUnit === 'Dozen' ? 'pet' : 'glass',
      });
      if (!catRes?.success || !catRes.data) {
        setCategorySaveError(catRes?.message || 'Failed to create category');
        return;
      }
      const createdCat = catRes.data;
      const brandRes = await createBrand({
        name: cleanBrand,
        category_id: Number(createdCat.category_id),
      });
      await loadCategories();
      setCategoryId(createdCat.category_id);
      if (createdCat.requires_size && createdCat.allowed_sizes?.length) {
        const defSize = createdCat.allowed_sizes.includes('1L') ? '1L' : createdCat.allowed_sizes[0];
        setSize(defSize);
        setSelectedSizes([defSize]);
      } else {
        setSize('');
        setSelectedSizes([]);
        setCustomSize('');
      }
      setContainer(createdCat.default_container || 'pet');
      await loadBrands(createdCat.category_id);
      if (brandRes?.success && brandRes.data) {
        setBrandId(brandRes.data.brand_id);
      } else {
        setCategorySaveError(brandRes?.message || 'Category created, but brand creation failed');
        return;
      }
      setNewCategoryName('');
      setNewCategoryBrandName('');
      setShowAddCategory(false);
      setErrors((errs) => ({ ...errs, category_id: undefined, brand_id: undefined }));
    } catch (err) {
      setCategorySaveError(err.message || 'Network error creating category');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleCreateBrandInline = async () => {
    if (!isAdmin || !categoryId) return;
    const clean = newBrandName.trim();
    if (!clean) {
      setBrandSaveError('Brand name is required');
      return;
    }
    setSavingBrand(true);
    setBrandSaveError('');
    try {
      const res = await createBrand({ name: clean, category_id: Number(categoryId) });
      if (res?.success && res.data) {
        await loadBrands(categoryId);
        setBrandId(res.data.brand_id);
        if (!initialData && needsSize && !nameTouched && selectedCategory) {
          setName(`${res.data.name} ${selectedCategory.name}`);
        }
        setNewBrandName('');
        setShowAddBrand(false);
        setErrors((errs) => ({ ...errs, brand_id: undefined }));
      } else {
        setBrandSaveError(res?.message || 'Failed to create brand');
      }
    } catch (err) {
      setBrandSaveError(err.message || 'Network error creating brand');
    } finally {
      setSavingBrand(false);
    }
  };

  const selectedCategory = categories.find((c) => Number(c.category_id) === Number(categoryId));
  const selectedBrand = brands.find((b) => Number(b.brand_id) === Number(brandId));
  const categoryName = selectedCategory?.name || '';
  const needsSize = Boolean(selectedCategory?.requires_size);
  const allowedSizes = Array.isArray(selectedCategory?.allowed_sizes) ? selectedCategory.allowed_sizes : [];
  const unitLabel = selectedCategory?.category_unit || 'Crate';
  const needsBrand = !needsSize;

  // Handle category change
  const handleCategoryChange = (newCatId) => {
    setCategoryId(newCatId);
    setBrandId(null); // Reset brand when category changes
    if (!initialData && !nameTouched) {
      setName('');
    }
    setShowAddBrand(false);
    setNewBrandName('');
    setBrandSaveError('');
    setErrors((prev) => ({ ...prev, category_id: undefined, size: undefined, brand_id: undefined }));

    const newCat = categories.find((c) => Number(c.category_id) === Number(newCatId));
    if (newCat && !newCat.requires_size) {
      setSize('');
      setSelectedSizes([]);
      setCustomSize('');
    } else if (newCat?.allowed_sizes?.length) {
      const defSize = newCat.allowed_sizes.includes('1L') ? '1L' : newCat.allowed_sizes[0];
      setSize(defSize);
      setSelectedSizes([defSize]);
    }
    if (newCat?.default_container) {
      setContainer(newCat.default_container);
    }
  };

  const handleSizeSelect = (clickedSize) => {
    if (initialData) {
      setSize(clickedSize);
      setSelectedSizes([clickedSize]);
    } else {
      setSelectedSizes((prev) =>
        prev.includes(clickedSize)
          ? prev.filter((s) => s !== clickedSize)
          : [...prev, clickedSize]
      );
    }
    setCustomSize('');
    setErrors((errs) => ({ ...errs, size: undefined }));
  };

  const handleSelectAllSizes = () => {
    if (initialData) return;
    setSelectedSizes((prev) =>
      prev.length === allowedSizes.length ? [] : [...allowedSizes]
    );
    setErrors((errs) => ({ ...errs, size: undefined }));
  };

  const handleCustomSizeChange = (val) => {
    setCustomSize(val);
    setSize(val);
    if (val.trim()) {
      setErrors((errs) => ({ ...errs, size: undefined }));
    }
  };

  const handleImageUrlChange = (e) => {
    const raw = e.target.value;
    const normalized = normalizeDriveUrl(raw);
    setImageUrl(normalized);
    setImageError(false);
  };

  const activeSize = customSize.trim() || size;
  const previewImage = imageUrl && !imageError
    ? normalizeDriveUrl(imageUrl)
    : getProductImage(name, categoryName, null, selectedBrand?.name || '');

  const validate = () => {
    const errs = {};
    if (!categoryId) errs.category_id = t('products.form.errCategoryRequired', 'Category is required');
    if (!brandId) errs.brand_id = t('products.form.errBrandRequired', 'Brand is required');
    if (!name.trim()) errs.name = t('products.form.errNameRequired', 'Product name is required');

    if (needsSize) {
      if (initialData) {
        if (!activeSize || !activeSize.trim()) {
          errs.size = t('products.form.errSingleSize', 'Please select one size for {{cat}}', { cat: categoryName });
        }
      } else if (selectedSizes.length === 0) {
        errs.size = t('products.form.errMultiSize', 'Please select at least one size for {{cat}}', { cat: categoryName });
      }
    }

    if (isAdmin && (price === '' || isNaN(Number(price)) || Number(price) < 0)) {
      errs.price = t('products.form.errPriceRequired', 'Valid price in ETB (>= 0) is required');
    }

    if (description && description.length > 500) {
      errs.description = t('products.form.errDescriptionMax', 'Description cannot exceed 500 characters');
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const chosenSize = needsSize ? (initialData ? activeSize.trim() : selectedSizes[0]) : null;
    const defaultContainer = selectedCategory?.default_container || (unitLabel === 'Dozen' ? 'pet' : 'glass');

    const payload = {
      category_id: categoryId,
      brand_id: brandId,
      name: name.trim(),
      size: chosenSize,
      ...(needsSize && !initialData ? { sizes: selectedSizes } : {}),
      container: container || defaultContainer,
      price: Number(price) || 0,
      image_url: imageUrl.trim() ? normalizeDriveUrl(imageUrl.trim()) : null,
      description: description.trim() ? description.trim() : null,
      active,
    };

    onSubmit(payload);
  };

  // Show loading state
  if (loadingCategories) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="flex flex-col items-center gap-4">
          <svg className="animate-spin h-8 w-8 text-red-500" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
          </svg>
          <p className="text-slate-400 text-sm">{t('products.form.loadingCatalogue', 'Loading catalogue...')}</p>
        </div>
      </div>
    );
  }

  // Show error state
  if (catalogueError) {
    return (
      <div className="p-6 rounded-xl bg-red-950/20 border border-red-800/50 text-center">
        <p className="text-red-400 text-sm mb-4">{catalogueError}</p>
        <button
          onClick={loadCategories}
          className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white keep-white rounded-lg text-sm transition"
        >
          {t('common.retry', 'Retry')}
        </button>
      </div>
    );
  }

  const getCategoryIcon = (catName) => {
    if (catName === 'Water') return '💧';
    if (catName === 'Soft Drinks') return '🥤';
    if (catName === 'Juice') return '🧃';
    return '📦';
  };

  const getCategoryDesc = (catName) => {
    if (catName === 'Water') return t('products.form.catDescWater', 'Bottled & sparkling (requires size)');
    if (catName === 'Soft Drinks') return t('products.form.catDescSoftDrinks', 'Sodas & carbonated (requires brand)');
    if (catName === 'Juice') return t('products.form.catDescJuice', 'Fruit nectars (requires size)');
    return t('products.form.catDescSelect', 'Select a category');
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* 1. Category Selection */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-600/20 text-red-400 text-xs font-black border border-red-500/30">
              1
            </span>
            {t('products.form.categorySelection', 'Category Selection')} <span className="text-red-400">*</span>
          </label>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">{t('products.form.chooseBeverageClass', 'Choose beverage class')}</span>
            {isAdmin && !initialData && (
              <button
                type="button"
                onClick={() => {
                  setShowAddCategory((v) => !v);
                  setCategorySaveError('');
                }}
                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 text-xs font-bold transition"
              >
                {showAddCategory ? `✕ ${t('common.cancel', 'Cancel')}` : t('products.form.addNewCategory', '+ Add New Category')}
              </button>
            )}
          </div>
        </div>

        {showAddCategory && isAdmin && !initialData && (
          <div className="p-4 rounded-2xl bg-slate-900 border border-red-500/30 space-y-3">
            <p className="text-xs font-semibold text-red-300">
              {t('products.form.addCatNotice', 'Add New Category (Category Name and initial Brand Name are both required)')}
            </p>
            {categorySaveError && (
              <p className="text-xs text-red-400 font-medium">{categorySaveError}</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('products.form.categoryNameRequired', 'Category Name *')}</label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="e.g. Energy Drink"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('products.form.brandNameRequired', 'Brand Name *')}</label>
                <input
                  type="text"
                  value={newCategoryBrandName}
                  onChange={(e) => setNewCategoryBrandName(e.target.value)}
                  placeholder="e.g. Red Bull"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('products.form.purchaseSalesUnit', 'Purchase / Sales Unit')}</label>
                <select
                  value={newCategoryUnit}
                  onChange={(e) => setNewCategoryUnit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
                >
                  <option value="Crate">Crate</option>
                  <option value="Dozen">Dozen</option>
                </select>
              </div>
              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer py-2">
                  <input
                    type="checkbox"
                    checked={newCategoryRequiresSize}
                    onChange={(e) => setNewCategoryRequiresSize(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-700 text-red-600 focus:ring-red-500"
                  />
                  <span>{t('products.form.requiresBottleSize', 'Requires bottle/pack size (e.g. 0.5L, 1L)')}</span>
                </label>
              </div>
            </div>
            {newCategoryRequiresSize && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('products.form.allowedSizesComma', 'Allowed Sizes (comma-separated)')}</label>
                <input
                  type="text"
                  value={newCategorySizesText}
                  onChange={(e) => setNewCategorySizesText(e.target.value)}
                  placeholder="0.25L, 0.5L, 1L, 2L"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm focus:outline-none focus:border-red-500"
                />
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCreateCategoryInline}
                disabled={savingCategory}
                className="px-4 py-2 min-h-[38px] rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white keep-white text-xs font-bold transition"
              >
                {savingCategory ? t('common.saving', 'Saving...') : t('products.form.saveCategoryBrand', 'Save Category & Brand')}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {categories.map((cat) => {
            const isSelected = categoryId === cat.category_id;
            return (
              <button
                key={cat.category_id}
                type="button"
                onClick={() => handleCategoryChange(cat.category_id)}
                className={`relative p-4 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between overflow-hidden group ${
                  isSelected
                    ? 'bg-gradient-to-br from-red-600/20 to-red-950/40 border-red-500/80 shadow-lg shadow-red-950/60 ring-1 ring-red-500/40'
                    : 'bg-slate-900/80 hover:bg-slate-800/80 border-slate-800 hover:border-slate-700 text-slate-400'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-2">
                  <span className="text-2xl">{getCategoryIcon(cat.name)}</span>
                  {isSelected && (
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]" />
                  )}
                </div>
                <div>
                  <div className={`font-bold text-base transition-colors ${isSelected ? 'text-white' : 'text-slate-200'}`}>
                    {cat.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                    {cat.description || getCategoryDesc(cat.name)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        {errors.category_id && <p className="text-red-400 text-xs">{errors.category_id}</p>}
      </div>

      {/* 2. Brand Section */}
      {categoryId && (
        <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 to-slate-950/90 border border-slate-800/90 shadow-inner space-y-3 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs font-black border border-amber-500/30">
                2
              </span>
              {t('products.brand', 'Brand')} <span className="text-red-400">*</span>
            </label>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setShowAddBrand((v) => !v);
                  setBrandSaveError('');
                }}
                className="px-3 py-1.5 min-h-[36px] rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition"
              >
                {showAddBrand ? `✕ ${t('common.cancel', 'Cancel')}` : t('products.form.addNewBrand', '+ Add New Brand')}
              </button>
            )}
          </div>

          {showAddBrand && isAdmin && (
            <div className="p-3.5 rounded-xl bg-slate-900 border border-amber-500/30 space-y-2.5">
              <p className="text-xs font-semibold text-amber-300">
                {t('products.form.addNewBrandUnder', 'Add New Brand under {{category}}', { category: categoryName })}
              </p>
              {brandSaveError && (
                <p className="text-xs text-red-400 font-medium">{brandSaveError}</p>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateBrandInline();
                    }
                  }}
                  placeholder={`e.g., Gold (${categoryName})`}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 min-h-[40px] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={savingBrand || !newBrandName.trim()}
                  onClick={handleCreateBrandInline}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition"
                >
                  {savingBrand ? t('common.saving', 'Saving...') : t('products.form.saveBrand', 'Save Brand')}
                </button>
              </div>
            </div>
          )}

          {loadingBrands ? (
            <div className="flex items-center justify-center py-4">
              <svg className="animate-spin h-5 w-5 text-slate-400" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
              </svg>
              <span className="ml-2 text-sm text-slate-400">{t('products.form.loadingBrands', 'Loading brands...')}</span>
            </div>
          ) : brands.length === 0 ? (
            <p className="text-sm text-amber-400 bg-amber-950/20 border border-amber-800/30 rounded-lg p-3">
              {t('products.form.noBrandsAvailable', 'No brands available for {{category}}.', { category: categoryName })}{' '}
              {isAdmin ? t('products.form.clickAddNewBrand', 'Click "+ Add New Brand" above to create one.') : t('products.form.askAdminBrands', 'Please ask an admin to create brands first.')}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {brands.map((b) => {
                const isSelected = Number(brandId) === Number(b.brand_id);
                return (
                  <button
                    key={b.brand_id}
                    type="button"
                    onClick={() => {
                      setBrandId(b.brand_id);
                      if (!initialData && needsSize && !nameTouched && selectedCategory) {
                        setName(`${b.name} ${selectedCategory.name}`);
                      }
                      setErrors((errs) => ({ ...errs, brand_id: undefined, name: undefined }));
                    }}
                    className={`px-4 py-2 min-h-[40px] rounded-xl text-xs font-bold transition-all border ${
                      isSelected
                        ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white keep-white border-transparent shadow-lg scale-105'
                        : 'bg-slate-800/70 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {b.name}
                  </button>
                );
              })}
            </div>
          )}

          {errors.brand_id && <p className="text-red-400 text-xs mt-1">{errors.brand_id}</p>}
        </div>
      )}

      {/* 3. Product Name */}
      <div className="space-y-2">
        <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-600/20 text-red-400 text-xs font-black border border-red-500/30">
            3
          </span>
          {needsSize ? t('products.productName', 'Product Name') : t('products.form.productFlavorName', 'Product / Flavor Name')} <span className="text-red-400">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameTouched(true);
            setErrors((errs) => ({ ...errs, name: undefined }));
          }}
          placeholder={
            categoryName === 'Water'
              ? 'e.g. Gold Water, Dega Water'
              : categoryName === 'Juice'
              ? 'e.g. Alang Juice, KK Juice'
              : 'e.g. Coca-Cola, Sprite, Fanta Orange, Apple, Pepsi'
          }
          className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/40 text-sm transition"
        />
        {errors.name && <p className="text-red-400 text-xs">{errors.name}</p>}
      </div>

      {/* 4. Size Selection (for Water, Juice & any sized category) */}
      {needsSize && (
        <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 to-slate-950/90 border border-slate-800/90 space-y-3 animate-fadeIn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
              <span className="flex items-center justify-center w-6 h-6 rounded-full bg-sky-500/20 text-sky-400 text-xs font-black border border-sky-500/30">
                4
              </span>
              {initialData ? t('products.form.singleSizePrompt', 'Product Size (Select ONE size only)') : t('products.form.multiSizePrompt', 'Product Sizes (Select one or more)')}{' '}
              <span className="text-red-400">*</span>
            </label>
            <div className="flex items-center gap-2">
              {!initialData && allowedSizes.length > 1 && (
                <button
                  type="button"
                  onClick={handleSelectAllSizes}
                  className="text-xs font-bold text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1 rounded-lg border border-sky-500/30 transition"
                >
                  {selectedSizes.length === allowedSizes.length ? t('products.form.clearAll', 'Clear All') : t('products.form.selectAll', 'Select All')}
                </button>
              )}
              <span className="text-xs font-medium text-sky-400/90 bg-sky-950/60 px-2 py-0.5 rounded-full border border-sky-800/50">
                {initialData ? t('products.form.singleSelection', 'Single selection') : t('products.form.nSelected', '{{count}} selected', { count: selectedSizes.length })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {allowedSizes.map((sz) => {
              const isSelected = initialData ? size === sz : selectedSizes.includes(sz);
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleSizeSelect(sz)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all text-center flex flex-col items-center justify-center gap-1 ${
                    isSelected
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-md shadow-sky-950/50 ring-1 ring-sky-400/60 scale-105'
                      : 'bg-slate-800/80 border-slate-700/80 text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span className="text-sm">{sz}</span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    {isSelected ? `✓ ${t('products.form.selected', 'Selected')}` : initialData ? t('products.form.clickToPick', 'Click to pick') : t('products.form.clickToToggle', 'Click to toggle')}
                  </span>
                </button>
              );
            })}
          </div>

          {errors.size && <p className="text-red-400 text-xs mt-1">{errors.size}</p>}
        </div>
      )}

      {/* Pricing & Availability */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-black border border-emerald-500/30">
              {initialData && needsSize ? '5' : '4'}
            </span>
            {t('products.form.pricePerUnitEtb', 'Price per {{unit}} (ETB)', { unit: unitLabel })} <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <span className="absolute left-4 top-3 text-xs font-black text-slate-500 tracking-wider">
              ETB
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              disabled={!isAdmin}
              onChange={(e) => {
                setPrice(e.target.value);
                setErrors((errs) => ({ ...errs, price: undefined }));
              }}
              placeholder="0.00"
              className={`w-full bg-slate-900/90 border border-slate-800 rounded-xl pl-14 pr-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/30 text-sm font-semibold transition ${
                !isAdmin ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            />
          </div>
          {!isAdmin && (
            <p className="text-[11px] text-amber-300/80">
              {t('products.form.adminOnlyPricesHint', 'Selling prices can only be configured or changed by Admin.')}
            </p>
          )}
          {errors.price && <p className="text-red-400 text-xs">{errors.price}</p>}
        </div>

        <div className="space-y-2">
          <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 text-xs font-black border border-purple-500/30">
              {needsSize ? '7' : '6'}
            </span>
            {t('products.form.availabilityStatus', 'Availability Status')}
          </label>
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 h-[48px]">
            <span className="text-xs text-slate-300 font-medium">
              {active ? `🟢 ${t('products.form.activeInStorePos', 'Active in Store & POS')}` : `🔴 ${t('products.form.inactiveHidden', 'Inactive (Hidden)')}`}
            </span>
            <input
              type="checkbox"
              id="active-product-toggle"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-5 h-5 rounded text-red-600 focus:ring-red-500 bg-slate-950 border-slate-700 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* 7. Image URL */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/80 to-slate-950/80 border border-slate-800/90 space-y-4">
        <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
          <span className="flex items-center justify-center w-6 h-6 rounded-full bg-red-600/20 text-red-400 text-xs font-black border border-red-500/30">
            {needsSize ? '8' : '7'}
          </span>
          {t('products.form.productImageLabel', 'Product Image (Google Drive link or Direct URL)')}
        </label>

        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="flex-1 w-full space-y-2">
            <input
              type="text"
              value={imageUrl}
              onChange={handleImageUrlChange}
              placeholder={t('products.form.imagePlaceholder', 'Paste Google Drive link or image URL...')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-red-500 transition"
            />
          </div>

          <div className="w-28 h-28 shrink-0 rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden relative shadow-lg flex items-center justify-center group">
            <img
              src={previewImage}
              alt={t('products.form.livePreviewAlt', 'Live preview')}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <span className="absolute bottom-1 right-1 text-[9px] font-bold bg-slate-950/90 text-slate-300 px-1.5 py-0.5 rounded-md backdrop-blur border border-slate-800">
              {t('products.form.previewBadge', 'Preview')}
            </span>
          </div>
        </div>
      </div>

      {/* 8. Description */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-sm font-bold text-slate-200 tracking-wide flex items-center gap-2">
            <span className="flex items-center justify-center w-6 h-6 rounded-full bg-slate-700/40 text-slate-300 text-xs font-black border border-slate-600/30">
              {needsSize ? '9' : '8'}
            </span>
            {t('products.form.descriptionOptional', 'Description (Optional)')}
          </label>
          <span className={`text-xs ${description.length > 500 ? 'text-red-400 font-bold' : 'text-slate-500'}`}>
            {description.length}/500
          </span>
        </div>
        <textarea
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('products.form.descriptionPlaceholder', 'Brief details about flavor profile, packaging, or serving suggestions...')}
          className="w-full bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-red-500 text-sm transition"
        />
        {errors.description && <p className="text-red-400 text-xs">{errors.description}</p>}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-3 pt-6 border-t border-slate-800/80">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-5 py-2.5 rounded-xl border border-slate-700/80 text-sm font-semibold text-slate-300 hover:bg-slate-800 hover:text-white transition"
          >
            {t('common.cancel', 'Cancel')}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || loadingBrands}
          className="px-7 py-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white keep-white font-bold text-sm transition-all shadow-xl shadow-red-950/60 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 transform active:scale-95"
        >
          {loading && (
            <svg className="animate-spin h-4 w-4 text-white keep-white" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
          )}
          <span>{initialData ? t('products.updateProduct', 'Update Product') : t('products.createProduct', 'Create Product')}</span>
        </button>
      </div>
    </form>
  );
}
