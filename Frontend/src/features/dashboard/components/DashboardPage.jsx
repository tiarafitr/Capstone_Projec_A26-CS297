import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowDownToLine, ArrowRight, BarChart3, Package, ShoppingCart } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { formatCurrency } from '../../../utils/formatCurrency.js';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import dashboardService from '../services/dashboardService.js';

function MetricCard({ label, value, detail, Icon }) {
  return (
    <Card className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm text-text-secondary">{label}</p>
        <p className="mt-2 text-2xl font-semibold text-text-primary">{value}</p>
        {detail && <p className="mt-1 text-xs text-text-secondary">{detail}</p>}
      </div>
      <span className="rounded-xl bg-primary-light p-3 text-primary"><Icon size={20} /></span>
    </Card>
  );
}

function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    dashboardService.getDashboard()
      .then((result) => { if (active) setData(result); })
      .catch((requestError) => { if (active) setError(mapErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey]);

  if (!user?.permissions?.includes('dashboard.view')) return <Navigate to="/sales/new" replace />;
  if (loading) return <p className="text-sm text-text-secondary" role="status">Memuat ringkasan...</p>;
  if (error) return (
    <div className="flex items-center justify-between rounded-xl border border-border bg-surface-white p-5" role="alert">
      <p className="text-sm text-error">{error}</p>
      <Button variant="secondary" onClick={() => setReloadKey((current) => current + 1)}>Coba lagi</Button>
    </div>
  );

  const today = data?.sales_today ?? data?.my_sales_today ?? {};
  const stock = data?.stock ?? {};
  const topProducts = data?.top_products?.items ?? [];
  const salesByHour = data?.sales_by_hour ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-text-secondary">Ringkasan usaha</p>
          <h2 className="mt-1 text-xl font-semibold text-text-primary">
            Hari ini <span className="font-normal text-text-secondary">· {data?.date}</span>
          </h2>
        </div>
        <Link to="/laporan" className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
          Lihat laporan <ArrowRight size={16} />
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Penjualan hari ini" value={formatCurrency(today.total_sales ?? 0)} detail={`${today.transaction_count ?? 0} transaksi`} Icon={ShoppingCart} />
        <MetricCard label="Barang terjual" value={today.items_sold ?? 0} detail="Unit hari ini" Icon={Package} />
        <MetricCard label="Laba kotor" value={data?.sales_today ? formatCurrency(today.gross_profit ?? 0) : '—'} detail={data?.sales_today ? 'Transaksi selesai' : 'Tidak tersedia untuk role ini'} Icon={BarChart3} />
        <MetricCard label="Perlu ditinjau" value={data?.receipt_scans_needing_review ?? 0} detail="Scan struk" Icon={ArrowDownToLine} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-0">
          <div className="flex items-center justify-between border-b border-border p-5">
            <div><h3 className="font-semibold text-text-primary">Status stok</h3><p className="mt-1 text-xs text-text-secondary">{stock.total_products ?? 0} produk aktif</p></div>
            <Link to="/barang-masuk" className="text-sm font-semibold text-primary">Kelola stok</Link>
          </div>
          <div className="grid grid-cols-3 divide-x divide-border">
            <div className="p-5"><p className="text-xs text-text-secondary">Tersedia</p><p className="mt-2 text-xl font-semibold">{stock.available ?? 0}</p></div>
            <div className="p-5"><p className="text-xs text-text-secondary">Menipis</p><p className="mt-2 text-xl font-semibold text-warning-text">{stock.low_stock ?? 0}</p></div>
            <div className="p-5"><p className="text-xs text-text-secondary">Habis</p><p className="mt-2 text-xl font-semibold text-error">{stock.out_of_stock ?? 0}</p></div>
          </div>
          {(stock.low_stock_items?.length > 0 || stock.out_of_stock_items?.length > 0) && (
            <div className="border-t border-border p-5">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">Perlu restok</p>
              <div className="flex flex-wrap gap-2">
                {[...(stock.out_of_stock_items ?? []), ...(stock.low_stock_items ?? [])].slice(0, 6).map((item) => (
                  <Badge key={item.id} variant={item.stock === 0 ? 'error' : 'warning'}>{item.name} · {item.stock} {item.unit}</Badge>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between">
            <div><h3 className="font-semibold text-text-primary">Produk terlaris</h3><p className="mt-1 text-xs text-text-secondary">Berdasarkan jumlah terjual hari ini</p></div>
            <Badge variant="info">Hari ini</Badge>
          </div>
          {topProducts.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-secondary">Belum ada transaksi selesai hari ini.</p>
          ) : (
            <ol className="mt-4 divide-y divide-border">
              {topProducts.map((item, index) => (
                <li key={item.product_id} className="flex items-center justify-between py-3">
                  <span className="flex items-center gap-3 text-sm text-text-primary"><span className="grid h-7 w-7 place-items-center rounded-lg bg-surface text-xs font-semibold text-text-secondary">{index + 1}</span>{item.product_name}</span>
                  <span className="text-sm font-semibold">{item.quantity_sold} {item.unit}</span>
                </li>
              ))}
            </ol>
          )}
          {salesByHour.length > 0 && (
            <div className="mt-3 border-t border-border pt-4">
              <p className="mb-2 text-xs text-text-secondary">Penjualan per jam</p>
              <div className="flex h-16 items-end gap-1" aria-label="Grafik penjualan per jam">
                {salesByHour.map((point) => {
                  const peak = Math.max(...salesByHour.map((entry) => entry.total_sales), 1);
                  return <div key={point.hour} title={`${point.hour}:00 · ${formatCurrency(point.total_sales)}`} className="flex-1 rounded-t bg-primary/80" style={{ height: `${Math.max(8, point.total_sales / peak * 100)}%` }} />;
                })}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default DashboardPage;
