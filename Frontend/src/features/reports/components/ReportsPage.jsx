import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import Input from '../../../components/ui/Input.jsx';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { formatCurrency } from '../../../utils/formatCurrency.js';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import reportService from '../services/reportService.js';

function todayString() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function ReportsPage() {
  const { user } = useAuth();
  const today = todayString();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function loadReport(event) {
    event?.preventDefault();
    setLoading(true);
    setError('');
    try {
      setData(await reportService.getSalesReport({ from, to }));
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadReport(); }, []);

  if (!user?.permissions?.includes('reports.view')) return <Navigate to="/sales/new" replace />;
  const summary = data?.summary ?? {};

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <form onSubmit={loadReport} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Input id="report-from" label="Dari tanggal" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} required />
          <Input id="report-to" label="Sampai tanggal" type="date" value={to} min={from} max={today} onChange={(event) => setTo(event.target.value)} required />
          <Button type="submit" isLoading={loading}>Tampilkan laporan</Button>
        </form>
      </Card>

      {error && <div role="alert" className="rounded-lg bg-error-bg p-4 text-sm text-error">{error}</div>}
      {loading && !data ? <p className="text-sm text-text-secondary" role="status">Memuat laporan...</p> : null}
      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Total penjualan', formatCurrency(summary.total_sales ?? 0)],
              ['Transaksi selesai', summary.transaction_count ?? 0],
              ['Barang terjual', summary.items_sold ?? 0],
              ['Laba kotor', formatCurrency(summary.gross_profit ?? 0)],
            ].map(([label, value]) => <Card key={label}><p className="text-sm text-text-secondary">{label}</p><p className="mt-2 text-2xl font-semibold text-text-primary">{value}</p></Card>)}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-border p-5"><h2 className="font-semibold">Metode pembayaran</h2><Badge variant="info">{summary.average_per_transaction ? `Rata-rata ${formatCurrency(summary.average_per_transaction)}` : 'Periode'}</Badge></div>
              <div className="divide-y divide-border">
                {(data.by_payment_method ?? []).map((method) => <div key={method.payment_method} className="flex items-center justify-between p-4"><span className="text-sm capitalize">{method.payment_method}</span><span className="text-right"><span className="block text-sm font-semibold">{formatCurrency(method.total_sales)}</span><span className="text-xs text-text-secondary">{method.transaction_count} transaksi</span></span></div>)}
              </div>
              <p className="border-t border-border px-5 py-3 text-xs text-text-secondary">Tidak dihitung: {data.not_counted?.pending_count ?? 0} tertunda, {data.not_counted?.cancelled_count ?? 0} dibatalkan</p>
            </Card>
            <Card className="p-0">
              <div className="border-b border-border p-5"><h2 className="font-semibold">Produk terlaris</h2><p className="mt-1 text-xs text-text-secondary">Diurutkan berdasarkan jumlah barang terjual</p></div>
              <div className="overflow-x-auto">
                <Table><TableHead><TableRow><TableHeaderCell>Produk</TableHeaderCell><TableHeaderCell>Terjual</TableHeaderCell><TableHeaderCell>Penjualan</TableHeaderCell></TableRow></TableHead>
                  <TableBody>{(data.by_product ?? []).map((product) => <TableRow key={product.product_id}><TableCell className="font-medium">{product.product_name}</TableCell><TableCell>{product.quantity_sold} {product.unit}</TableCell><TableCell>{formatCurrency(product.total_sales)}</TableCell></TableRow>)}</TableBody>
                </Table>
              </div>
              {data.by_product?.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">Tidak ada penjualan pada periode ini.</p>}
            </Card>
          </div>
          <Card className="p-0">
            <div className="border-b border-border p-5"><h2 className="font-semibold">Rincian harian</h2></div>
            <div className="overflow-x-auto"><Table><TableHead><TableRow><TableHeaderCell>Tanggal</TableHeaderCell><TableHeaderCell>Transaksi</TableHeaderCell><TableHeaderCell>Total penjualan</TableHeaderCell></TableRow></TableHead><TableBody>{(data.by_date ?? []).map((day) => <TableRow key={day.date}><TableCell>{day.date}</TableCell><TableCell>{day.transaction_count}</TableCell><TableCell>{formatCurrency(day.total_sales)}</TableCell></TableRow>)}</TableBody></Table></div>
            {data.by_date?.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">Belum ada transaksi selesai.</p>}
          </Card>
        </>
      )}
    </div>
  );
}

export default ReportsPage;
