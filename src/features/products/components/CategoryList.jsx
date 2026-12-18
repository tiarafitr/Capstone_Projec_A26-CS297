import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../components/ui/Table.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import useCategories from '../hooks/useCategories.js';
import CategoryDeleteModal from './CategoryDeleteModal.jsx';
import CategoryForm from './CategoryForm.jsx';

function CategoryList() {
  const { user } = useAuth();
  const canManageProducts = user?.permissions?.includes('products.manage') ?? false;
  const {
    categories,
    isLoading,
    error,
    refetch,
    createCategory,
    updateCategory,
    deleteCategory,
  } = useCategories();
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [deletingCategory, setDeletingCategory] = useState(null);
  const [notice, setNotice] = useState(null);

  async function handleSaveCategory(data) {
    if (editingCategory) {
      await updateCategory(editingCategory.id, data);
      setNotice('Kategori berhasil diperbarui.');
    } else {
      await createCategory(data);
      setNotice('Kategori berhasil ditambahkan.');
    }
  }

  async function handleDeleteCategory(id) {
    await deleteCategory(id);
    setDeletingCategory(null);
    setNotice('Kategori berhasil dihapus.');
  }

  function closeForm() {
    setShowAddModal(false);
    setEditingCategory(null);
  }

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
          Akun ini hanya memiliki akses baca untuk data kategori.
        </p>
      )}
      <Card className="p-0">
        <div className="flex items-center justify-between gap-4 p-5">
          <div>
            <h2 className="text-sm font-semibold text-text-primary">Daftar Kategori</h2>
            <p className="mt-1 text-xs text-text-secondary">
              Kelola kategori untuk mengelompokkan produk.
            </p>
          </div>
          {canManageProducts && (
            <Button onClick={() => setShowAddModal(true)}>
              <Plus size={16} aria-hidden="true" />
              Tambah Kategori
            </Button>
          )}
        </div>

        {isLoading ? (
          <div className="p-5 text-sm text-text-secondary" role="status">
            Memuat kategori...
          </div>
        ) : error ? (
          <div className="flex items-center justify-between gap-4 p-5" role="alert">
            <p className="text-sm text-error">{error}</p>
            <Button variant="secondary" onClick={refetch}>Coba Lagi</Button>
          </div>
        ) : categories.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-text-primary">Belum ada kategori.</p>
            <p className="mt-1 text-sm text-text-secondary">Tambahkan kategori pertama Anda.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Nama Kategori</TableHeaderCell>
                  <TableHeaderCell>Jumlah Produk</TableHeaderCell>
                  {canManageProducts && (
                    <TableHeaderCell className="text-right">Aksi</TableHeaderCell>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {categories.map((category) => (
                  <TableRow key={category.id}>
                    <TableCell className="font-medium">{category.name}</TableCell>
                    <TableCell>
                      <Badge variant="neutral">{category.productCount ?? 0}</Badge>
                    </TableCell>
                    {canManageProducts && (
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="rounded-lg p-2 text-text-secondary hover:bg-surface hover:text-primary focus:outline-none focus:ring-2 focus:ring-primary"
                            onClick={() => setEditingCategory(category)}
                            aria-label={`Ubah kategori ${category.name}`}
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="rounded-lg p-2 text-text-secondary hover:bg-error-bg hover:text-error focus:outline-none focus:ring-2 focus:ring-primary"
                            onClick={() => setDeletingCategory(category)}
                            aria-label={`Hapus kategori ${category.name}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <CategoryForm
        isOpen={showAddModal || !!editingCategory}
        category={editingCategory}
        onSave={handleSaveCategory}
        onClose={closeForm}
      />
      <CategoryDeleteModal
        isOpen={!!deletingCategory}
        category={deletingCategory}
        onDelete={handleDeleteCategory}
        onClose={() => setDeletingCategory(null)}
      />
    </div>
  );
}

export default CategoryList;
