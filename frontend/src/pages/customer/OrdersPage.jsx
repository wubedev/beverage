import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getMyOrders, createProductReview } from '../../services/api.service';

export default function OrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');

  const loadOrders = async () => {
    try {
      const res = await getMyOrders();
      if (res?.success) setOrders(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;
    try {
      const res = await createProductReview({
        product_id: selectedProduct.productId,
        sale_id: selectedProduct.saleId,
        rating,
        comment,
      });
      if (res?.success) {
        setReviewMsg('Review submitted successfully!');
        setSelectedProduct(null);
        setComment('');
        setTimeout(() => setReviewMsg(''), 4000);
      } else {
        alert(res?.message || 'Could not submit review');
      }
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Orders</h1>
          <p className="text-sm text-gray-500 mt-1">Track distribution orders and submit reviews</p>
        </div>
        <Link to="/store" className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium">
          + Place New Order
        </Link>
      </div>

      {reviewMsg && (
        <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
          {reviewMsg}
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading your orders...</div>
      ) : orders.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl border p-8">
          <p className="text-gray-500 mb-4">You have not placed any orders yet.</p>
          <Link to="/store" className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium">
            Browse Store
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((o) => (
            <div key={o.sale_id} className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b">
                <div>
                  <span className="text-xs font-semibold text-gray-500">ORDER #{o.sale_id}</span>
                  <div className="text-sm text-gray-400">
                    {new Date(o.created_at).toLocaleDateString()} at {new Date(o.created_at).toLocaleTimeString()}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className={`text-xs px-2.5 py-1 rounded-full font-semibold uppercase ${
                    o.status === 'completed' ? 'bg-green-100 text-green-800' :
                    o.status === 'voided' ? 'bg-red-100 text-red-800' :
                    'bg-amber-100 text-amber-800'
                  }`}>
                    {o.status}
                  </span>
                  <span className="text-lg font-bold text-gray-900">
                    {parseFloat(o.total).toFixed(2)} ETB
                  </span>
                </div>
              </div>

              {/* Items */}
              <div className="py-3 divide-y text-sm">
                {o.items?.map((item) => (
                  <div key={item.item_id || item.product_id} className="py-2 flex justify-between items-center">
                    <div>
                      <span className="font-medium text-gray-800">{item.product_name}</span>
                      <span className="text-gray-500 ml-2">× {item.quantity} crates</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-medium text-gray-700">
                        {parseFloat(item.line_total || item.unit_price * item.quantity).toFixed(2)} ETB
                      </span>
                      {/* Review allowed only if sale is completed / delivered */}
                      {o.status === 'completed' && (
                        <button
                          onClick={() => setSelectedProduct({ productId: item.product_id, saleId: o.sale_id, name: item.product_name })}
                          className="text-xs bg-gray-100 text-blue-600 hover:bg-blue-50 px-2.5 py-1 rounded font-medium border"
                        >
                          ⭐ Review
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Delivery and payment notes */}
              <div className="mt-2 pt-2 border-t flex flex-wrap justify-between text-xs text-gray-500">
                <span>Method: <strong className="uppercase">{o.delivery_type}</strong></span>
                <span>Payment: <strong className="uppercase">{o.payment_method || 'CASH'}</strong></span>
                {o.delivery_fee > 0 && <span>Delivery Fee: {o.delivery_fee} ETB</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Review Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
            <h3 className="font-bold text-lg text-gray-900 mb-1">
              Review: {selectedProduct.name}
            </h3>
            <p className="text-xs text-gray-500 mb-4">Share your feedback on product quality and delivery</p>

            <form onSubmit={handleReviewSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Rating</label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`text-2xl ${star <= rating ? 'text-amber-400' : 'text-gray-300'}`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Comments</label>
                <textarea
                  rows="3"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="How was the crate quality, freshness, and packaging?"
                  className="w-full p-2.5 border rounded-lg text-sm"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedProduct(null)}
                  className="px-4 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
                >
                  Submit Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
