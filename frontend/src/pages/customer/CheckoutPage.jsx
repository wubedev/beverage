import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { getCart, placeOnlineOrder, chapaInitialize } from '../../services/api.service';

export default function CheckoutPage() {
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deliveryType, setDeliveryType] = useState('pickup');
  const [deliveryZone, setDeliveryZone] = useState('city');
  const [paymentMethod, setPaymentMethod] = useState('chapa');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    async function init() {
      try {
        const res = await getCart();
        if (res?.success) setCartItems(res.data || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  const subtotal = cartItems.reduce((acc, item) => {
    return acc + (parseFloat(item.unit_price || 0) * parseInt(item.quantity || 0, 10));
  }, 0);

  // Approximate delivery calculation (50 base + 5/crate for city)
  const totalCrates = cartItems.reduce((acc, item) => acc + parseInt(item.quantity || 0, 10), 0);
  const deliveryFee = deliveryType === 'owner_delivery' 
    ? (deliveryZone === 'city' ? 50 + (5 * totalCrates) : 100 + (10 * totalCrates))
    : 0;
  const estimatedTotal = subtotal + deliveryFee;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cartItems.length === 0) return;
    setSubmitting(true);
    setError('');

    try {
      const orderPayload = {
        items: cartItems.map(i => ({ product_id: i.product_id, quantity: i.quantity })),
        delivery_type: deliveryType,
        delivery_zone: deliveryType === 'owner_delivery' ? deliveryZone : undefined,
        payment_method: paymentMethod,
        shown_total: estimatedTotal,
      };

      const res = await placeOnlineOrder(orderPayload);
      if (!res?.success) {
        throw new Error(res?.message || 'Order failed');
      }

      const saleId = res.data?.sale_id;

      if (paymentMethod === 'chapa' && saleId) {
        // Initialize Chapa checkout
        const chapaRes = await chapaInitialize({
          sale_id: saleId,
          amount: parseFloat(res.data.total),
        });

        if (chapaRes?.success && chapaRes.data?.checkout_url) {
          // If in test mode, display success or redirect
          alert(`Chapa Test Checkout initialized for Sale #${saleId} (Total: ${res.data.total} ETB)`);
        }
      }

      navigate('/orders');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading checkout...</div>;
  }

  if (cartItems.length === 0) {
    return (
      <div className="max-w-md mx-auto p-8 text-center">
        <p className="text-gray-600 mb-4">Your cart is empty.</p>
        <Link to="/store" className="bg-blue-600 text-white px-4 py-2 rounded-lg font-medium">
          Browse Catalog
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">Complete Your Order</h1>

      {error && (
        <div className="mb-6 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Delivery Options */}
        <div className="bg-white p-5 rounded-xl border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">1. Delivery Method</h3>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <button
              type="button"
              onClick={() => setDeliveryType('pickup')}
              className={`p-3 rounded-lg border text-center font-medium ${
                deliveryType === 'pickup'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              🏪 Warehouse Pickup (Free)
            </button>
            <button
              type="button"
              onClick={() => setDeliveryType('owner_delivery')}
              className={`p-3 rounded-lg border text-center font-medium ${
                deliveryType === 'owner_delivery'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              🚚 Distributor Delivery
            </button>
          </div>

          {deliveryType === 'owner_delivery' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Select Delivery Zone</label>
              <select
                value={deliveryZone}
                onChange={(e) => setDeliveryZone(e.target.value)}
                className="w-full p-2 border rounded-lg"
              >
                <option value="city">City Center / Inner Zone</option>
                <option value="suburb">Suburbs / Outer Zone</option>
              </select>
            </div>
          )}
        </div>

        {/* Payment Options */}
        <div className="bg-white p-5 rounded-xl border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">2. Payment Method</h3>
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setPaymentMethod('chapa')}
              className={`p-3 rounded-lg border text-center text-sm font-medium ${
                paymentMethod === 'chapa'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              💳 Chapa (Telebirr/Card)
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('cash')}
              className={`p-3 rounded-lg border text-center text-sm font-medium ${
                paymentMethod === 'cash'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              💵 Cash on Delivery
            </button>
            <button
              type="button"
              onClick={() => setPaymentMethod('bank')}
              className={`p-3 rounded-lg border text-center text-sm font-medium ${
                paymentMethod === 'bank'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              🏦 Bank Transfer
            </button>
          </div>
        </div>

        {/* Order Summary */}
        <div className="bg-white p-5 rounded-xl border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">3. Order Summary</h3>
          <div className="divide-y text-sm">
            {cartItems.map((item) => (
              <div key={item.product_id} className="py-2 flex justify-between">
                <span>{item.product_name} × {item.quantity}</span>
                <span className="font-medium">
                  {(parseFloat(item.unit_price) * item.quantity).toFixed(2)} ETB
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-4 border-t space-y-1.5 text-sm">
            <div className="flex justify-between text-gray-600">
              <span>Subtotal:</span>
              <span>{subtotal.toFixed(2)} ETB</span>
            </div>
            {deliveryType === 'owner_delivery' && (
              <div className="flex justify-between text-gray-600">
                <span>Estimated Delivery Fee:</span>
                <span>{deliveryFee.toFixed(2)} ETB</span>
              </div>
            )}
            <div className="flex justify-between text-lg font-bold text-gray-900 pt-2 border-t">
              <span>Total:</span>
              <span>{estimatedTotal.toFixed(2)} ETB</span>
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl shadow-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {submitting ? 'Placing Order...' : `Confirm & Place Order (${estimatedTotal.toFixed(2)} ETB)`}
        </button>
      </form>
    </div>
  );
}
