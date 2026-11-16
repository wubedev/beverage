import { Link } from 'react-router-dom';

function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-6">About Wube Beverage</h1>
      <div className="prose prose-lg text-gray-600">
        <p>
          Wube Beverage is a beverage distribution company based in Ethiopia,
          specializing in the distribution of water, juice, and soft drinks by the crate.
        </p>
        <p className="mt-4">
          Our system helps us manage purchases, sales, stock, and deliveries
          efficiently, ensuring fresh products reach retailers on time.
        </p>
      </div>
      <div className="mt-8">
        <Link to="/" className="text-blue-600 hover:underline">← Back to home</Link>
      </div>
    </div>
  );
}

export default AboutPage;
