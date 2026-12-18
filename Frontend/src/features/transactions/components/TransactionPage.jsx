import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Plus, RefreshCw, Search, ShoppingBag, Trash2 } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import Input from '../../../components/ui/Input.jsx';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { formatCurrency } from '../../../utils/formatCurrency.js';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import salesService from '../services/salesService.js';

const STATUS = {
  completed: ['Selesai', 'success'],
  pending: ['Menunggu pembayaran', 'warning'],
  cancelled: ['Dibatalkan', 'error'],
};

function TransactionPage() {
  const { user } = useAuth();
  const canSell = user?.permissions?.includes('sales.create');
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [cart, setCart] = useState([]);
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const refreshSales = useCallback(async () => {
    setSales(await salesService.list());
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [productData] = await Promise.all([salesService.getProducts(), refreshSales()]);
      setProducts(productData.filter((product) => product.is_active !== false));
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [refreshSales]);

  useEffect(() => { loadData(); }, [loadData]);

  const visibleProducts = useMemo(() => products.filter((product) =>
    product.name.toLowerCase().includes(search.toLowerCase()) ||
    (product.code ?? '').toLowerCase().includes(search.toLowerCase())
  ), [products, search]);

  if (!canSell) return <Navigate to="/dashboard" replace />;

  function addProduct(product) {
    setCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) {
        return current.map((item) => item.productId === product.id
          ? { ...item, quantity: Math.min(item.quantity + 1, product.stock) }
          : item);
      }
      if (product.stock < 1) return current;
      return [...current, { productId: product.id, name: product.name, unit: product.unit, stock: product.stock, quantity: 1 }];
    });
    setPreview(null);
    setError('');
  }

  function setQuantity(productId, quantity) {
    setCart((current) => current.map((item) => item.productId === productId
      ? { ...item, quantity: Math.max(1, Math.min(Number(quantity) || 1, item.stock)) }
      : item));
    setPreview(null);
  }

  async function handlePreview() {
    if (cart.length === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await salesService.preview(cart.map(({ productId, quantity }) => ({
        ['product_id']: productId,
        quantity,
      })));
      setPreview(result);
      setAmountPaid(String(result.total_amount));
      if (!result.can_proceed) setError('Ada produk yang stoknya tidak mencukupi. Perbarui keranjang sebelum menyimpan.');
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckout() {
    if (!preview?.can_proceed) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const amount = paymentMethod === 'cash' ? Number(amountPaid) : preview.total_amount;
      const result = await salesService.create({
        items: cart.map(({ productId, quantity }) => ({
          ['product_id']: productId,
          quantity,
        })),
        ['payment_method']: paymentMethod,
        ['amount_paid']: amount,
        ['confirm_payment']: true,
      }, crypto.randomUUID());
      setNotice(`Transaksi ${result.sale_number} berhasil disimpan.`);
      setCart([]);
      setPreview(null);
      setAmountPaid('');
      await loadData();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
      setPreview(null);
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmPending(sale) {
    setSubmitting(true);
    setError('');
    try {
      const amount = sale.payment_method === 'cash' ? Number(sale.total_amount) : undefined;
      await salesService.confirm(sale.id, amount);
      setNotice(`Pembayaran ${sale.sale_number} dikonfirmasi.`);
      await loadData();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelPending(sale) {
    setSubmitting(true);
    setError('');
    try {
      await salesService.cancel(sale.id, 'Dibatalkan oleh kasir');
      setNotice(`Transaksi ${sale.sale_number} dibatalkan.`);
      await refreshSales();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  const cartTotal = preview?.total_amount ?? 0;
  const pendingSales = sales.filter((sale) => sale.status === 'pending');

  return (
    <div className="flex flex-col gap-6">
      {notice && <div role="status" className="rounded-lg bg-success-bg p-3 text-sm text-success-text">{notice}</div>}
      {error && <div role="alert" className="rounded-lg bg-error-bg p-3 text-sm text-error">{error}</div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]">
        <Card className="p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
            <div><h2 className="font-semibold text-text-primary">Pilih produk</h2><p className="mt-1 text-xs text-text-secondary">Tambahkan barang ke keranjang transaksi.</p></div>
            <Button variant="secondary" onClick={loadData}><RefreshCw size={15} />Muat ulang</Button>
          </div>
          <div className="p-5">
            <div className="relative mb-4">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
              <input aria-label="Cari produk" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau kode produk" className="w-full rounded-lg border border-border bg-surface-white py-3 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
            </div>
            {loading ? <p className="py-8 text-center text-sm text-text-secondary">Memuat produk...</p> : visibleProducts.length === 0 ? <p className="py-8 text-center text-sm text-text-secondary">Produk tidak ditemukan.</p> : (
              <div className="grid gap-3 sm:grid-cols-2">
                {visibleProducts.map((product) => (
                  <button key={product.id} type="button" disabled={product.stock < 1} onClick={() => addProduct(product)} className="flex min-h-24 items-center justify-between rounded-xl border border-border bg-surface-white p-4 text-left transition hover:border-primary hover:bg-primary-light disabled:cursor-not-allowed disabled:opacity-50">
                    <span><span className="block text-sm font-semibold text-text-primary">{product.name}</span><span className="mt-1 block text-xs text-text-secondary">{product.stock} {product.unit} tersedia</span></span>
                    <span className="text-right"><span className="block text-sm font-semibold text-primary">{formatCurrency(product.sell_price)}</span><Plus size={16} className="ml-auto mt-2 text-primary" /></span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card className="p-0">
          <div className="flex items-center gap-3 border-b border-border p-5"><ShoppingBag size={18} className="text-primary" /><div><h2 className="font-semibold text-text-primary">Keranjang</h2><p className="mt-1 text-xs text-text-secondary">{cart.length} jenis produk</p></div></div>
          <div className="divide-y divide-border">
            {cart.length === 0 ? <p className="p-8 text-center text-sm text-text-secondary">Pilih produk untuk memulai transaksi.</p> : cart.map((item) => {
              const product = products.find((entry) => entry.id === item.productId);
              return (
                <div key={item.productId} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-xs text-text-secondary">{formatCurrency(product?.sell_price ?? 0)} / {item.unit}</p></div>
                  <div className="flex shrink-0 items-center gap-2">
                    <input aria-label={`Jumlah ${item.name}`} type="number" min="1" max={item.stock} value={item.quantity} onChange={(event) => setQuantity(item.productId, event.target.value)} className="w-16 rounded-lg border border-border p-2 text-center text-sm" />
                    <button type="button" onClick={() => { setCart((current) => current.filter((entry) => entry.productId !== item.productId)); setPreview(null); }} className="rounded p-2 text-text-secondary hover:bg-error-bg hover:text-error" aria-label={`Hapus ${item.name}`}><Trash2 size={16} /></button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-border p-5">
            {!preview && <Button className="w-full" disabled={cart.length === 0} isLoading={submitting} onClick={handlePreview}>Periksa total</Button>}
            {preview && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between"><span className="text-sm text-text-secondary">Total pembayaran</span><strong className="text-xl">{formatCurrency(cartTotal)}</strong></div>
                <label className="flex flex-col gap-1 text-[13px] font-medium text-text-primary">Metode pembayaran
                  <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="rounded-lg border border-border bg-white p-3 text-sm">
                    <option value="cash">Tunai</option><option value="qris">QRIS</option><option value="dana">DANA</option>
                  </select>
                </label>
                {paymentMethod === 'cash' && <Input id="amount-paid" label="Jumlah dibayar" type="number" min={cartTotal} value={amountPaid} onChange={(event) => setAmountPaid(event.target.value)} />}
                <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setPreview(null)}>Ubah keranjang</Button><Button className="flex-1" isLoading={submitting} disabled={!preview.can_proceed || (paymentMethod === 'cash' && Number(amountPaid) < cartTotal)} onClick={handleCheckout}>Selesaikan</Button></div>
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card className="p-0">
        <div className="border-b border-border p-5"><h2 className="font-semibold text-text-primary">Transaksi terbaru</h2><p className="mt-1 text-xs text-text-secondary">Transaksi yang terlihat mengikuti hak akses akun.</p></div>
        {pendingSales.length > 0 && <div className="border-b border-border bg-warning-bg px-5 py-3 text-sm text-warning-text">{pendingSales.length} transaksi menunggu pembayaran.</div>}
        <div className="overflow-x-auto">
          <Table><TableHead><TableRow><TableHeaderCell>No. transaksi</TableHeaderCell><TableHeaderCell>Waktu</TableHeaderCell><TableHeaderCell>Pembayaran</TableHeaderCell><TableHeaderCell>Total</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell className="text-right">Aksi</TableHeaderCell></TableRow></TableHead>
            <TableBody>{sales.map((sale) => {
              const [label, variant] = STATUS[sale.status] ?? [sale.status, 'neutral'];
              return <TableRow key={sale.id}><TableCell className="font-medium">{sale.sale_number}</TableCell><TableCell>{sale.created_at ? new Date(sale.created_at).toLocaleString('id-ID') : sale.business_date}</TableCell><TableCell className="capitalize">{sale.payment_method}</TableCell><TableCell>{formatCurrency(sale.total_amount)}</TableCell><TableCell><Badge variant={variant}>{label}</Badge></TableCell><TableCell><div className="flex justify-end gap-2">{sale.status === 'pending' && <><Button className="px-3 py-2" isLoading={submitting} onClick={() => confirmPending(sale)}>Konfirmasi</Button><Button variant="secondary" className="px-3 py-2" disabled={submitting} onClick={() => cancelPending(sale)}>Batalkan</Button></>}</div></TableCell></TableRow>;
            })}</TableBody>
          </Table>
        </div>
        {!loading && sales.length === 0 && <p className="p-8 text-center text-sm text-text-secondary">Belum ada transaksi.</p>}
      </Card>
    </div>
  );
}

export default TransactionPage;
