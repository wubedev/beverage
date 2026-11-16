import { Link } from 'react-router-dom';

function ContactPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-6">Contact Us</h1>
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
        <div className="grid md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Get in Touch</h2>
            <div className="space-y-3 text-gray-600">
              <p>📍 Addis Ababa, Ethiopia</p>
              <p>📞 +251-XX-XXX-XXXX</p>
              <p>✉️ info@wubebeverage.com</p>
            </div>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Business Hours</h2>
            <div className="space-y-2 text-gray-600">
              <p>Monday – Saturday: 8:00 AM – 6:00 PM</p>
              <p>Sunday: Closed</p>
              <p className="text-sm text-gray-400 mt-2">East Africa Time (EAT)</p>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-8">
        <Link to="/" className="text-blue-600 hover:underline">← Back to home</Link>
      </div>
    </div>
  );
}

export default ContactPage;
