import { useEffect, useState } from 'react';
import Button from '../../../components/ui/Button.jsx';
import Input from '../../../components/ui/Input.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import categorySchema from '../validations/categorySchema.js';

function CategoryForm({ isOpen, onClose, onSave, category }) {
  const [name, setName] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(category?.name ?? '');
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, category]);

  function handleChange(event) {
    setName(event.target.value);
    if (fieldErrors.name) {
      setFieldErrors((current) => ({ ...current, name: undefined }));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const { error: validationError, value } = categorySchema.validate(
      { name },
      { abortEarly: false },
    );

    if (validationError) {
      const nextErrors = {};
      validationError.details.forEach(({ path, message }) => {
        nextErrors[path[0]] = message;
      });
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      await onSave(value);
      onClose();
    } catch (submitError) {
      setFormError(mapErrorMessage(submitError));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? undefined : onClose}
      title={category ? 'Ubah Kategori' : 'Tambah Kategori'}
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        {formError && (
          <div className="rounded-lg bg-error-bg p-3 text-sm text-error" role="alert">
            {formError}
          </div>
        )}
        <Input
          id="category-name"
          name="name"
          label="Nama Kategori"
          value={name}
          onChange={handleChange}
          error={fieldErrors.name}
          disabled={isSubmitting}
          autoFocus
        />
        <div className="flex justify-end gap-3">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Batal
          </Button>
          <Button type="submit" isLoading={isSubmitting}>
            {category ? 'Simpan Perubahan' : 'Simpan Kategori'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CategoryForm;
