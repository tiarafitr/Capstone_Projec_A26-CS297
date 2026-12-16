import { useEffect, useState } from 'react';
import Button from '../../../components/ui/Button.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';

function CategoryDeleteModal({ isOpen, category, onClose, onDelete }) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setIsDeleting(false);
      setError(null);
    }
  }, [isOpen]);

  async function handleDelete() {
    if (!category) return;
    setIsDeleting(true);
    setError(null);
    try {
      await onDelete(category.id);
      onClose();
    } catch (deleteError) {
      setError(mapErrorMessage(deleteError));
      setIsDeleting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={isDeleting ? undefined : onClose}
      title="Hapus Kategori"
    >
      <p className="mb-6 text-sm text-text-secondary">
        Apakah Anda yakin ingin menghapus kategori{' '}
        <span className="font-semibold text-text-primary">{category?.name}</span>{' '}
        dari daftar?
      </p>
      {error && (
        <div className="mb-4 rounded-lg bg-error-bg p-3 text-sm text-error" role="alert">
          {error}
        </div>
      )}
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
          Batal
        </Button>
        <Button variant="danger" isLoading={isDeleting} onClick={handleDelete}>
          Hapus
        </Button>
      </div>
    </Modal>
  );
}

export default CategoryDeleteModal;
