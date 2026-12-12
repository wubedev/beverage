import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Decimal from 'decimal.js-light';
import {
  listSuppliers,
  createSupplier,
  listProducts,
  createProduct,
  listCategories,
  listBrands,
  createPurchase,
} from '../services/api.service';
import { useAuth } from '../context/AuthContext';

// Configure Decimal for financial calculations
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

const APPROVED_WATER_BRANDS = ['Dega', 'One', 'Delta'];
const APPROVED_SOFTDRINK_BRANDS = ['Mirinda', 'Coca'];
const APPROVED_JUICE_BRANDS = ['Alang', 'KK'];
const APPROVED_SIZES = ['0.25L', '0.5L', '1L', '2L'];

const SOFTDRINK_FLAVORS = {
  Mirinda: ['Apple', '7Up', 'Pepsi', 'Mirinda Orange'],
  Coca: ['Fanta Ananas', 'Fanta Orange', 'Sprite', 'Coca-Cola'],
};

function formatETB(n) {
  return `${Number(n || 0).toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`;
}

export default function DynamicPurchaseForm({ onSuccess }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  // Category state: exactly 3 categories
  const [selectedCategory, setSelectedCategory] = useState('Soft Drinks'); // 'Water' | 'Soft Drinks' | 'Juice'

  // Data loaded from database
  const [suppliers, setSuppliers] = useState([]);
  const [dbProducts, setDbProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [dbBrands, setDbBrands] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  // Supplier search & selection
  const [supplierSearch, setSupplierSearch] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [isAddingNewSupplier, setIsAddingNewSupplier] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  const [newSupplierAddress, setNewSupplierAddress] = useState('');
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierError, setSupplierError] = useState('');

  // Add new product state (for incoming Water / Juice not yet in catalogue)
  const [isAddingNewProduct, setIsAddingNewProduct] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductContainer, setNewProductContainer] = useState('pet');
  const [newProductSaving, setNewProductSaving] = useState(false);
  const [newProductError, setNewProductError] = useState('');

  // Live category metadata from DB (falls back cleanly before fetch finishes)
  const activeDbCategories = useMemo(() => {
    const active = dbCategories.filter((c) => c.is_active !== false);
    if (active.length > 0) return active;
    return [
      { category_id: 1, name: 'Water', category_unit: 'Dozen', requires_size: true, allowed_sizes: APPROVED_SIZES },
      { category_id: 12, name: 'Soft Drinks', category_unit: 'Crate', requires_size: false, allowed_sizes: [] },
      { category_id: 13, name: 'Juice', category_unit: 'Dozen', requires_size: true, allowed_sizes: APPROVED_SIZES },
    ];
  }, [dbCategories]);

  const selectedCategoryObj = useMemo(() => {
    return activeDbCategories.find((c) => c.name === selectedCategory) || activeDbCategories[0] || null;
  }, [activeDbCategories, selectedCategory]);

  const categoryRequiresSize = selectedCategoryObj
    ? Boolean(selectedCategoryObj.requires_size)
    : (selectedCategory === 'Water' || selectedCategory === 'Juice');

  const categoryAllowedSizes = useMemo(() => {
    if (!categoryRequiresSize) return [];
    const fromDb = selectedCategoryObj?.allowed_sizes;
    return Array.isArray(fromDb) && fromDb.length > 0 ? fromDb : APPROVED_SIZES;
  }, [categoryRequiresSize, selectedCategoryObj]);

  // Item form inputs (the item currently being configured)
  const [itemBrand, setItemBrand] = useState('');
  const [itemProductId, setItemProductId] = useState('');
  const [itemFlavor, setItemFlavor] = useState('');
  const [itemSize, setItemSize] = useState('0.5L');
  const [itemQuantity, setItemQuantity] = useState('10');
  const itemPurchaseUnit = selectedCategoryObj?.category_unit || (selectedCategory === 'Soft Drinks' ? 'Crate' : 'Dozen');
  const [itemUnitCost, setItemUnitCost] = useState('40.00');
  const [itemExpiryDate, setItemExpiryDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().split('T')[0];
  });
  const [editingIndex, setEditingIndex] = useState(null);

  // Purchase items table
  const [purchaseItems, setPurchaseItems] = useState([]);

  // Payment section
  const [amountPaid, setAmountPaid] = useState('0.00');
  const [paymentPreset, setPaymentPreset] = useState('credit'); // 'full' | 'half' | 'credit' | 'custom'
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'bank' | 'mobile'
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null); // { type: 'success' | 'error', text: '' }

  // Load initial data from database
  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!showConfirmModal) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        setShowConfirmModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showConfirmModal, submitting]);

  async function loadData() {
    setLoadingData(true);
    try {
      const [supRes, prodRes, catRes, brandRes] = await Promise.all([
        listSuppliers(),
        listProducts(),
        listCategories(),
        listBrands(),
      ]);
      if (supRes?.success) {
        // Exclude inactive suppliers and Eden Supplier from active selection
        const activeSuppliers = (supRes.data || []).filter(
          s => s.is_active !== false && !s.name?.toLowerCase().includes('eden')
        );
        setSuppliers(activeSuppliers);
      }
      if (prodRes?.success && Array.isArray(prodRes.data)) {
        setDbProducts(prodRes.data);
      }
      if (catRes?.success && Array.isArray(catRes.data)) {
        setDbCategories(catRes.data);
      }
      if (brandRes?.success && Array.isArray(brandRes.data)) {
        setDbBrands(brandRes.data);
      }
    } catch (err) {
      console.error('Failed to load purchase form data:', err);
    } finally {
      setLoadingData(false);
    }
  }

  // Filtered suppliers based on mandatory phone search query (strictly excluding inactive and Eden Supplier)
  const filteredSuppliers = useMemo(() => {
    const activeNonEden = suppliers.filter(
      s => s.is_active !== false && !s.name?.toLowerCase().includes('eden')
    );
    if (!supplierSearch.trim()) return activeNonEden;
    const raw = supplierSearch.trim().toLowerCase();
    const digitsOnly = raw.replace(/[\s\-().+]/g, '');
    const stripped251 = digitsOnly.startsWith('251') ? `0${digitsOnly.slice(3)}` : digitsOnly;
    return activeNonEden.filter((s) => {
      const phone = String(s.phone || '').toLowerCase();
      return (
        phone.includes(raw) ||
        (stripped251 && phone.includes(stripped251))
      );
    });
  }, [suppliers, supplierSearch]);

  const selectedSupplierObj = useMemo(() => {
    return suppliers.find(s => String(s.supplier_id) === String(selectedSupplierId));
  }, [suppliers, selectedSupplierId]);

  // Available brands per category (100% database-driven from dbBrands)
  const availableBrands = useMemo(() => {
    const catId = selectedCategoryObj?.category_id;
    const fromDb = dbBrands
      .filter((b) => b.is_active !== false && (!catId || Number(b.category_id) === Number(catId)))
      .map((b) => b.name);
    if (fromDb.length > 0) return [...new Set(fromDb)];
    if (selectedCategory === 'Water') return APPROVED_WATER_BRANDS;
    if (selectedCategory === 'Soft Drinks') return APPROVED_SOFTDRINK_BRANDS;
    if (selectedCategory === 'Juice') return APPROVED_JUICE_BRANDS;
    return [];
  }, [dbBrands, selectedCategoryObj, selectedCategory]);

  // When category changes, reset item input fields
  function handleCategoryChange(cat) {
    setSelectedCategory(cat);
    const nextCat = activeDbCategories.find((c) => c.name === cat);
    const nextRequiresSize = nextCat ? Boolean(nextCat.requires_size) : (cat === 'Water' || cat === 'Juice');
    const nextSizes = Array.isArray(nextCat?.allowed_sizes) && nextCat.allowed_sizes.length > 0 ? nextCat.allowed_sizes : APPROVED_SIZES;
    setItemBrand('');
    setItemProductId('');
    setItemFlavor('');
    setItemSize(nextRequiresSize ? (nextSizes.includes('0.5L') ? '0.5L' : nextSizes[0]) : '');
    setItemQuantity('10');
    setItemUnitCost('40.00');
    setEditingIndex(null);
    setIsAddingNewProduct(false);
    setNewProductName('');
    setNewProductError('');
  }

  // All products in DB for the selected category and brand
  const matchingDbProducts = useMemo(() => {
    if (!itemBrand) return [];
    return dbProducts.filter(
      p => (p.category_name === selectedCategory || p.category === selectedCategory) &&
           (p.brand_name?.toLowerCase() === itemBrand.toLowerCase() || p.brand?.toLowerCase() === itemBrand.toLowerCase())
    );
  }, [dbProducts, selectedCategory, itemBrand]);

  const activeMatchingDbProducts = useMemo(() => {
    return matchingDbProducts.filter(p => p.is_active !== false && p.active !== false);
  }, [matchingDbProducts]);

  const inactiveMatchingDbProducts = useMemo(() => {
    return matchingDbProducts.filter(p => p.is_active === false || p.active === false);
  }, [matchingDbProducts]);

  // Currently selected product object (for display & confirmation)
  const selectedProductObj = useMemo(() => {
    if (!itemProductId) return null;
    return dbProducts.find(p => String(p.product_id) === String(itemProductId)) || null;
  }, [dbProducts, itemProductId]);

  // Active product matching selected size for sized categories
  const activeSizeMatch = useMemo(() => {
    if (!categoryRequiresSize || !itemBrand || !itemSize) return null;
    return activeMatchingDbProducts.find(p => p.size === itemSize) || null;
  }, [categoryRequiresSize, itemBrand, itemSize, activeMatchingDbProducts]);

  // All active products matching brand and size (for sized categories)
  const sizeProducts = useMemo(() => {
    if (!categoryRequiresSize || !itemBrand) return [];
    return activeMatchingDbProducts.filter(p => !itemSize || p.size === itemSize);
  }, [categoryRequiresSize, itemBrand, itemSize, activeMatchingDbProducts]);

  // Inactive product matching selected size for sized categories
  const inactiveSizeMatch = useMemo(() => {
    if (!categoryRequiresSize || !itemBrand || !itemSize) return null;
    return inactiveMatchingDbProducts.find(p => p.size === itemSize) || null;
  }, [categoryRequiresSize, itemBrand, itemSize, inactiveMatchingDbProducts]);

  // Non-sized category product/flavor options loaded dynamically from database products
  const nonSizedProductOptions = useMemo(() => {
    if (categoryRequiresSize || !itemBrand) return [];
    const map = new Map();
    for (const p of activeMatchingDbProducts) {
      map.set(p.name.toLowerCase(), {
        flavor: p.name,
        product_id: p.product_id,
        availableInDb: true,
      });
    }
    const expectedFlavors = SOFTDRINK_FLAVORS[itemBrand] || [];
    for (const flavor of expectedFlavors) {
      if (!map.has(flavor.toLowerCase())) {
        map.set(flavor.toLowerCase(), {
          flavor,
          product_id: null,
          availableInDb: false,
        });
      }
    }
    return Array.from(map.values());
  }, [categoryRequiresSize, itemBrand, activeMatchingDbProducts]);

  // Auto-resolve product_id when brand/flavor/size changes
  useEffect(() => {
    if (!categoryRequiresSize) {
      if (!itemBrand || !itemFlavor) {
        setItemProductId('');
        return;
      }
      const match = activeMatchingDbProducts.find(
        p => p.name?.toLowerCase() === itemFlavor.toLowerCase()
      );
      setItemProductId(match ? String(match.product_id) : '');
    } else {
      if (!itemBrand || !itemSize) {
        setItemProductId('');
        return;
      }
      const currentValid = sizeProducts.find(p => String(p.product_id) === String(itemProductId));
      if (!currentValid) {
        if (sizeProducts.length > 0) {
          setItemProductId(String(sizeProducts[0].product_id));
        } else {
          setItemProductId('');
        }
      }
    }
  }, [categoryRequiresSize, itemBrand, itemFlavor, itemSize, activeMatchingDbProducts, sizeProducts]);

  // Create New Product in Catalogue (for incoming Water / Juice)
  async function handleCreateProduct(e) {
    if (e) e.preventDefault();
    setNewProductError('');
    if (!newProductName.trim()) {
      setNewProductError('Product name is required.');
      return;
    }

    const catObj = dbCategories.find(c => c.name === selectedCategory);
    if (!catObj) {
      setNewProductError(`Category "${selectedCategory}" not found in database.`);
      return;
    }

    const brandObj = dbBrands.find(b => b.name?.toLowerCase() === itemBrand.toLowerCase());
    if (!brandObj) {
      setNewProductError(`Brand "${itemBrand}" not found in database.`);
      return;
    }

    if (brandObj.category_id && catObj.category_id && Number(brandObj.category_id) !== Number(catObj.category_id)) {
      setNewProductError(`Brand "${itemBrand}" does not belong to category "${selectedCategory}".`);
      return;
    }

    setNewProductSaving(true);
    try {
      const res = await createProduct({
        category_id: catObj.category_id,
        brand_id: brandObj.brand_id,
        name: newProductName.trim(),
        size: itemSize,
        container: newProductContainer || 'pet',
      });

      if (!res?.success) {
        setNewProductError(res?.message || 'Failed to create product in catalogue.');
        return;
      }

      // Reload catalogue products
      const prodRes = await listProducts();
      if (prodRes?.success && Array.isArray(prodRes.data)) {
        setDbProducts(prodRes.data);
      }

      // Automatically select newly created product
      setItemProductId(String(res.data.product_id));
      setIsAddingNewProduct(false);
      setNewProductName('');
      setStatusMessage({
        type: 'success',
        text: `Product "${res.data.name}" (${itemBrand} ${itemSize}) successfully added to catalogue and selected.`,
      });
    } catch (err) {
      setNewProductError('Network error creating product.');
    } finally {
      setNewProductSaving(false);
    }
  }

  // Live Decimal Calculation for the Item Input Line
  const currentLineTotalDecimal = useMemo(() => {
    try {
      const q = new Decimal(itemQuantity || 0);
      const c = new Decimal(itemUnitCost || 0);
      if (q.lte(0) || c.lte(0)) return new Decimal(0);
      return q.times(c).toDecimalPlaces(2);
    } catch {
      return new Decimal(0);
    }
  }, [itemQuantity, itemUnitCost]);

  // Build item object from current form inputs (used directly on Save Purchase or optional batch add)
  const currentConfigured = useMemo(() => {
    if (!itemBrand) return { item: null, error: 'Please select a Brand.' };
    if (!categoryRequiresSize) {
      if (!itemFlavor) return { item: null, error: 'Please select a Product.' };
      if (!itemProductId) return { item: null, error: `"${itemFlavor}" is not registered in the active database products catalogue.` };
    } else {
      if (!itemSize) return { item: null, error: 'Please select a Size.' };
      if (!itemProductId && inactiveSizeMatch) {
        return { item: null, error: `Product "${inactiveSizeMatch.name}" (${itemBrand} ${itemSize}) is currently INACTIVE.` };
      }
    }

    const qty = parseInt(itemQuantity, 10);
    if (!qty || qty <= 0) return { item: null, error: 'Quantity must be at least 1.' };

    const cost = parseFloat(itemUnitCost);
    if (!cost || cost <= 0) return { item: null, error: 'Unit cost must be greater than 0.' };

    if (!itemExpiryDate) return { item: null, error: 'Expiry date is required.' };

    let displayName = itemFlavor;
    if (categoryRequiresSize) {
      const match = dbProducts.find(p => String(p.product_id) === String(itemProductId));
      displayName = match ? match.name : `${itemBrand} ${selectedCategory}`;
    }

    return {
      error: null,
      item: {
        product_id: itemProductId ? parseInt(itemProductId, 10) : null,
        product_name: displayName,
        category: selectedCategory,
        brand: itemBrand,
        size: categoryRequiresSize ? itemSize : null,
        quantity: qty,
        purchase_unit: itemPurchaseUnit,
        unit_cost: cost.toFixed(2),
        expiry_date: itemExpiryDate,
        line_total: currentLineTotalDecimal.toFixed(2),
      },
    };
  }, [
    selectedCategory,
    categoryRequiresSize,
    itemBrand,
    itemFlavor,
    itemSize,
    itemProductId,
    inactiveSizeMatch,
    itemQuantity,
    itemUnitCost,
    itemExpiryDate,
    dbProducts,
    itemPurchaseUnit,
    currentLineTotalDecimal,
  ]);

  // Effective items: batch list if used, otherwise the currently configured item directly (1-button flow!)
  const effectiveItems = useMemo(() => {
    if (purchaseItems.length > 0) return purchaseItems;
    return currentConfigured.item ? [currentConfigured.item] : [];
  }, [purchaseItems, currentConfigured.item]);

  // Live Grand Total Calculation across effective items
  const grandTotalDecimal = useMemo(() => {
    return effectiveItems.reduce((acc, item) => {
      try {
        const q = new Decimal(item.quantity);
        const c = new Decimal(item.unit_cost);
        return acc.plus(q.times(c));
      } catch {
        return acc;
      }
    }, new Decimal(0)).toDecimalPlaces(2);
  }, [effectiveItems]);

  const grandTotal = grandTotalDecimal.toNumber();

  // Paid Decimal Calculation (Staff cannot record supplier payments)
  const paidDecimal = useMemo(() => {
    if (isStaff) return new Decimal(0);
    try {
      const val = Number(amountPaid);
      if (amountPaid === '' || isNaN(val) || val < 0) return new Decimal(0);
      return new Decimal(amountPaid).toDecimalPlaces(2);
    } catch {
      return new Decimal(0);
    }
  }, [amountPaid, isStaff]);

  const paid = paidDecimal.toNumber();
  const rawBalance = grandTotalDecimal.minus(paidDecimal);
  const balanceDecimal = rawBalance.gt(0) ? rawBalance : new Decimal(0);
  const remainingBalance = balanceDecimal.toNumber();

  // Payment Status Badge calculation
  const paymentStatusText = useMemo(() => {
    if (grandTotalDecimal.isZero() || paidDecimal.lte(0)) return t('purchases.form.unpaidCredit', 'Unpaid / Credit');
    if (paidDecimal.gte(grandTotalDecimal)) return t('purchases.payPaid', 'Paid');
    return t('purchases.payPartial', 'Partial');
  }, [grandTotalDecimal, paidDecimal, t]);

  // Validation for payment amount
  const paidValidation = useMemo(() => {
    if (amountPaid === '') return null;
    const num = Number(amountPaid);
    if (isNaN(num)) return t('purchases.form.invalidNumberFormat', 'Invalid number format.');
    if (num < 0) return t('purchases.form.negativePaidError', 'Amount paid cannot be negative.');
    if (paidDecimal.gt(grandTotalDecimal)) {
      return t('purchases.form.paidExceedsGrandTotal', 'Amount paid ({{paid}}) cannot exceed grand total ({{total}}).', {
        paid: formatETB(paidDecimal.toNumber()),
        total: formatETB(grandTotal),
      });
    }
    return null;
  }, [amountPaid, paidDecimal, grandTotalDecimal, grandTotal, t]);

  // Reactive payment preset synchronization:
  // When grandTotal changes (items added, removed, updated), automatically recalculate paid amount if a preset is selected
  useEffect(() => {
    if (paymentPreset === 'full') {
      setAmountPaid(grandTotalDecimal.toFixed(2));
    } else if (paymentPreset === 'half') {
      setAmountPaid(grandTotalDecimal.dividedBy(2).toDecimalPlaces(2).toFixed(2));
    } else if (paymentPreset === 'credit') {
      setAmountPaid('0.00');
    }
  }, [grandTotalDecimal, paymentPreset]);

  // Quick Payment Preset Handlers
  function handlePresetFullCash() {
    setPaymentPreset('full');
    setAmountPaid(grandTotalDecimal.toFixed(2));
  }

  function handlePresetHalfPayment() {
    setPaymentPreset('half');
    setAmountPaid(grandTotalDecimal.dividedBy(2).toDecimalPlaces(2).toFixed(2));
  }

  function handlePresetFullCredit() {
    setPaymentPreset('credit');
    setAmountPaid('0.00');
  }

  function handleCustomPaidChange(val) {
    setPaymentPreset('custom');
    setAmountPaid(val);
  }

  // Add Item to Purchase Items Table
  function handleAddItem() {
    setStatusMessage(null);

    if (!selectedSupplierId) {
      setStatusMessage({
        type: 'error',
        text: 'Please select or add a supplier (phone number required) before adding items to the purchase table.',
      });
      return;
    }

    // Validation
    if (!itemBrand) {
      setStatusMessage({ type: 'error', text: 'Please select a Brand.' });
      return;
    }

    if (selectedCategory === 'Soft Drinks') {
      if (!itemFlavor) {
        setStatusMessage({ type: 'error', text: 'Please select a Flavor / Product.' });
        return;
      }
      if (!itemProductId) {
        setStatusMessage({
          type: 'error',
          text: `"${itemFlavor}" is not registered in the active database products catalogue.`,
        });
        return;
      }
    } else {
      // Water or Juice: auto-resolve existing product_id or create automatically on purchase
      if (!itemSize) {
        setStatusMessage({ type: 'error', text: 'Please select a Size.' });
        return;
      }
      if (!itemProductId && inactiveSizeMatch) {
        setStatusMessage({
          type: 'error',
          text: `Product "${inactiveSizeMatch.name}" (${itemBrand} ${itemSize}) exists in catalogue but is currently INACTIVE.`,
        });
        return;
      }
    }

    const qty = parseInt(itemQuantity, 10);
    if (!qty || qty <= 0) {
      setStatusMessage({ type: 'error', text: 'Quantity must be at least 1.' });
      return;
    }

    const cost = parseFloat(itemUnitCost);
    if (!cost || cost <= 0) {
      setStatusMessage({ type: 'error', text: 'Unit cost must be greater than 0.' });
      return;
    }

    if (!itemExpiryDate) {
      setStatusMessage({ type: 'error', text: 'Expiry date is required.' });
      return;
    }

    // Resolve display product name
    let displayName = itemFlavor;
    if (selectedCategory !== 'Soft Drinks') {
      const match = dbProducts.find(p => String(p.product_id) === String(itemProductId));
      displayName = match ? match.name : `${itemBrand} ${selectedCategory}`;
    }

    const newItem = {
      product_id: itemProductId ? parseInt(itemProductId, 10) : null,
      product_name: displayName,
      category: selectedCategory,
      brand: itemBrand,
      size: selectedCategory === 'Soft Drinks' ? null : itemSize,
      quantity: qty,
      purchase_unit: itemPurchaseUnit,
      unit_cost: cost.toFixed(2),
      expiry_date: itemExpiryDate,
      line_total: currentLineTotalDecimal.toFixed(2),
    };

    let nextItems;
    if (editingIndex !== null) {
      nextItems = purchaseItems.map((it, idx) => (idx === editingIndex ? newItem : it));
      setEditingIndex(null);
    } else {
      nextItems = [...purchaseItems, newItem];
    }

    setPurchaseItems(nextItems);

    // Reset item input line for next item
    if (selectedCategory === 'Soft Drinks') {
      setItemFlavor('');
      setItemProductId('');
    } else {
      setItemProductId('');
    }
  }

  // Remove Item from Table
  function handleRemoveItem(idx) {
    const nextItems = purchaseItems.filter((_, i) => i !== idx);
    setPurchaseItems(nextItems);
    if (editingIndex === idx) setEditingIndex(null);
  }

  // Edit Item in Table
  function handleEditItem(idx) {
    const it = purchaseItems[idx];
    setSelectedCategory(it.category);
    setItemBrand(it.brand);
    setItemQuantity(String(it.quantity));
    setItemUnitCost(String(it.unit_cost));
    setItemExpiryDate(it.expiry_date);
    if (it.category === 'Soft Drinks') {
      setItemFlavor(it.product_name);
      setItemSize('');
    } else {
      setItemSize(it.size || '0.5L');
    }
    setItemProductId(String(it.product_id));
    setEditingIndex(idx);
  }

  // Save New Supplier to Database (Phone mandatory, Name optional; reuses matching phone)
  async function handleCreateSupplier(e) {
    e.preventDefault();
    setSupplierError('');
    if (!newSupplierPhone.trim()) {
      setSupplierError('Supplier phone number is required.');
      return;
    }

    setSavingSupplier(true);
    try {
      const res = await createSupplier({
        ...(newSupplierName.trim() ? { name: newSupplierName.trim() } : {}),
        phone: newSupplierPhone.trim(),
        address: newSupplierAddress.trim() || undefined,
      });

      if (!res?.success) {
        setSupplierError(res?.message || 'Failed to save supplier.');
        return;
      }

      // Refresh suppliers list and auto-select
      const supRes = await listSuppliers();
      if (supRes?.success) setSuppliers(supRes.data || []);
      setSelectedSupplierId(String(res.data.supplier_id));
      setIsAddingNewSupplier(false);
      setNewSupplierName('');
      setNewSupplierPhone('');
      setNewSupplierAddress('');
      const displayLabel =
        res.data.name && res.data.name !== res.data.phone
          ? `${res.data.name} (${res.data.phone})`
          : res.data.phone;
      setStatusMessage({
        type: 'success',
        text: res.data.reused
          ? `Existing supplier "${displayLabel}" matched by phone and selected.`
          : `Supplier "${displayLabel}" added and selected.`,
      });
    } catch {
      setSupplierError('Network error saving supplier.');
    } finally {
      setSavingSupplier(false);
    }
  }

  // Final Purchase Submission
  async function handleSavePurchase(e) {
    e.preventDefault();
    setStatusMessage(null);

    // Validate supplier
    if (!selectedSupplierId) {
      setStatusMessage({ type: 'error', text: 'Please select a supplier.' });
      return;
    }

    if (selectedSupplierObj && (!selectedSupplierObj.is_active || selectedSupplierObj.name?.toLowerCase().includes('eden'))) {
      setStatusMessage({ type: 'error', text: 'Eden Supplier is inactive and cannot accept new purchases.' });
      return;
    }

    // Validate purchase items (uses current item directly if no multi-item list)
    if (effectiveItems.length === 0) {
      setStatusMessage({
        type: 'error',
        text: currentConfigured.error || 'Please complete the purchase item details.',
      });
      return;
    }

    // Validate payments
    if (paidValidation) {
      setStatusMessage({ type: 'error', text: paidValidation });
      return;
    }

    if (paidDecimal.gt(grandTotalDecimal)) {
      setStatusMessage({ type: 'error', text: `Amount paid (${formatETB(paidDecimal.toNumber())}) cannot exceed grand total (${formatETB(grandTotal)}).` });
      return;
    }

    if (paidDecimal.lt(0) || Number(amountPaid) < 0) {
      setStatusMessage({ type: 'error', text: 'Amount paid cannot be negative.' });
      return;
    }

    if (paidDecimal.gt(0) && (paymentMethod === 'bank' || paymentMethod === 'mobile') && !paymentReference.trim()) {
      setStatusMessage({ type: 'error', text: 'Bank or Mobile transfer requires a payment reference.' });
      return;
    }

    setShowConfirmModal(true);
  }

  async function confirmSavePurchase() {
    if (submitting) return;
    setSubmitting(true);

    try {
      const effectivePaid = isStaff ? 0 : paid;
      const payload = {
        supplier_id: parseInt(selectedSupplierId, 10),
        items: effectiveItems.map(it => ({
          ...(it.product_id
            ? { product_id: it.product_id }
            : {
                category: it.category,
                brand: it.brand,
                size: it.size,
                product_name: it.product_name,
              }),
          quantity: it.quantity,
          unit_cost: parseFloat(it.unit_cost),
          expiry_date: it.expiry_date,
          purchase_unit: it.purchase_unit,
        })),
        notes: notes.trim() || undefined,
        amount_paid: effectivePaid,
        payment_method: isStaff ? 'cash' : paymentMethod,
        payment_reference: isStaff ? undefined : (paymentReference.trim() || undefined),
      };

      const res = await createPurchase(payload);

      if (res.success) {
        setShowConfirmModal(false);
        setStatusMessage({
          type: 'success',
          text: isStaff
            ? t('purchases.form.savedStaffSuccess', 'Purchase #{{id}} saved successfully! Stock inventory has been updated.', { id: res.data.purchase_id })
            : t('purchases.form.savedAdminSuccess', 'Purchase #{{id}} saved successfully! Total: {{total}} | Paid: {{paid}} | {{status}}', {
                id: res.data.purchase_id,
                total: formatETB(grandTotal),
                paid: formatETB(paid),
                status: paymentStatusText,
              }),
        });

        // Reset form and refresh catalogue so newly auto-created variants appear
        setPurchaseItems([]);
        setAmountPaid('0.00');
        setPaymentPreset('credit');
        setPaymentReference('');
        setNotes('');
        setEditingIndex(null);
        await loadData();

        if (onSuccess) onSuccess();
      } else {
        setShowConfirmModal(false);
        setStatusMessage({ type: 'error', text: res.message || t('purchases.form.saveFailed', 'Failed to save purchase.') });
      }
    } catch (err) {
      console.error('Purchase submission error:', err);
      setShowConfirmModal(false);
      setStatusMessage({ type: 'error', text: t('purchases.form.saveNetworkError', 'Network or server error while saving purchase.') });
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass = 'w-full bg-slate-900/80 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const selectClass = 'w-full bg-slate-900/80 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1';

  return (
    <div className="space-y-6">
      {/* Status Alert Banner */}
      {statusMessage && (
        <div
          className={`p-4 rounded-xl text-sm font-medium border flex items-center justify-between ${
            statusMessage.type === 'success'
              ? 'bg-green-500/10 border-green-500/30 text-green-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-400 hover:text-white text-xs ml-4"
          >
            ✕
          </button>
        </div>
      )}

      {/* ================================================================ */}
      {/* 1. TOP CATEGORY BUTTONS: EXACTLY THREE BUTTONS                  */}
      {/* ================================================================ */}
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-4">
        <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
          {t('purchases.form.selectCategory', 'Select Category')}
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {activeDbCategories.map(catObj => {
            const cat = catObj.name;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={catObj.category_id || cat}
                type="button"
                onClick={() => handleCategoryChange(cat)}
                className={`py-3 px-4 rounded-xl font-bold text-sm uppercase tracking-wider transition-all min-h-[48px] ${
                  isSelected
                    ? 'bg-blue-600 text-white keep-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400'
                    : 'bg-slate-800/80 text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                [ {cat.toUpperCase()} ]
              </button>
            );
          })}
        </div>
      </div>

      {/* ================================================================ */}
      {/* 2. SUPPLIER SELECTION & SEARCH                                  */}
      {/* ================================================================ */}
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-bold text-white text-sm">{t('purchases.form.supplierSelectionTitle', 'Supplier Selection')}</h3>
            <p className="text-xs text-slate-400">
              {isStaff ? t('purchases.form.supplierStaffSub', 'Search and select a registered supplier.') : t('purchases.form.supplierAdminSub', 'Search existing suppliers or add a new one.')}
            </p>
          </div>
          {!isStaff && (
            <button
              type="button"
              onClick={() => {
                setIsAddingNewSupplier(!isAddingNewSupplier);
                setSupplierError('');
              }}
              className="text-xs text-blue-400 hover:text-blue-300 font-semibold px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20"
            >
              {isAddingNewSupplier ? `✕ ${t('common.cancel', 'Cancel')}` : t('purchases.form.addNewSupplierBtn', '+ Add New Supplier')}
            </button>
          )}
        </div>

        {/* Add New Supplier Modal/Card */}
        {!isStaff && isAddingNewSupplier ? (
          <form onSubmit={handleCreateSupplier} className="bg-slate-800/60 rounded-xl p-4 border border-white/10 space-y-3 mb-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-green-400">{t('purchases.form.addNewSupplierHeading', 'Add New Supplier to Database')}</h4>
            {supplierError && (
              <div className="p-2 rounded bg-red-500/10 border border-red-500/30 text-red-400 text-xs">{supplierError}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={labelClass}>{t('common.phone', 'Phone')} *</label>
                <input
                  type="text"
                  required
                  value={newSupplierPhone}
                  onChange={e => setNewSupplierPhone(e.target.value)}
                  placeholder="0911223344 or +251911223344"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{t('purchases.form.supplierNameOptional', 'Supplier Name (Optional)')}</label>
                <input
                  type="text"
                  value={newSupplierName}
                  onChange={e => setNewSupplierName(e.target.value)}
                  placeholder="e.g., East Africa Bottling"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{t('purchases.form.addressOptional', 'Address (Optional)')}</label>
                <input
                  type="text"
                  value={newSupplierAddress}
                  onChange={e => setNewSupplierAddress(e.target.value)}
                  placeholder="Addis Ababa"
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="submit"
                disabled={savingSupplier}
                className="px-4 py-2 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white keep-white text-xs font-bold rounded-lg"
              >
                {savingSupplier ? t('purchases.form.savingSupplier', 'Saving Supplier...') : t('purchases.form.saveSelectSupplier', 'Save & Select Supplier')}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>{t('purchases.form.searchSupplierPhoneRequired', 'Search Supplier by Phone *')}</label>
                <input
                  type="tel"
                  required
                  value={supplierSearch}
                  onChange={e => setSupplierSearch(e.target.value)}
                  placeholder={t('purchases.form.searchSupplierPhonePlaceholder', 'Enter supplier phone (e.g. 0911... or +251911...)')}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>{t('purchases.form.selectSupplierRequired', 'Select Supplier *')}</label>
                <select
                  value={selectedSupplierId}
                  onChange={e => setSelectedSupplierId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">{t('purchases.form.chooseSupplierOption', '-- Choose Supplier --')}</option>
                  {filteredSuppliers.map(s => {
                    const label = s.name && s.name !== s.phone
                      ? `${s.name} (${s.phone || t('common.noPhone', 'No phone')})`
                      : (s.phone || s.name);
                    return (
                      <option key={s.supplier_id} value={s.supplier_id}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
            {supplierSearch.trim() && filteredSuppliers.length === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300">
                <span>{t('purchases.form.noSupplierPhoneMatch', 'No supplier found with phone matching "{{query}}".', { query: supplierSearch.trim() })}</span>
                <button
                  type="button"
                  onClick={() => {
                    setNewSupplierPhone(supplierSearch.trim());
                    setIsAddingNewSupplier(true);
                    setSupplierError('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  + {t('purchases.form.addSupplierBtn', 'Add Supplier')} ({supplierSearch.trim()})
                </button>
              </div>
            )}
          </div>
        )}

        {selectedSupplierObj && (
          <div className="mt-3 text-xs text-slate-300 bg-blue-500/10 border border-blue-500/20 rounded-lg p-2.5 flex items-center gap-2">
            <span className="font-semibold text-blue-400">{t('purchases.form.selectedSupplierColon', 'Selected Supplier:')}</span>
            <span>
              {selectedSupplierObj.name && selectedSupplierObj.name !== selectedSupplierObj.phone
                ? `${selectedSupplierObj.name} (${selectedSupplierObj.phone})`
                : selectedSupplierObj.phone}
            </span>
          </div>
        )}
      </div>

      {/* ================================================================ */}
      {/* 3. ITEM CONFIGURATION / ENTRY FORM                               */}
      {/* ================================================================ */}
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div>
            <h3 className="font-bold text-white text-sm">
              {editingIndex !== null
                ? t('purchases.form.editItemNum', 'Edit Item #{{num}}', { num: editingIndex + 1 })
                : t('purchases.form.configurePurchaseItem', 'Configure Purchase Item')} ({selectedCategory})
            </h3>
            <p className="text-xs text-slate-400">
              {!categoryRequiresSize
                ? t('purchases.form.selectBrandProductNoSize', 'Select Brand and Product (Size is not applicable).')
                : t('purchases.form.selectBrandSize', 'Select Brand and Size.')}
            </p>
          </div>
          {editingIndex !== null && (
            <button
              type="button"
              onClick={() => setEditingIndex(null)}
              className="text-xs text-amber-400 hover:text-amber-300 font-semibold"
            >
              {t('purchases.form.cancelEdit', 'Cancel Edit')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {/* 1. BRAND */}
          <div>
            <label className={labelClass}>1. {t('products.brand', 'Brand')} *</label>
            <select
              value={itemBrand}
              onChange={e => setItemBrand(e.target.value)}
              className={selectClass}
            >
              <option value="">{t('purchases.form.selectBrandOption', '-- Select Brand --')}</option>
              {availableBrands.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {/* 2. PRODUCT / FLAVOR (NON-SIZED CATEGORIES) */}
          {!categoryRequiresSize && (
            <div>
              <label className={labelClass}>2. {t('sales.quickForm.productFlavor', 'Flavour / Product')} *</label>
              <select
                value={itemFlavor}
                onChange={e => setItemFlavor(e.target.value)}
                disabled={!itemBrand}
                className={selectClass}
              >
                <option value="">{t('purchases.form.selectProductOption', '-- Select Product --')}</option>
                {nonSizedProductOptions.map(opt => (
                  <option
                    key={opt.flavor}
                    value={opt.flavor}
                    disabled={!opt.availableInDb}
                  >
                    {opt.flavor} {!opt.availableInDb ? `(${t('purchases.form.notInDb', 'Not in DB')})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 2. SIZE (SIZED CATEGORIES) */}
          {categoryRequiresSize && (
            <div>
              <label className={labelClass}>2. {t('products.size', 'Size')} *</label>
              <select
                value={itemSize}
                onChange={e => setItemSize(e.target.value)}
                className={selectClass}
              >
                {categoryAllowedSizes.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          {/* 3. QUANTITY */}
          <div>
            <label className={labelClass}>3. {t('orders.quantity', 'Quantity')} ({itemPurchaseUnit}s) *</label>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={itemQuantity}
              onChange={e => setItemQuantity(e.target.value)}
              placeholder="e.g., 10"
              className={inputClass}
            />
          </div>

          {/* 4. COST PER PURCHASE UNIT */}
          <div>
            <label className={labelClass}>4. {t('purchases.form.costPerUnitEtb', 'Cost per {{unit}} (ETB) *', { unit: itemPurchaseUnit })}</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={itemUnitCost}
              onChange={e => setItemUnitCost(e.target.value)}
              placeholder="e.g., 40.00"
              className={inputClass}
            />
          </div>

          {/* 5. EXPIRY DATE */}
          <div>
            <label className={labelClass}>5. {t('reports.expiryDateCol', 'Expiry Date')} *</label>
            <input
              type="date"
              required
              value={itemExpiryDate}
              onChange={e => setItemExpiryDate(e.target.value)}
              className={`${inputClass} dark:[color-scheme:dark]`}
            />
          </div>
        </div>

        {/* Disambiguation selector ONLY when multiple active products share the same brand & size */}
        {categoryRequiresSize && itemBrand && sizeProducts.length > 1 && (
          <div className="max-w-md">
            <label className={labelClass}>{t('purchases.form.selectMatchingProduct', 'Select Matching Product')} ({itemBrand} {itemSize})</label>
            <select
              value={itemProductId}
              onChange={e => setItemProductId(e.target.value)}
              className={selectClass}
            >
              {sizeProducts.map(p => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} ({p.size})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Active Product Confirmation Badge */}
        {categoryRequiresSize && itemBrand && selectedProductObj && (
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-400">✓ {t('purchases.form.activeProductSelectedColon', 'Active Product Selected:')}</span>
              <span><strong>{selectedProductObj.name}</strong> ({itemBrand} {selectedProductObj.size || itemSize})</span>
            </div>
            <span className="text-[11px] text-emerald-400/70 font-mono">ID: {selectedProductObj.product_id}</span>
          </div>
        )}

        {/* Inactive Product Alert */}
        {categoryRequiresSize && itemBrand && !activeSizeMatch && inactiveSizeMatch && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-1.5 text-red-400">
              <span>⚠️</span>
              <span>{t('purchases.form.inactiveProductNotice', 'Inactive Product Notice')}</span>
            </div>
            <p>
              {t('purchases.form.inactiveProductDesc', 'Product "{{name}}" ({{brand}} {{size}}) exists in the database catalogue but is currently INACTIVE.', {
                name: inactiveSizeMatch.name,
                brand: itemBrand,
                size: itemSize,
              })}
            </p>
            <p className="text-red-400/80">
              {t('purchases.form.inactiveProductActionHint', 'Inactive products cannot be purchased or reactivated from this form. Please review its status in Catalogue Management.')}
            </p>
          </div>
        )}

        {/* Auto-Catalogue Notice for sized variants not yet registered */}
        {categoryRequiresSize && itemBrand && !activeSizeMatch && !inactiveSizeMatch && (
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <span className="text-base leading-none">✓</span>
                <span>
                  {t('purchases.form.autoCatalogueNotice', '{{brand}} {{category}} ({{size}}) will be automatically registered in the catalogue when you save this purchase.', {
                    brand: itemBrand,
                    category: selectedCategory,
                    size: itemSize,
                  })}
                </span>
              </div>
              {!isStaff && !isAddingNewProduct && (
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingNewProduct(true);
                    setNewProductName('');
                    setNewProductError('');
                  }}
                  className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
                >
                  {t('purchases.form.customNameOptional', 'Custom Name (Optional)')}
                </button>
              )}
            </div>

            {/* Inline Add New Product Form */}
            {!isStaff && isAddingNewProduct && (
              <div className="mt-3 pt-3 border-t border-amber-500/20 bg-slate-900/90 rounded-xl p-4 space-y-3.5 border">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-white text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <span className="text-amber-400">+</span> {t('purchases.form.registerNewProductTitle', 'Register New Product in Catalogue')}
                  </h4>
                  <button
                    type="button"
                    onClick={() => { setIsAddingNewProduct(false); setNewProductError(''); }}
                    className="text-slate-400 hover:text-white text-xs"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                </div>

                {newProductError && (
                  <div className="p-2.5 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-xs">
                    {newProductError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className={labelClass}>{t('purchases.form.categoryLocked', 'Category (Locked)')}</label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={selectedCategory}
                      className={`${inputClass} opacity-60 cursor-not-allowed bg-slate-800`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{t('purchases.form.brandLocked', 'Brand (Locked)')}</label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={itemBrand}
                      className={`${inputClass} opacity-60 cursor-not-allowed bg-slate-800`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{t('purchases.form.sizeLocked', 'Size (Locked)')}</label>
                    <input
                      type="text"
                      readOnly
                      disabled
                      value={itemSize}
                      className={`${inputClass} opacity-60 cursor-not-allowed bg-slate-800`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>{t('purchases.form.containerLabel', 'Container')}</label>
                    <select
                      value={newProductContainer}
                      onChange={e => setNewProductContainer(e.target.value)}
                      className={selectClass}
                    >
                      <option value="pet">PET</option>
                      <option value="glass">Glass</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className={labelClass}>{t('products.productName', 'Product Name')} *</label>
                  <input
                    type="text"
                    required
                    value={newProductName}
                    onChange={e => setNewProductName(e.target.value)}
                    placeholder={`e.g., ${itemBrand} ${selectedCategory}`}
                    className={inputClass}
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    {t('purchases.form.sellingPriceNotRequiredHint', 'Selling price is not required to receive incoming stock. The owner can configure the selling price later before selling in POS.')}
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-white/5">
                  <button
                    type="button"
                    onClick={() => { setIsAddingNewProduct(false); setNewProductError(''); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-medium"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={newProductSaving || !newProductName.trim()}
                    onClick={handleCreateProduct}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs transition-colors shadow-sm"
                  >
                    {newProductSaving ? t('purchases.form.savingProduct', 'Saving Product...') : t('purchases.form.createSelectProduct', 'Create & Select Product')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Calculated Line Total (no separate Add Item step required) */}
        <div className="flex flex-col sm:flex-row items-center justify-between pt-3 border-t border-white/5 gap-3">
          {!isStaff ? (
            <div className="text-sm">
              <span className="text-slate-400">{t('purchases.form.calculatedTotalColon', 'Calculated Total:')} </span>
              <span className="font-bold text-white text-base">
                {formatETB(currentLineTotalDecimal.toNumber())}
              </span>
              <span className="text-xs text-slate-500 ml-2">
                ({itemQuantity || 0} {itemPurchaseUnit}s × {itemUnitCost || 0} ETB)
              </span>
            </div>
          ) : (
            <div className="text-xs text-slate-400">
              {t('purchases.form.staffIntakeNotice', 'Recording stock intake ({{qty}} {{unit}}s) · Supplier settlement handled by Manager/Admin.', {
                qty: itemQuantity || 0,
                unit: itemPurchaseUnit,
              })}
            </div>
          )}

          {purchaseItems.length > 0 && (
            <button
              type="button"
              onClick={handleAddItem}
              className="w-full sm:w-auto px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 font-semibold text-xs transition-colors min-h-[40px]"
            >
              {editingIndex !== null ? `✓ ${t('purchases.form.updateItemBatch', 'Update Item in Batch')}` : t('purchases.form.addAnotherItem', '+ Add Another Item')}
            </button>
          )}
        </div>
      </div>

      {/* Optional Multi-Item Batch Table (shown only if items were queued) */}
      {purchaseItems.length > 0 && (
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5">
        <h3 className="font-bold text-white text-sm mb-3">{t('purchases.form.queuedItemsCount', 'Queued Purchase Items ({{count}})', { count: purchaseItems.length })}</h3>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-800/60 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">{t('products.productName', 'Product')}</th>
                <th className="py-3 px-3">{t('products.brand', 'Brand')}</th>
                <th className="py-3 px-3">{t('products.size', 'Size')}</th>
                <th className="py-3 px-3 text-right">{t('orders.quantity', 'Quantity')}</th>
                <th className="py-3 px-3 text-center">{t('stock.unitCol', 'Unit')}</th>
                {!isStaff && (
                  <>
                    <th className="py-3 px-3 text-right">{t('purchases.costPerUnit', 'Cost / Unit')}</th>
                    <th className="py-3 px-3 text-right">{t('orders.subtotal', 'Subtotal')}</th>
                  </>
                )}
                <th className="py-3 px-3 text-center">{t('common.actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {purchaseItems.length === 0 ? (
                <tr>
                  <td colSpan={isStaff ? 7 : 9} className="py-6 text-center text-slate-500 text-sm italic">
                    {t('purchases.form.noItemsQueued', 'No items added yet.')}
                  </td>
                </tr>
              ) : (
                purchaseItems.map((item, idx) => (
                  <tr key={idx} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                    <td className="py-3 px-3 text-slate-400 font-mono text-xs">{idx + 1}</td>
                    <td className="py-3 px-3 font-semibold text-white">{item.product_name}</td>
                    <td className="py-3 px-3 text-slate-300">{item.brand}</td>
                    <td className="py-3 px-3 text-slate-300">{item.size || '—'}</td>
                    <td className="py-3 px-3 text-right font-medium text-white">{item.quantity}</td>
                    <td className="py-3 px-3 text-center">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-300 border border-white/10">
                        {item.purchase_unit}
                      </span>
                    </td>
                    {!isStaff && (
                      <>
                        <td className="py-3 px-3 text-right text-slate-300">{formatETB(item.unit_cost)}</td>
                        <td className="py-3 px-3 text-right font-bold text-white">{formatETB(item.line_total)}</td>
                      </>
                    )}
                    <td className="py-3 px-3 text-center space-x-2">
                      <button
                        type="button"
                        onClick={() => handleEditItem(idx)}
                        className="text-blue-400 hover:text-blue-300 text-xs font-medium"
                      >
                        {t('common.edit', 'Edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(idx)}
                        className="text-red-400 hover:text-red-300 text-xs font-medium"
                      >
                        {t('common.remove', 'Remove')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Grand Total Display */}
        {!isStaff && (
          <div className="flex justify-end pt-4 border-t border-white/5 mt-4">
            <div className="text-right">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mr-3">{t('pos.grandTotal', 'Grand Total')}:</span>
              <span className="text-xl font-bold text-white tracking-tight">{formatETB(grandTotal)}</span>
            </div>
          </div>
        )}
      </div>
      )}

      {/* ================================================================ */}
      {/* 5. PAYMENT SECTION & QUICK PRESETS                               */}
      {/* ================================================================ */}
      {!isStaff && (
      <div className="rounded-2xl bg-slate-900/70 border border-white/5 p-5 space-y-4">
        <h3 className="font-bold text-white text-sm">{t('purchases.form.paymentSettlementTitle', 'Payment & Settlement')}</h3>

        {/* 3 Quick Buttons */}
        <div>
          <label className={labelClass}>{t('purchases.form.paymentPresetLabel', 'Payment Preset')}</label>
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={handlePresetFullCash}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all ${
                paymentPreset === 'full'
                  ? 'bg-green-600 text-white keep-white shadow-lg shadow-green-600/30 ring-2 ring-green-400'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t('purchases.form.presetFullCash', 'Full Cash (100%)')}
            </button>
            <button
              type="button"
              onClick={handlePresetHalfPayment}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all ${
                paymentPreset === 'half'
                  ? 'bg-amber-600 text-white keep-white shadow-lg shadow-amber-600/30 ring-2 ring-amber-400'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t('purchases.form.presetHalfPayment', 'Half Payment (50%)')}
            </button>
            <button
              type="button"
              onClick={handlePresetFullCredit}
              className={`py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all ${
                paymentPreset === 'credit'
                  ? 'bg-purple-600 text-white keep-white shadow-lg shadow-purple-600/30 ring-2 ring-purple-400'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t('purchases.form.presetFullCredit', 'Full Credit (0%)')}
            </button>
          </div>
        </div>

        {/* Custom Amount & Payment Method */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>{t('pos.amountPaidEtb', 'Amount Paid (ETB)')} *</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={amountPaid}
              onChange={e => handleCustomPaidChange(e.target.value)}
              className={`${inputClass} ${paidValidation ? 'border-red-500 focus:ring-red-500' : ''}`}
            />
            {paidValidation && (
              <p className="text-red-400 text-xs mt-1 font-medium">{paidValidation}</p>
            )}
          </div>
          <div>
            <label className={labelClass}>{t('purchases.paymentMethodRequired', 'Payment Method *')}</label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value)}
              className={selectClass}
            >
              <option value="cash">{t('pos.methodCash', 'Cash')}</option>
              <option value="bank">{t('pos.methodBank', 'Bank Transfer')}</option>
              <option value="mobile">{t('pos.methodMobile', 'Mobile Money')}</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>{t('purchases.form.paymentReferenceLabel', 'Payment Reference')}</label>
            <input
              type="text"
              value={paymentReference}
              onChange={e => setPaymentReference(e.target.value)}
              placeholder={paymentMethod === 'cash' ? t('common.optional', 'Optional') : t('purchases.form.requiredForBankMobile', 'Required for Bank/Mobile')}
              className={inputClass}
            />
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className={labelClass}>{t('purchases.form.purchaseNotesOptional', 'Purchase Notes (Optional)')}</label>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            placeholder={t('purchases.form.notesPlaceholder', 'Add internal supplier reference or notes...')}
            className={inputClass}
          />
        </div>

        {/* Live Financial Summary Display Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/5">
          <div className="bg-slate-800/60 rounded-xl p-3 border border-white/5">
            <span className="text-[10px] uppercase font-bold text-slate-400">{t('pos.grandTotal', 'Grand Total')}</span>
            <p className="text-base font-bold text-white mt-0.5">{formatETB(grandTotal)}</p>
          </div>
          <div className="bg-slate-800/60 rounded-xl p-3 border border-white/5">
            <span className="text-[10px] uppercase font-bold text-slate-400">{t('purchases.amountPaid', 'Amount Paid')}</span>
            <p className="text-base font-bold text-green-400 mt-0.5">{formatETB(paid)}</p>
          </div>
          <div className="bg-slate-800/60 rounded-xl p-3 border border-white/5">
            <span className="text-[10px] uppercase font-bold text-slate-400">{t('purchases.form.remainingBalanceLabel', 'Remaining Balance')}</span>
            <p className={`text-base font-bold mt-0.5 ${remainingBalance > 0 ? 'text-red-400' : 'text-slate-300'}`}>
              {formatETB(remainingBalance)}
            </p>
          </div>
          <div className="bg-slate-800/60 rounded-xl p-3 border border-white/5">
            <span className="text-[10px] uppercase font-bold text-slate-400">{t('purchases.paymentStatusCol', 'Payment Status')}</span>
            <p className="text-xs font-semibold text-blue-400 mt-1">{paymentStatusText}</p>
          </div>
        </div>
      </div>
      )}

      {/* ================================================================ */}
      {/* 6. SUBMISSION BUTTON & CONFIRMATION MODAL                        */}
      {/* ================================================================ */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={submitting || effectiveItems.length === 0 || !selectedSupplierId || Boolean(paidValidation)}
          onClick={handleSavePurchase}
          className="px-6 py-3.5 rounded-xl bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white keep-white font-bold text-sm uppercase tracking-wider transition-all shadow-lg shadow-green-600/20 min-h-[48px]"
        >
          {submitting
            ? t('purchases.form.savingPurchase', 'Saving Purchase...')
            : isStaff
              ? t('purchases.form.savePurchaseIntake', 'Save Purchase Intake')
              : `${t('sales.quickForm.savePurchase', 'Save Purchase')} (${formatETB(grandTotal)})`}
        </button>
      </div>

      {showConfirmModal && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-purchase-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setShowConfirmModal(false);
            }
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl space-y-4">
            <h3 id="confirm-purchase-title" className="text-lg font-bold text-white">{t('purchases.form.confirmPurchaseTitle', 'Confirm Purchase')}</h3>
            <div className="text-xs text-slate-300 space-y-2 bg-slate-800/70 p-4 rounded-xl border border-white/10">
              <div className="flex justify-between">
                <span className="text-slate-400">{t('suppliers.supplierCol', 'Supplier')}:</span>
                <span className="font-semibold text-white">
                  {selectedSupplierObj?.name && selectedSupplierObj.name !== selectedSupplierObj.phone
                    ? `${selectedSupplierObj.name} (${selectedSupplierObj.phone})`
                    : selectedSupplierObj?.phone}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('orders.itemsTitle', 'Items')}:</span>
                <span className="font-semibold text-white">{effectiveItems.length}</span>
              </div>
              {!isStaff && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('pos.grandTotal', 'Grand Total')}:</span>
                    <span className="font-bold text-white">{formatETB(grandTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('purchases.amountPaid', 'Amount Paid')} ({paymentMethod.toUpperCase()}):</span>
                    <span className="font-bold text-green-400">{formatETB(paid)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('purchases.form.remainingBalanceLabel', 'Remaining Balance')}:</span>
                    <span className={`font-bold ${remainingBalance > 0 ? 'text-red-400' : 'text-slate-200'}`}>
                      {formatETB(remainingBalance)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">{t('purchases.paymentStatusCol', 'Payment Status')}:</span>
                    <span className="font-semibold text-blue-400">{paymentStatusText}</span>
                  </div>
                </>
              )}
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold min-h-[44px]"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={confirmSavePurchase}
                className="px-5 py-2.5 rounded-xl bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white keep-white text-xs font-bold uppercase tracking-wider min-h-[44px]"
              >
                {submitting ? t('common.saving', 'Saving...') : t('purchases.form.confirmAndSave', 'Confirm & Save')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
