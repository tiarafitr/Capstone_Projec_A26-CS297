import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { formatCurrency } from '../../../utils/formatCurrency.js';

function StockBadge({ stock, minStock }) {
  if (stock === 0) return <Badge variant="error">Habis</Badge>;
  if (stock > 0 && stock <= minStock) {
    return <Badge variant="warning">Hampir Habis</Badge>;
  }
  return null;
}

function ProductDetailModal({ isOpen, product, onClose, onEdit, canEdit = true }) {
  if (!product) {
    return <Modal isOpen={false} onClose={onClose} title="Detail Produk" />;
  }

  const details = [
    ['Kategori', product.categoryName ?? '-'],
    ['Satuan', product.unit],
    ['Harga Jual', formatCurrency(product.sellPrice)],
    ['Batas Minimum Stok', product.minStock],
  ];
  if (product.buyPrice !== undefined) {
    details.splice(2, 0, ['Harga Beli', formatCurrency(product.buyPrice)]);
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Detail Produk">
      <div className="flex flex-col gap-5">
        <div>
          <h3 className="text-lg font-semibold text-text-primary">{product.name}</h3>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-sm text-text-secondary">Stok saat ini: {product.stock}</span>
            <StockBadge stock={product.stock} minStock={product.minStock} />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-text-secondary">{label}</dt>
              <dd className="mt-1 text-sm font-medium text-text-primary">{value}</dd>
            </div>
          ))}
        </dl>
        {canEdit && (
          <div className="flex justify-end">
            <Button onClick={onEdit}>Ubah Produk</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default ProductDetailModal;
