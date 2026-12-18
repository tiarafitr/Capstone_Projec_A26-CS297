import { useState } from 'react';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import Input from '../../../components/ui/Input.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../components/ui/Table.jsx';
import { formatCurrency } from '../../../utils/formatCurrency.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import useCategories from '../hooks/useCategories.js';
import useProducts from '../hooks/useProducts.js';
import ProductDeleteModal from './ProductDeleteModal.jsx';
import ProductDetailModal from './ProductDetailModal.jsx';
import ProductForm from './ProductForm.jsx';

function StockBadge({ stock, minStock }) {
  if (stock === 0) return <Badge variant="error">Habis</Badge>;
  if (stock > 0 && stock <= minStock) {
    return <Badge variant="warning">Hampir Habis</Badge>;
  }
  return null;
}

function ProductList() {
  const { user } = useAuth();
  const canManageProducts = user?.permissions?.includes('products.manage') ?? false;
  const {
    products,
    isLoading,
    error,
    refetch,
    searchText,
    setSearchText,
    selectedCategoryId,
    setSelectedCategoryId,
    createProduct,
    updateProduct,
    deleteProduct,
  } = useProducts();
  const { categories } = useCategories();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [viewingProduct, setViewingProduct] = useState(null);
  const [deletingProduct, setDeletingProduct] = useState(null);
  const [notice, setNotice] = useState(null);

  async function handleSaveProduct(data) {
    if (editingProduct) {
      await updateProduct(editingProduct.id, data);
      setNotice('Produk berhasil diperbarui.');
    } else {
      await createProduct(data);
      setNotice('Produk berhasil ditambahkan.');
    }
  }

  async function handleDeleteProduct(id) {
    await deleteProduct(id);
    setDeletingProduct(null);
    setNotice('Produk berhasil dinonaktifkan.');
  }

  function closeForm() {
    setShowAddModal(false);
    setEditingProduct(null);
  }

  function getCategoryName(product) {
    return categories.find((category) => category.id === product.categoryId)?.name
      ?? product.categoryName
      ?? '-';
  }

  const hasActiveFilter = !!searchText || !!selectedCategoryId;

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <div className="flex items-center justify-between rounded-lg bg-success-bg p-3 text-sm text-success-text" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Tutup notifikasi">
            ×
          </button>
        </div>
      )}
      {!canManageProducts && (
        <p className="text-sm text-text-secondary" role="status">
          Akun ini hanya memiliki akses baca untuk data produk.
        </p>
      )}
      <Card className="p-0">
        <div className="flex flex-col gap-4 p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">Daftar Produk</h2>
              <p className="mt-1 text-xs text-text-secondary">
                Cari dan kelola informasi produk serta stok.
              </p>
            </div>
            {canManageProducts && (
              <Button onClick={() => setShowAddModal(true)}>
                <Plus size={16} aria-hidden="true" />
                Tambah Produk
              </Button>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
            <Input
              id="product-search"
              label="Cari produk"
              placeholder="Masukkan nama produk"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
            <div className="flex flex-col gap-1">
              <label htmlFor="product-category-filter" className="text-[13px] font-medium text-text-primary">
                Kategori
              </label>
              <select
                id="product-category-filter"
                value={selectedCategoryId}
                onChange={(event) => setSelectedCategoryId(event.target.value)}
                className="w-full rounded-lg border border-border bg-surface-white p-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Semua Kategori</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {isLoading ? (
          <div className="p-5 text-sm text-text-secondary" role="status">
            Memuat produk...
          </div>
        ) : error ? (
          <div className="flex items-center justify-between gap-4 p-5" role="alert">
            <p className="text-sm text-error">{error}</p>
            <Button variant="secondary" onClick={refetch}>Coba Lagi</Button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-text-primary">
              {hasActiveFilter ? 'Tidak ada produk yang cocok dengan filter ini.' : 'Belum ada produk.'}
            </p>
            {!hasActiveFilter && (
              <p className="mt-1 text-sm text-text-secondary">Tambahkan produk pertama Anda.</p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Nama Produk</TableHeaderCell>
                  <TableHeaderCell>Kategori</TableHeaderCell>
                  <TableHeaderCell>Satuan</TableHeaderCell>
                  <TableHeaderCell>Harga Jual</TableHeaderCell>
                  <TableHeaderCell>Stok</TableHeaderCell>
                  <TableHeaderCell className="text-right">Aksi</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {products.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell className="font-medium">{product.name}</TableCell>
                    <TableCell>{getCategoryName(product)}</TableCell>
                    <TableCell>{product.unit}</TableCell>
                    <TableCell>{formatCurrency(product.sellPrice)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span>{product.stock}</span>
                        <StockBadge stock={product.stock} minStock={product.minStock} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="rounded-lg p-2 text-text-secondary hover:bg-surface hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                          onClick={() => setViewingProduct({
                            ...product,
                            categoryName: getCategoryName(product),
                          })}
                          aria-label={`Lihat detail produk ${product.name}`}
                        >
                          <Eye size={16} aria-hidden="true" />
                        </button>
                        {canManageProducts && (
                          <>
                            <button
                              type="button"
                              className="rounded-lg p-2 text-text-secondary hover:bg-surface hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                              onClick={() => setEditingProduct(product)}
                              aria-label={`Ubah produk ${product.name}`}
                            >
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="rounded-lg p-2 text-text-secondary hover:bg-error-bg hover:text-error focus:outline-none focus:ring-2 focus:ring-primary"
                              onClick={() => setDeletingProduct(product)}
                              aria-label={`Hapus produk ${product.name}`}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <ProductForm
        isOpen={showAddModal || !!editingProduct}
        product={editingProduct}
        categories={categories}
        onSave={handleSaveProduct}
        onClose={closeForm}
      />
      <ProductDetailModal
        isOpen={!!viewingProduct}
        product={viewingProduct}
        canEdit={canManageProducts}
        onClose={() => setViewingProduct(null)}
        onEdit={() => {
          setEditingProduct(viewingProduct);
          setViewingProduct(null);
        }}
      />
      <ProductDeleteModal
        isOpen={!!deletingProduct}
        product={deletingProduct}
        onDelete={handleDeleteProduct}
        onClose={() => setDeletingProduct(null)}
      />
    </div>
  );
}

export default ProductList;
