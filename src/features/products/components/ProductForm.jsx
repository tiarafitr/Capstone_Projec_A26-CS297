import { useEffect, useState } from 'react';
import Button from '../../../components/ui/Button.jsx';
import Input from '../../../components/ui/Input.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import productEditSchema from '../validations/productEditSchema.js';
import productSchema from '../validations/productSchema.js';

const EMPTY_FORM = {
  name: '',
  categoryId: '',
  unit: '',
  buyPrice: '',
  sellPrice: '',
  minStock: '',
  initialStock: '',
};

const FIELD_CONFIG = [
  { name: 'name', id: 'product-name', label: 'Nama Produk', type: 'text' },
  { name: 'unit', id: 'product-unit', label: 'Satuan', type: 'text' },
  { name: 'buyPrice', id: 'product-buy-price', label: 'Harga Beli', type: 'number' },
  { name: 'sellPrice', id: 'product-sell-price', label: 'Harga Jual', type: 'number' },
  { name: 'minStock', id: 'product-min-stock', label: 'Batas Minimum Stok', type: 'number' },
];

function ProductForm({ isOpen, onClose, onSave, product, categories }) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setFormData(product ? {
      name: product.name ?? '',
      categoryId: product.categoryId ?? '',
      unit: product.unit ?? '',
      buyPrice: String(product.buyPrice ?? ''),
      sellPrice: String(product.sellPrice ?? ''),
      minStock: String(product.minStock ?? ''),
    } : { ...EMPTY_FORM });
    setFieldErrors({});
    setFormError(null);
    setIsSubmitting(false);
  }, [isOpen, product]);

  function handleChange(event) {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((current) => ({ ...current, [name]: undefined }));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const schema = product ? productEditSchema : productSchema;
    const { error: validationError, value } = schema.validate(formData, {
      abortEarly: false,
    });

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
      title={product ? 'Ubah Produk' : 'Tambah Produk'}
      className="max-h-[90vh] overflow-hidden"
    >
      <div className="max-h-[70vh] overflow-y-auto pr-1">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {formError && (
            <div className="rounded-lg bg-error-bg p-3 text-sm text-error" role="alert">
              {formError}
            </div>
          )}

          {FIELD_CONFIG.slice(0, 1).map((field) => (
            <Input
              key={field.name}
              id={field.id}
              name={field.name}
              label={field.label}
              type={field.type}
              min={field.type === 'number' ? 0 : undefined}
              step={field.type === 'number' ? 1 : undefined}
              value={formData[field.name] ?? ''}
              onChange={handleChange}
              error={fieldErrors[field.name]}
              disabled={isSubmitting}
              autoFocus={field.name === 'name'}
            />
          ))}
          <div className="flex flex-col gap-1">
            <label htmlFor="product-category" className="text-[13px] font-medium text-text-primary">
              Kategori
            </label>
            <select
              id="product-category"
              name="categoryId"
              value={formData.categoryId}
              onChange={handleChange}
              disabled={isSubmitting}
              aria-invalid={!!fieldErrors.categoryId}
              aria-describedby={fieldErrors.categoryId ? 'product-category-error' : undefined}
              className={`w-full rounded-lg border bg-surface-white p-3 text-sm text-text-primary focus:outline-none focus:ring-2 ${
                fieldErrors.categoryId
                  ? 'border-error focus:ring-error'
                  : 'border-border focus:ring-primary'
              }`}
            >
              <option value="">Pilih kategori</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
            {fieldErrors.categoryId && (
              <span id="product-category-error" className="text-xs text-error" role="alert">
                {fieldErrors.categoryId}
              </span>
            )}
          </div>

          {FIELD_CONFIG.slice(1).map((field) => (
            <Input
              key={field.name}
              id={field.id}
              name={field.name}
              label={field.label}
              type={field.type}
              min={field.type === 'number' ? 0 : undefined}
              step={field.type === 'number' ? 1 : undefined}
              value={formData[field.name] ?? ''}
              onChange={handleChange}
              error={fieldErrors[field.name]}
              disabled={isSubmitting}
            />
          ))}

          {!product && (
            <Input
              id="product-initial-stock"
              name="initialStock"
              label="Stok Awal"
              type="number"
              min="0"
              step="1"
              helperText="Stok yang dimiliki saat pertama kali mendaftarkan produk ini"
              value={formData.initialStock ?? ''}
              onChange={handleChange}
              error={fieldErrors.initialStock}
              disabled={isSubmitting}
            />
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
              Batal
            </Button>
            <Button type="submit" isLoading={isSubmitting}>
              {product ? 'Simpan Perubahan' : 'Simpan Produk'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export default ProductForm;
