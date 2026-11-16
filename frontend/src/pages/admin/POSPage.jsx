import { useState, useEffect } from 'react';
import { getPosCatalog, checkout, getWalkIn, listRetailers, listDeliveryRates } from '../../services/api.service';
import { formatETB } from '../../utils/format';

export default function POSPage() {
  const [catalog, setCatalog] = useState([]);
  const [cart, setCart] = useState([]);
  const [retailers, setRetailers] = useState([]);
  const [retailerId, setRetailerId] = useState('');
  const [deliveryType, setDeliveryType] = useState('pickup');
  const [deliveryZone, setDeliveryZone] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    Promise.all([getPosCatalog(), listRetailers('is_approved=true')]).then(([cRes, rRes]) => {
      if (cRes.success) setCatalog(cRes.data);
      if (rRes.success) setRetailers(rRes.data);
      setLoading(false);
    });
  }, []);

  const addToCart = (product) => {
    setCart(prev => {
      const existing = prev.find(i => i.product_id === product.product_id);
      if (existing) {
        return prev.map(i => i.product_id === product.product_id ? { ...i, quantity: i.quantity + 1 } : i);
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQty = (productId, qty) => {
    if (qty <= 0) {
      setCart(prev => prev.filter(i => i.product_id !== productId));
    } else {
      setCart(prev => prev.map(i => i.product_id === productId ? { ...i, quantity: qty } : i));
    }
  };

  const subtotal = cart.reduce((sum, i) => sum + Number(i.unit_price) * i.quantity, 0);

  const handleCheckout = async () => {
    setError(''); setSuccess('');
    if (!retailerId) return setError('Select a retailer');
    if (cart.length === 0) return setError('Cart is empty');

    const data = {
      retailer_id: parseInt(retailerId, 10),
      items: cart.map(i => ({ product_id: i.product_id, quantity: i.quantity })),
      delivery_type: deliveryType,
      delivery_zone: deliveryType === 'owner_delivery' ? deliveryZone : undefined,
      payment_amount: paymentAmount ? parseFloat(paymentAmount) : 0,
      payment_method: paymentMethod,
      shown_total: subtotal,
    };

    const res = await checkout(data);
    if (res.success) {
      setSuccess(`Sale #${res.data.sale_id} completed! Total: ${formatETB(res.data.total)}`);
      setCart([]);
      setPaymentAmount('');
      // Refresh catalog
      const cRes = await getPosCatalog();
      if (cRes.success) setCatalog(cRes.data);
    } else {
      setError(res.message || 'Checkout failed');
    }
  };

  const useWalkIn = async () => {
    const res = await getWalkIn();
    if (res.success) setRetailerId(String(res.data.retailer_id));
  };

  const filtered = catalog.filter(p =>
    p.product_name.toLowerCase().includes(search.toLowerCase()) ||
    p.brand_name.toLowerCase().includes(search.toLowerCase()) ||
    p.category_name.toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return <div className="text-center py-10">Loading...</div>;

  return (
    <div className="flex gap-6 h-full">
      {/* Product catalog */}
      <div className="flex-1">
        <h1 className="text-2xl font-bold mb-4">Point of Sale</h1>
        <input
          type="text" placeholder="Search products..." value={search} onChange={e => setSearch(e.target.value)}
          className="w-full px-3 py-2 border rounded mb-4"
        />
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {filtered.map(p => (
            <button key={p.product_id} onClick={() => addToCart(p)}
              className="bg-white p-3 rounded shadow hover:shadow-md text-left">
              <p className="font-medium text-sm">{p.product_name} {p.size}</p>
              <p className="text-xs text-gray-500">{p.brand_name} · {p.container}</p>
              <p className="text-blue-600 font-bold mt-1">{formatETB(p.unit_price)}</p>
              <p className="text-xs text-gray-400">{p.available} available</p>
            </button>
          ))}
        </div>
      </div>

      {/* Cart */}
      <div className="w-96 bg-white rounded-lg shadow p-4 flex flex-col">
        <h2 className="font-bold text-lg mb-3">Cart</h2>

        {error && <div className="bg-red-50 text-red-700 p-2 rounded text-sm mb-2">{error}</div>}
        {success && <div className="bg-green-50 text-green-700 p-2 rounded text-sm mb-2">{success}</div>}

        <div className="flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <p className="text-gray-400 text-center py-4">No items in cart</p>
          ) : cart.map(item => (
            <div key={item.product_id} className="flex items-center justify-between py-2 border-b">
              <div className="flex-1">
                <p className="text-sm font-medium">{item.product_name} {item.size}</p>
                <p className="text-xs text-gray-500">{formatETB(item.unit_price)} × {item.quantity}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => updateQty(item.product_id, item.quantity - 1)} className="px-2 py-1 bg-gray-200 rounded">-</button>
                <span className="w-8 text-center text-sm">{item.quantity}</span>
                <button onClick={() => updateQty(item.product_id, item.quantity + 1)} className="px-2 py-1 bg-gray-200 rounded">+</button>
              </div>
              <p className="text-sm font-medium ml-2 w-20 text-right">{formatETB(item.unit_price * item.quantity)}</p>
            </div>
          ))}
        </div>

        <div className="border-t pt-3 mt-3">
          <div className="flex justify-between font-bold text-lg mb-3">
            <span>Subtotal</span>
            <span>{formatETB(subtotal)}</span>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex gap-2">
              <select value={retailerId} onChange={e => setRetailerId(e.target.value)} className="flex-1 border rounded px-2 py-1">
                <option value="">Select retailer...</option>
                {retailers.map(r => <option key={r.retailer_id} value={r.retailer_id}>{r.business_name}</option>)}
              </select>
              <button onClick={useWalkIn} className="px-2 py-1 bg-gray-200 rounded text-xs">Walk-in</button>
            </div>

            <select value={deliveryType} onChange={e => setDeliveryType(e.target.value)} className="w-full border rounded px-2 py-1">
              <option value="pickup">Pickup</option>
              <option value="owner_delivery">Owner Delivery</option>
            </select>

            {deliveryType === 'owner_delivery' && (
              <input type="text" placeholder="Zone" value={deliveryZone} onChange={e => setDeliveryZone(e.target.value)}
                className="w-full border rounded px-2 py-1" />
            )}

            <div className="flex gap-2">
              <input type="number" placeholder="Payment amount" value={paymentAmount}
                onChange={e => setPaymentAmount(e.target.value)} className="flex-1 border rounded px-2 py-1" />
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className="border rounded px-2 py-1">
                <option value="cash">Cash</option>
                <option value="bank">Bank</option>
                <option value="mobile">Mobile</option>
              </select>
            </div>
          </div>

          <button onClick={handleCheckout}
            className="w-full bg-blue-600 text-white py-2 rounded mt-3 hover:bg-blue-700 font-bold">
            Complete Sale
          </button>
        </div>
      </div>
    </div>
  );
}
