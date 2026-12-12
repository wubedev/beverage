import { useState, useEffect } from 'react';
import Decimal from 'decimal.js-light';
import { getToken, API_URL } from '../utils/tokenUtils';
import { createSupplier, listProducts, listSuppliers } from '../services/api.service';

// Configure Decimal for financial calculations
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

function formatETB(n) {
  return `ETB ${Number(n || 0).toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ProperPurchaseForm({ onSuccess }) {
  const [suppliers, setSuppliers] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [productsByCategory, setProductsByCategory] = useState({});
  const [loadingProducts, setLoadingProducts] = useState(true);
  
  // Supplier selection mode: 'existing' or 'new'
  const [supplierMode, setSupplierMode] = useState('existing');
  const [selectedSupplier, setSelectedSupplier] = useState('');
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  
  const [items, setItems] = useState([{
    category: '',
    brand: '',
    product_name: '',
    size: '',
    product_id: '',
    quantity: '',
    unit_cost: '',
    expiry_date: ''
  }]);
  const [notes, setNotes] = useState('');
  const [amountPaid, setAmountPaid] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentReference, setPaymentReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    loadSuppliers();
    loadProductsFromDB();
  }, []);

  async function loadSuppliers() {
    try {
      const res = await listSuppliers();
      if (res.success) setSuppliers(res.data);
    } catch (error) {
      console.error('Failed to load suppliers:', error);
    }
  }

  async function loadProductsFromDB() {
    setLoadingProducts(true);
    try {
      const res = await listProducts('is_active=true');
      if (res.success && Array.isArray(res.data)) {
        setAllProducts(res.data);
        buildProductHierarchy(res.data);
      } else {
        console.error('Failed to load products:', res.message);
      }
    } catch (error) {
      console.error('Failed to load products:', error);
    } finally {
      setLoadingProducts(false);
    }
  }

  function buildProductHierarchy(products) {
    const hierarchy = {};
    
    products.forEach(product => {
      const cat = product.category_name || 'Other';
      const brandName = product.brand_name || null;
      const productName = product.name;
      const size = product.size || null;
      
      if (!hierarchy[cat]) {
        hierarchy[cat] = {
          hasBrand: false,
          brands: {},
          products: {}
        };
      }
      
      // Determine if this category uses brands (Soft Drinks, Juice)
      if (brandName) {
        hierarchy[cat].hasBrand = true;
        
        if (!hierarchy[cat].brands[brandName]) {
          hierarchy[cat].brands[brandName] = {};
        }
        
        if (!hierarchy[cat].brands[brandName][productName]) {
          hierarchy[cat].brands[brandName][productName] = [];
        }
        
        hierarchy[cat].brands[brandName][productName].push({
          product_id: product.product_id,
          size: size,
          unit_price: product.unit_price
        });
      } else {
        // No brand - direct product (Water)
        if (!hierarchy[cat].products[productName]) {
          hierarchy[cat].products[productName] = [];
        }
        
        hierarchy[cat].products[productName].push({
          product_id: product.product_id,
          size: size,
          unit_price: product.unit_price
        });
      }
    });
    
    setProductsByCategory(hierarchy);
  }

  function handleSupplierModeChange(mode) {
    setSupplierMode(mode);
    // Reset fields when switching modes
    if (mode === 'existing') {
      setNewSupplierName('');
      setNewSupplierPhone('');
    } else {
      setSelectedSupplier('');
    }
    setStatus(null);
  }

  function findProductBySelection(category, brand, productName, size) {
    const catData = productsByCategory[category];
    if (!catData) return null;
    
    if (catData.hasBrand && brand) {
      // Brand-based product (Soft Drinks, Juice)
      const brandProducts = catData.brands[brand];
      if (!brandProducts || !brandProducts[productName]) return null;
      
      const variants = brandProducts[productName];
      if (size) {
        // Find variant with matching size
        return variants.find(v => v.size === size);
      } else {
        // No size selection needed (Soft Drinks)
        return variants[0];
      }
    } else {
      // Direct product (Water)
      const productVariants = catData.products[productName];
      if (!productVariants) return null;
      
      if (size) {
        return productVariants.find(v => v.size === size);
      } else {
        return productVariants[0];
      }
    }
  }

  function addItem() {
    setItems([...items, {
      category: '',
      brand: '',
      product_name: '',
      size: '',
      product_id: '',
      quantity: '',
      unit_cost: '',
      expiry_date: ''
    }]);
  }

  function removeItem(index) {
    if (items.length > 1) {
      setItems(items.filter((_, i) => i !== index));
    }
  }

  function updateItem(index, field, value) {
    const newItems = [...items];
    newItems[index][field] = value;

    if (field === 'category') {
      newItems[index].brand = '';
      newItems[index].product_name = '';
      newItems[index].size = '';
      newItems[index].product_id = '';
    } else if (field === 'brand') {
      newItems[index].product_name = '';
      newItems[index].size = '';
      newItems[index].product_id = '';
    } else if (field === 'product_name') {
      newItems[index].size = '';
      newItems[index].product_id = '';
    }

    const item = newItems[index];
    const catData = productsByCategory[item.category];
    
    if (catData && item.product_name) {
      const hasBrand = catData.hasBrand;
      const needsSize = catData.hasBrand || Object.values(catData.products[item.product_name] || []).some(v => v.size);
      
      // Try to find product ID if all required fields are filled
      if ((!hasBrand || item.brand) && (!needsSize || item.size || field !== 'size')) {
        const productData = findProductBySelection(item.category, item.brand, item.product_name, item.size);
        if (productData) {
          newItems[index].product_id = productData.product_id;
          // Auto-fill unit cost with selling price as a suggestion (user can override)
          if (!newItems[index].unit_cost && productData.unit_price) {
            newItems[index].unit_cost = (parseFloat(productData.unit_price) * 0.8).toFixed(2);
          }
        }
      }
    }

    setItems(newItems);
  }

  // Calculate line subtotal using Decimal for precision
  function calculateLineSubtotal(item) {
    const qty = item.quantity ? new Decimal(item.quantity) : new Decimal(0);
    const cost = item.unit_cost ? new Decimal(item.unit_cost) : new Decimal(0);
    return qty.times(cost).toNumber();
  }

  // Calculate grand total using Decimal for precision
  function calculateTotal() {
    return items.reduce((sum, item) => {
      const lineTotal = calculateLineSubtotal(item);
      return sum.plus(new Decimal(lineTotal));
    }, new Decimal(0)).toNumber();
  }

  const total = calculateTotal();
  const paid = parseFloat(amountPaid) || 0;
  const balance = Math.max(0, total - paid);

  // Quick payment button handlers
  function handleFullCash() {
    setAmountPaid(total.toFixed(2));
    setStatus(null);
  }

  function handleHalfPayment() {
    const halfAmount = new Decimal(total).dividedBy(2).toDecimalPlaces(2).toNumber();
    setAmountPaid(halfAmount.toFixed(2));
    setStatus(null);
  }

  function handleFullCredit() {
    setAmountPaid('0');
    setStatus(null);
  }

  function validateSupplier() {
    if (supplierMode === 'existing') {
      return !!selectedSupplier;
    } else {
      // New supplier mode - both name and phone REQUIRED
      if (!newSupplierName.trim()) return false;
      if (!newSupplierPhone.trim()) return false;
      return true;
    }
  }

  function getValidationErrors() {
    const errors = [];
    
    if (!validateSupplier()) {
      if (supplierMode === 'existing') {
        errors.push('Please select a supplier');
      } else {
        errors.push('Please enter supplier name and phone number');
      }
    }
    
    if (items.length === 0) {
      errors.push('At least one item is required');
    }
    
    // Check each item for missing fields
    const incompleteItems = items.filter((item, idx) => {
      return !item.product_id || !item.quantity || !item.unit_cost || !item.expiry_date ||
             parseFloat(item.quantity) <= 0 || parseFloat(item.unit_cost) <= 0;
    });
    
    if (incompleteItems.length > 0) {
      errors.push(`Complete all fields for ${incompleteItems.length} item(s) (product, quantity > 0, cost > 0, expiry date)`);
    }
    
    if (paid > total) {
      errors.push('Amount paid cannot exceed total');
    }
    
    if (paid > 0 && (paymentMethod === 'bank' || paymentMethod === 'mobile') && !paymentReference.trim()) {
      errors.push('Bank/Mobile payments require a reference');
    }
    
    return errors;
  }

  function canSubmit() {
    return getValidationErrors().length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit()) return;

    setLoading(true);
    setStatus(null);

    try {
      let supplierId;

      // Step 1: Get or create supplier
      if (supplierMode === 'existing') {
        supplierId = parseInt(selectedSupplier);
      } else {
        // Create new supplier first
        const supplierRes = await createSupplier({
          name: newSupplierName.trim(),
          phone: newSupplierPhone.trim()
        });

        if (!supplierRes.success) {
          setStatus({ ok: false, msg: supplierRes.message || 'Failed to create supplier' });
          setLoading(false);
          return;
        }

        supplierId = supplierRes.data.supplier_id;
        
        // Reload suppliers list to include the new one
        await loadSuppliers();
      }

      // Step 2: Create purchase with the supplier ID
      const body = {
        supplier_id: supplierId,
        items: items.map(item => ({
          product_id: parseInt(item.product_id),
          quantity: parseInt(item.quantity),
          unit_cost: parseFloat(item.unit_cost),
          expiry_date: item.expiry_date
        })),
        notes: notes.trim() || undefined,
        amount_paid: paid,
        payment_method: paymentMethod,
        payment_reference: paymentReference.trim() || undefined
      };

      const res = await fetch(`/purchases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify(body)
      });

      const data = await res.json();
      if (data.success) {
        const paymentStatusText = paid >= total ? 'Paid in Full' 
                                : paid > 0 ? 'Partially Paid'
                                : 'Full Credit';
        const supplierText = supplierMode === 'new' 
          ? `New supplier "${newSupplierName}" created and ` 
          : '';
        setStatus({ 
          ok: true, 
          msg: `Purchase # saved! Total:  | ` 
        });
        
        // Reset form
        setSupplierMode('existing');
        setSelectedSupplier('');
        setNewSupplierName('');
        setNewSupplierPhone('');
        setItems([{
          category: '',
          brand: '',
          product_name: '',
          size: '',
          product_id: '',
          quantity: '',
          unit_cost: '',
          expiry_date: ''
        }]);
        setNotes('');
        setAmountPaid('0');
        setPaymentMethod('cash');
        setPaymentReference('');
        if (onSuccess) onSuccess();
      } else {
        setStatus({ ok: false, msg: data.message || 'Failed to create purchase' });
      }
    } catch (error) {
      console.error('Purchase error:', error);
      setStatus({ ok: false, msg: 'Network error. Please try again.' });
    } finally {
      setLoading(false);
    }
  }

  const inputClass = 'w-full border border-white/10 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-900/60 text-white text-sm';
  const selectClass = 'w-full border border-white/10 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-900/60 text-white text-sm';
  const labelClass = 'block text-sm font-semibold text-slate-300 mb-1';

  const getSupplierInfo = () => {
    if (supplierMode === 'existing' && selectedSupplier) {
      const supplier = suppliers.find(s => s.supplier_id === parseInt(selectedSupplier));
      return supplier;
    }
    return null;
  };

  const supplierInfo = getSupplierInfo();
  const validationErrors = getValidationErrors();
  const categories = Object.keys(productsByCategory);

  // Loading state
  if (loadingProducts) {
    return (
      <div className="bg-slate-900/70 rounded-xl shadow-2xl border border-white/10 p-6 backdrop-blur-sm">
        <h2 className="text-lg font-bold text-white mb-4">🛒 Record Purchase from Supplier</h2>
        <div className="flex items-center justify-center py-12">
          <div className="inline-flex items-center gap-3 text-slate-400">
            <svg className="animate-spin h-6 w-6 text-blue-500" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
            </svg>
            <span>Loading products catalogue...</span>
          </div>
        </div>
      </div>
    );
  }

  // No products state
  if (categories.length === 0) {
    return (
      <div className="bg-slate-900/70 rounded-xl shadow-2xl border border-white/10 p-6 backdrop-blur-sm">
        <h2 className="text-lg font-bold text-white mb-4">🛒 Record Purchase from Supplier</h2>
        <div className="bg-yellow-900/20 border border-yellow-500/30 rounded-lg p-6 text-center">
          <div className="text-4xl mb-3">📦</div>
          <h3 className="text-yellow-300 font-semibold mb-2">No Products Available</h3>
          <p className="text-yellow-200/80 text-sm mb-4">
            You need to create products before making purchases. Products can be created in the Products Management page.
          </p>
          <a
            href="/admin/products/new"
            className="inline-block px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg transition text-sm"
          >
            Create Your First Product
          </a>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 className="text-lg font-bold text-white mb-4">🛒 Record Purchase from Supplier</h2>

      {status && (
        <div className={`mb-4 p-3 rounded-md text-sm ${
          status.ok 
            ? 'bg-green-900/30 text-green-200 border border-green-500/30' 
            : 'bg-red-900/30 text-red-200 border border-red-500/30'
        }`}>
          {status.msg}
        </div>
      )}

      {/* Supplier Selection Mode Toggle */}
      <div className="mb-4">
        <label className={labelClass}>Supplier Information <span className="text-red-500">*</span></label>
        
        {/* Mode selector tabs */}
        <div className="flex gap-2 mb-3">
          <button
            type="button"
            onClick={() => handleSupplierModeChange('existing')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              supplierMode === 'existing'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
            }`}
          >
            Select Existing Supplier
          </button>
          <button
            type="button"
            onClick={() => handleSupplierModeChange('new')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              supplierMode === 'new'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800/50 text-slate-400 hover:bg-slate-800'
            }`}
          >
            + Add New Supplier
          </button>
        </div>

        {/* OPTION 1: Select Existing Supplier */}
        {supplierMode === 'existing' && (
          <div>
            <select 
              value={selectedSupplier} 
              onChange={e => setSelectedSupplier(e.target.value)} 
              className={selectClass} 
              required
            >
              <option value="">Select supplier...</option>
              {suppliers.map(s => (
                <option key={s.supplier_id} value={s.supplier_id}>
                  {s.name} {s.phone ? `()` : ''}
                </option>
              ))}
            </select>
            
            {/* Show selected supplier info */}
            {supplierInfo && (
              <div className="mt-2 p-2 bg-slate-800/40 rounded text-xs text-slate-300">
                <span className="font-semibold">Supplier:</span> {supplierInfo.name}
                {supplierInfo.phone && (
                  <span className="ml-3"><span className="font-semibold">Phone:</span> {supplierInfo.phone}</span>
                )}
                {!supplierInfo.phone && (
                  <span className="ml-3 text-slate-500 italic">Phone: Not provided</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* OPTION 2: Add New Supplier */}
        {supplierMode === 'new' && (
          <div className="space-y-3 p-3 bg-slate-800/30 rounded-lg border border-white/5">
            <div>
              <label className={labelClass}>Supplier Name <span className="text-red-500">*</span></label>
              <input
                type="text"
                value={newSupplierName}
                onChange={e => setNewSupplierName(e.target.value)}
                placeholder="e.g. ABC Distributors"
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className={labelClass}>Phone Number <span className="text-red-500">*</span></label>
              <input
                type="tel"
                value={newSupplierPhone}
                onChange={e => setNewSupplierPhone(e.target.value)}
                placeholder="e.g. +251911234567"
                className={inputClass}
                required
              />
              <p className="text-xs text-slate-400 mt-1">
                Phone number is required for new suppliers
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Items */}
      <div className="mb-4">
        <div className="flex items-center justify-between mb-2">
          <label className={labelClass}>Purchase Items <span className="text-red-500">*</span></label>
          <button type="button" onClick={addItem} className="text-blue-400 hover:text-blue-300 text-sm font-medium">
            + Add Item
          </button>
        </div>

        <div className="space-y-4">
          {items.map((item, index) => {
            const catData = productsByCategory[item.category];
            const hasBrand = catData?.hasBrand || false;
            const brands = hasBrand ? Object.keys(catData.brands) : [];
            const productNames = hasBrand && item.brand 
              ? Object.keys(catData.brands[item.brand] || {})
              : Object.keys(catData?.products || {});
            
            // Check if size selection is needed
            let sizeOptions = [];
            let needsSize = false;
            if (item.product_name && catData) {
              if (hasBrand && item.brand) {
                const variants = catData.brands[item.brand][item.product_name] || [];
                sizeOptions = variants.map(v => v.size).filter(Boolean);
                needsSize = sizeOptions.length > 1 || (sizeOptions.length === 1 && sizeOptions[0]);
              } else {
                const variants = catData.products[item.product_name] || [];
                sizeOptions = variants.map(v => v.size).filter(Boolean);
                needsSize = sizeOptions.length > 1 || (sizeOptions.length === 1 && sizeOptions[0]);
              }
            }
            
            const lineSubtotal = calculateLineSubtotal(item);
            const hasValidSubtotal = item.quantity && item.unit_cost && parseFloat(item.quantity) > 0 && parseFloat(item.unit_cost) > 0;

            return (
              <div key={index} className="p-4 bg-slate-800/40 rounded-lg border border-white/5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  {/* Category */}
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Category</label>
                    <select 
                      value={item.category} 
                      onChange={e => updateItem(index, 'category', e.target.value)}
                      className={selectClass}
                      required
                    >
                      <option value="">Select...</option>
                      {categories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  {/* Brand (if category has brands) */}
                  {hasBrand && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Brand</label>
                      <select 
                        value={item.brand} 
                        onChange={e => updateItem(index, 'brand', e.target.value)}
                        className={selectClass}
                        required
                      >
                        <option value="">Select...</option>
                        {brands.map(b => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Product Name */}
                  {item.category && (!hasBrand || item.brand) && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Product</label>
                      <select 
                        value={item.product_name} 
                        onChange={e => updateItem(index, 'product_name', e.target.value)}
                        className={selectClass}
                        required
                      >
                        <option value="">Select...</option>
                        {productNames.map(name => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Size (if product has multiple sizes) */}
                  {needsSize && item.product_name && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Size</label>
                      <select 
                        value={item.size} 
                        onChange={e => updateItem(index, 'size', e.target.value)}
                        className={selectClass}
                        required
                      >
                        <option value="">Select...</option>
                        {sizeOptions.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Product ID indicator */}
                {item.product_id ? (
                  <div className="text-xs text-green-400">
                    ✓ Product ID: {item.product_id}
                  </div>
                ) : item.product_name && (
                  <div className="text-xs text-yellow-400">
                    {needsSize && !item.size ? '⚠ Select size to continue' : '⚠ Product not identified'}
                  </div>
                )}

                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-4 sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={item.quantity}
                      onChange={e => updateItem(index, 'quantity', e.target.value)}
                      placeholder="10"
                      className={inputClass}
                      required
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="block text-xs text-slate-400 mb-1">Unit Cost (ETB)</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={item.unit_cost}
                      onChange={e => updateItem(index, 'unit_cost', e.target.value)}
                      placeholder="180.00"
                      className={inputClass}
                      required
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-5">
                    <label className="block text-xs text-slate-400 mb-1">Expiry Date</label>
                    <input
                      type="date"
                      value={item.expiry_date}
                      onChange={e => updateItem(index, 'expiry_date', e.target.value)}
                      className={inputClass}
                      required
                    />
                  </div>

                  <div className="col-span-12 sm:col-span-1 flex items-end">
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      disabled={items.length === 1}
                      className="w-full px-2 py-2 bg-red-500/20 hover:bg-red-500/30 disabled:opacity-30 text-red-400 rounded-md text-xs transition"
                      title="Remove item"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {/* Line Subtotal */}
                {hasValidSubtotal && (
                  <div className="flex justify-end items-center gap-2 text-sm pt-2 border-t border-white/5">
                    <span className="text-slate-400">
                      Subtotal ({item.quantity} × {formatETB(item.unit_cost)})
                    </span>
                    <span className="font-bold text-white">
                      {formatETB(lineSubtotal)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Notes */}
      <div className="mb-4">
        <label className={labelClass}>Notes (optional)</label>
        <input
          type="text"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="e.g. Purchase order #123"
          className={inputClass}
        />
      </div>

      {/* Payment Section */}
      {total > 0 && (
        <div className="mb-4 border border-white/10 rounded-lg p-4 bg-slate-800/30">
          <h3 className="text-sm font-bold text-slate-200 mb-3">💳 Payment</h3>

          {/* Quick Payment Buttons */}
          <div className="flex flex-wrap gap-2 mb-3">
            <button 
              type="button"
              onClick={handleFullCash}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-green-500/20 hover:bg-green-500/30 text-green-400 border border-green-500/30 transition min-h-[36px]"
            >
              Full Cash
            </button>
            <button 
              type="button"
              onClick={handleHalfPayment}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-400 border border-yellow-500/30 transition min-h-[36px]"
            >
              Half Payment
            </button>
            <button 
              type="button"
              onClick={handleFullCredit}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 transition min-h-[36px]"
            >
              Full Credit
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
            <div>
              <label className={labelClass}>Amount Paid (ETB)</label>
              <input
                type="number"
                min="0"
                max={total}
                step="0.01"
                value={amountPaid}
                onChange={e => {
                  const val = parseFloat(e.target.value) || 0;
                  if (val <= total) {
                    setAmountPaid(e.target.value);
                  }
                  setStatus(null);
                }}
                className={inputClass}
              />
              {paid > total && (
                <p className="text-xs text-red-400 mt-1">Cannot exceed total</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Method</label>
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className={selectClass}>
                <option value="cash">Cash</option>
                <option value="bank">Bank</option>
                <option value="mobile">Mobile</option>
                <option value="other">Other</option>
              </select>
            </div>

            {(paymentMethod === 'bank' || paymentMethod === 'mobile') && paid > 0 && (
              <div>
                <label className={labelClass}>Reference <span className="text-red-500">*</span></label>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={e => setPaymentReference(e.target.value)}
                  placeholder="Transaction ref"
                  className={inputClass}
                  required
                />
              </div>
            )}
          </div>

          {/* Payment Summary Cards */}
          <div className="grid grid-cols-3 gap-2 text-sm">
            <div className="bg-slate-900/50 rounded p-2 text-center">
              <p className="text-slate-400 text-xs">Total</p>
              <p className="font-bold text-white">{formatETB(total)}</p>
            </div>
            <div className="bg-slate-900/50 rounded p-2 text-center">
              <p className="text-slate-400 text-xs">Paid</p>
              <p className="font-bold text-green-400">{formatETB(paid)}</p>
            </div>
            <div className="bg-slate-900/50 rounded p-2 text-center">
              <p className="text-slate-400 text-xs">Balance</p>
              <p className={`font-bold ${balance > 0 ? 'text-red-400' : 'text-green-400'}`}>
                {formatETB(balance)}
              </p>
            </div>
          </div>

          {/* Balance Info Message */}
          {balance > 0 && total > 0 && (
            <p className="mt-2 text-xs text-yellow-400 font-medium">
              ℹ This will add {formatETB(balance)} to the supplier payable balance.
            </p>
          )}
        </div>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={!canSubmit() || loading}
        className="w-full sm:w-auto px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold rounded-lg transition"
      >
        {loading ? 'Creating...' : '🛒 Create Purchase'}
      </button>
      
      {/* Improved Validation Messages */}
      {!canSubmit() && !loading && validationErrors.length > 0 && (
        <div className="mt-3 p-3 bg-yellow-900/20 border border-yellow-500/30 rounded-lg">
          <p className="text-xs font-semibold text-yellow-400 mb-1">⚠ Please fix the following:</p>
          <ul className="text-xs text-yellow-300 list-disc list-inside space-y-1">
            {validationErrors.map((error, idx) => (
              <li key={idx}>{error}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
