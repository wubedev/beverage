function Footer() {
  return (
    <footer className="bg-white border-t border-gray-200 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4">
          <p className="text-sm text-gray-500">
            &copy; {new Date().getFullYear()} Wube Beverage. All rights reserved.
          </p>
          <p className="text-sm text-gray-400">
            Beverage Distribution Management System
          </p>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
