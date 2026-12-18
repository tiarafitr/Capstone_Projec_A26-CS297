import { useState } from 'react';
import CategoryList from './CategoryList.jsx';
import ProductList from './ProductList.jsx';

function ManajemenBarangPage() {
  const [activeTab, setActiveTab] = useState('products');

  return (
    <div className="flex flex-col gap-6">
      {/* PENDING: spesifikasi visual tab belum dikonfirmasi dari Figma */}
      <div className="flex items-center border-b border-border" role="tablist" aria-label="Jenis data">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'products'}
          className={`border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'products'
              ? 'border-primary text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          }`}
          onClick={() => setActiveTab('products')}
        >
          Produk
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'categories'}
          className={`border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'categories'
              ? 'border-primary text-primary'
              : 'border-transparent text-text-secondary hover:text-text-primary'
          }`}
          onClick={() => setActiveTab('categories')}
        >
          Kategori
        </button>
      </div>

      {activeTab === 'products' ? <ProductList /> : <CategoryList />}
    </div>
  );
}

export default ManajemenBarangPage;
