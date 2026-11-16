import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getOnlineCatalog, addToCart, getCart } from '../../services/api.service';

export default function StorePage() {
  const [products, setProducts] = useState([]);
  const [cartCount, setCartCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [quantities, setQuantities] = useState({});
  const [filterCat, setFilterCat] = useState('');
  const [msg, setMsg] = useState('');

  const loadData = async () => {
    try {
      const [catRes, cartRes] = await Promise.all([
        getOnlineCatalog(),
        getCart(),
      ]);
      if (catRes?.success) setProducts(catRes.data || []);
      if (cartRes?.success && Array.isArray(cartRes.data)) {
        setCartCount(cartRes.data.reduce((sum, item) => sum + (item.quantity || 0), 0));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleQtyChange = (productId, val) => {
    const q = Math.max(1, parseInt(val, 10) || 1);
    setQuantities(prev => ({ ...prev, [productId]: q }));
  };

  const handleAdd = async (productId) => {
    const qty = quantities[productId] || 1;
    try {
      const res = await addToCart({ product_id: productId, quantity: qty });
      if (res?.success) {
        setMsg(`Added to cart!`);
        setTimeout(() => setMsg(''), 3000);
        await loadData();
      } else {
        alert(res?.message || 'Could not add to cart');
      }
    } catch (err) {
      alert(err.message);
    }
  };

  const categories = [...new Set(products.map(p => p.category_name).filter(Boolean))];
  const filtered = filterCat ? products.filter(p => p.category_name === filterCat) : products;

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Retailer Online Store</h1>
          <p className="text-gray-600 mt-1">Order crates directly for delivery or pickup</p>
        </div>
        <Link
          to="/cart"
          className="bg-blue-600 text-white px-5 py-2.5 rounded-lg font-medium shadow hover:bg-blue-700 flex items-center space-x-2"
        >
          <span>🛒 View Cart</span>
          {cartCount > 0 && (
            <span className="bg-white text-blue-600 rounded-full px-2 py-0.5 text-xs font-bold">
              {cartCount}
            </span>
          )}
        </Link>
      </div>

      {msg && (
        <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-2 rounded-lg">
          {msg}
        </div>
      )}

      {/* Filter */}
      <div className="mb-6 flex gap-2 overflow-x-auto pb-2">
        <button
          onClick={() => setFilterCat('')}
          className={`px-4 py-1.5 rounded-full text-sm font-medium ${
            filterCat === '' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          All Categories
        </button>
        {categories.map(c => (
          <button
            key={c}
            onClick={() => setFilterCat(c)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium ${
              filterCat === c ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">Loading catalog...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-gray-500">No products available at the moment.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map(p => (
            <div key={p.product_id} className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase font-semibold text-blue-600 tracking-wider">
                  {p.category_name}
                </span>
                <h3 className="text-lg font-bold text-gray-900 mt-1">{p.name}</h3>
                <p className="text-sm text-gray-500 mt-1">
                  Brand: <span className="font-medium text-gray-700">{p.brand_name || 'N/A'}</span> • {p.size} ({p.container})
                </p>
                <div className="mt-4 flex items-baseline justify-between">
                  <div>
                    <span className="text-2xl font-bold text-gray-900">{p.unit_price}</span>
                    <span className="text-xs text-gray-500 ml-1">ETB / crate</span>
                  </div>
                  {p.in_stock ? (
                    <span className="text-xs bg-green-100 text-green-800 font-semibold px-2 py-0.5 rounded">
                      In Stock
                    </span>
                  ) : (
                    <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded">
                      Limited Stock
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  value={quantities[p.product_id] || 1}
                  onChange={(e) => handleQtyChange(p.product_id, e.target.value)}
                  className="w-20 px-3 py-2 border rounded-lg text-center"
                />
                <button
                  onClick={() => handleAdd(p.product_id)}
                  className="flex-1 bg-blue-600 text-white font-medium py-2 px-4 rounded-lg hover:bg-blue-700 transition"
                >
                  Add to Cart
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
