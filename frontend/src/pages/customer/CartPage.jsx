import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCart, updateCartItem, clearCart } from '../../services/api.service';

export default function CartPage() {
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const loadCart = async () => {
    try {
      const res = await getCart();
      if (res?.success) setCartItems(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCart();
  }, []);

  const handleUpdate = async (productId, newQty) => {
    try {
      const q = Math.max(0, parseInt(newQty, 10) || 0);
      const res = await updateCartItem(productId, { quantity: q });
      if (res?.success) {
        await loadCart();
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const handleClear = async () => {
    if (!window.confirm('Clear all items from your cart?')) return;
    try {
      await clearCart();
      setCartItems([]);
    } catch (err) {
      alert(err.message);
    }
  };

  const subtotal = cartItems.reduce((acc, item) => {
    const price = parseFloat(item.unit_price || 0);
    const qty = parseInt(item.quantity || 0, 10);
    return acc + (price * qty);
  }, 0);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Your Shopping Cart</h1>
        <Link to="/store" className="text-blue-600 hover:underline text-sm">
          ← Continue Shopping
        </Link>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading cart...</div>
      ) : cartItems.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl border p-8">
          <p className="text-gray-500 mb-4">Your cart is currently empty.</p>
          <Link to="/store" className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-gray-200 divide-y divide-gray-200">
            {cartItems.map((item) => (
              <div key={item.product_id} className="p-4 flex items-center justify-between gap-4">
                <div className="flex-1">
                  <h4 className="font-semibold text-gray-900">{item.product_name}</h4>
                  <p className="text-sm text-gray-500">
                    {item.size} ({item.container}) • {item.unit_price} ETB/crate
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min="0"
                    value={item.quantity}
                    onChange={(e) => handleUpdate(item.product_id, e.target.value)}
                    className="w-20 px-2 py-1 border rounded text-center"
                  />
                  <div className="w-24 text-right font-bold text-gray-900">
                    {(parseFloat(item.unit_price || 0) * item.quantity).toFixed(2)} ETB
                  </div>
                  <button
                    onClick={() => handleUpdate(item.product_id, 0)}
                    className="text-red-500 hover:text-red-700 p-1"
                    title="Remove item"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-between items-center bg-gray-50 p-4 rounded-xl border">
            <button
              onClick={handleClear}
              className="text-sm text-red-600 hover:underline font-medium"
            >
              Clear Cart
            </button>
            <div className="text-right">
              <span className="text-sm text-gray-500 mr-2">Subtotal:</span>
              <span className="text-2xl font-bold text-gray-900">{subtotal.toFixed(2)} ETB</span>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              onClick={() => navigate('/checkout')}
              className="bg-blue-600 text-white font-semibold px-6 py-3 rounded-lg shadow hover:bg-blue-700"
            >
              Proceed to Checkout →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
