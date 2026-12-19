import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ArrowDownToLine, Camera, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import Input from '../../../components/ui/Input.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import stockService from '../services/stockService.js';

const EMPTY_LINE = { productId: '', quantity: '1', note: '' };
const SCAN_STATUS = {
  ['needs_review']: ['Perlu ditinjau', 'warning'],
  confirmed: ['Dikonfirmasi', 'success'],
  rejected: ['Ditolak', 'error'],
  failed: ['Gagal dibaca', 'error'],
  processing: ['Diproses', 'info'],
};

function StockInPage() {
  const { user } = useAuth();
  const canStockIn = user?.permissions?.includes('stock.in');
  const canScan = user?.permissions?.includes('receipts.scan');
  const [tab, setTab] = useState(canStockIn ? 'manual' : 'receipts');
  const uploadInputRef = useRef(null);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const cameraRequestRef = useRef(0);
  const [products, setProducts] = useState([]);
  const [stock, setStock] = useState([]);
  const [movements, setMovements] = useState([]);
  const [lines, setLines] = useState([{ ...EMPTY_LINE }]);
  const [scans, setScans] = useState([]);
  const [selectedScan, setSelectedScan] = useState(null);
  const [file, setFile] = useState(null);
  const [ackDuplicate, setAckDuplicate] = useState(false);
  const [dirtyQuantities, setDirtyQuantities] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStream, setCameraStream] = useState(null);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    if (!cameraOpen || !cameraStream || !videoRef.current) return undefined;
    const video = videoRef.current;
    video.srcObject = cameraStream;
    return () => {
      video.srcObject = null;
    };
  }, [cameraOpen, cameraStream]);

  useEffect(() => () => {
    cameraRequestRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const tasks = [stockService.getProducts(), stockService.getScans()];
      if (canStockIn) tasks.push(stockService.getStock(), stockService.getMovements());
      const results = await Promise.all(tasks);
      setProducts(results[0].filter((product) => product.is_active !== false));
      setScans(results[1]);
      if (canStockIn) {
        setStock(results[2].items);
        setMovements(results[3]);
      }
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [canStockIn]);

  useEffect(() => { reload(); }, [reload]);

  if (!canStockIn && !canScan) return <Navigate to="/sales/new" replace />;

  async function openCamera() {
    setCameraError('');
    setCameraReady(false);
    setCameraOpen(true);
    const requestId = cameraRequestRef.current + 1;
    cameraRequestRef.current = requestId;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung kamera langsung. Buka halaman melalui HTTPS atau localhost, atau pilih foto dari perangkat.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (cameraRequestRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setCameraStream(stream);
    } catch (cameraRequestError) {
      if (cameraRequestRef.current !== requestId) return;
      if (cameraRequestError.name === 'NotAllowedError' || cameraRequestError.name === 'PermissionDeniedError') {
        setCameraError('Izin kamera ditolak. Izinkan akses kamera di pengaturan browser, lalu coba lagi.');
      } else if (cameraRequestError.name === 'NotFoundError' || cameraRequestError.name === 'DevicesNotFoundError') {
        setCameraError('Kamera tidak ditemukan pada perangkat ini.');
      } else {
        setCameraError('Kamera tidak dapat dibuka. Pastikan izin kamera aktif dan halaman dibuka melalui HTTPS atau localhost.');
      }
    }
  }

  function closeCamera() {
    cameraRequestRef.current += 1;
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraStream(null);
    setCameraOpen(false);
    setCameraReady(false);
  }

  function captureCameraPhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Kamera belum siap. Tunggu pratinjau muncul, lalu coba lagi.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Foto tidak dapat diproses oleh browser ini.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Foto gagal dibuat. Silakan coba lagi.');
        return;
      }
      setFile(new File([blob], `foto-struk-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      setError('');
      closeCamera();
    }, 'image/jpeg', 0.9);
  }

  async function submitStockIn(event) {
    event.preventDefault();
    const items = lines.filter((line) => line.productId).map((line) => ({
      ['product_id']: line.productId,
      quantity: Number(line.quantity),
      note: line.note.trim() || undefined,
    }));
    if (items.length === 0) {
      setError('Pilih minimal satu produk untuk menambah stok.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const response = await stockService.stockIn(items, crypto.randomUUID());
      setNotice(`Stok berhasil diperbarui untuk ${response.data.length} produk.`);
      setLines([{ ...EMPTY_LINE }]);
      await reload();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function uploadReceipt(event) {
    event.preventDefault();
    if (!file) {
      setError('Pilih file gambar struk terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const scan = await stockService.uploadReceipt(file);
      setFile(null);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      setNotice(scan.status === 'confirmed' ? 'Struk terbaca dan stok otomatis diperbarui.' : 'Struk berhasil dipindai. Periksa hasil pencocokan sebelum konfirmasi.');
      await reload();
      if (scan.id) await openScan(scan.id);
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function openScan(id) {
    setError('');
    try {
      setSelectedScan(await stockService.getScan(id));
      setAckDuplicate(false);
      setDirtyQuantities([]);
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    }
  }

  async function updateItem(itemId, patch) {
    if (!selectedScan) return;
    setSubmitting(true);
    setError('');
    try {
      setSelectedScan(await stockService.updateScanItem(selectedScan.id, itemId, patch));
      if (Object.hasOwn(patch, 'quantity')) {
        setDirtyQuantities((current) => current.filter((id) => id !== itemId));
      }
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function runScanAction(action) {
    if (!selectedScan) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (action === 'rematch') setSelectedScan(await stockService.rematchScan(selectedScan.id));
      if (action === 'confirm') {
        const result = await stockService.confirmScan(selectedScan.id, ackDuplicate);
        setSelectedScan(result);
        setNotice('Struk dikonfirmasi dan stok diperbarui.');
        await reload();
      }
      if (action === 'reject') {
        const result = await stockService.rejectScan(selectedScan.id, 'Ditolak dari halaman barang masuk');
        setSelectedScan(result);
        setNotice('Hasil scan struk ditolak.');
        await reload();
      }
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  const reviewable = selectedScan?.status === 'needs_review';
  const openItems = selectedScan?.items?.filter((item) => item.status !== 'matched' && item.status !== 'skipped') ?? [];
  const statusMeta = selectedScan ? (SCAN_STATUS[selectedScan.status] ?? [selectedScan.status, 'neutral']) : null;

  return (
    <div className="flex flex-col gap-5">
      {notice && <div role="status" className="rounded-lg bg-success-bg p-3 text-sm text-success-text">{notice}</div>}
      {error && <div role="alert" className="rounded-lg bg-error-bg p-3 text-sm text-error">{error}</div>}
      {canStockIn && canScan && (
        <div className="flex gap-2 border-b border-border" role="tablist" aria-label="Metode barang masuk">
          {[['manual', 'Input stok'], ['receipts', 'Scan struk']].map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === value ? 'border-primary text-primary' : 'border-transparent text-text-secondary'}`}>{label}</button>
          ))}
        </div>
      )}

      {canStockIn && tab === 'manual' && (
        <>
          <Card>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-semibold text-text-primary">Tambah stok secara manual</h2><p className="mt-1 text-xs text-text-secondary">Tambahkan jumlah barang yang diterima; perubahan dicatat sebagai satu batch.</p></div>
              <Badge variant="info">{stock.length} produk aktif</Badge>
            </div>
            <form onSubmit={submitStockIn} className="flex flex-col gap-4">
              {lines.map((line, index) => (
                <div key={index} className="grid gap-3 rounded-lg border border-border p-4 md:grid-cols-[minmax(0,1.3fr)_130px_minmax(0,1fr)_auto] md:items-end">
                  <label className="flex flex-col gap-1 text-[13px] font-medium text-text-primary">Produk
                    <select required value={line.productId} onChange={(event) => setLines((current) => current.map((entry, i) => i === index ? { ...entry, productId: event.target.value } : entry))} className="rounded-lg border border-border bg-white p-3 text-sm">
                      <option value="">Pilih produk</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name} (stok {product.stock})</option>)}
                    </select>
                  </label>
                  <Input id={`stock-in-qty-${index}`} label="Jumlah masuk" type="number" min="1" step="1" required value={line.quantity} onChange={(event) => setLines((current) => current.map((entry, i) => i === index ? { ...entry, quantity: event.target.value } : entry))} />
                  <Input id={`stock-in-note-${index}`} label="Catatan (opsional)" value={line.note} onChange={(event) => setLines((current) => current.map((entry, i) => i === index ? { ...entry, note: event.target.value } : entry))} />
                  <button type="button" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((_, i) => i !== index))} aria-label="Hapus baris produk" className="rounded-lg p-3 text-text-secondary hover:bg-error-bg hover:text-error disabled:opacity-40"><Trash2 size={17} /></button>
                </div>
              ))}
              <div className="flex flex-wrap justify-between gap-3">
                <Button type="button" variant="secondary" onClick={() => setLines((current) => [...current, { ...EMPTY_LINE }])}><Plus size={16} />Tambah produk</Button>
                <Button type="submit" isLoading={submitting}><ArrowDownToLine size={16} />Simpan stok masuk</Button>
              </div>
            </form>
          </Card>
          <Card className="p-0">
            <div className="border-b border-border p-5"><h2 className="font-semibold">Posisi stok</h2><p className="mt-1 text-xs text-text-secondary">Data langsung dari sistem stok.</p></div>
            <div className="overflow-x-auto"><Table><TableHead><TableRow><TableHeaderCell>Kode</TableHeaderCell><TableHeaderCell>Produk</TableHeaderCell><TableHeaderCell>Stok saat ini</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell></TableRow></TableHead><TableBody>{stock.map((item) => <TableRow key={item.id}><TableCell>{item.code}</TableCell><TableCell className="font-medium">{item.name}</TableCell><TableCell>{item.stock} {item.unit}</TableCell><TableCell><Badge variant={item.stock_status === 'out_of_stock' ? 'error' : item.stock_status === 'low_stock' ? 'warning' : 'success'}>{item.stock_status_label}</Badge></TableCell></TableRow>)}</TableBody></Table></div>
            {!loading && stock.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">Belum ada data stok.</p>}
          </Card>
          <Card className="p-0">
            <div className="flex items-center justify-between border-b border-border p-5"><div><h2 className="font-semibold">Riwayat pergerakan stok</h2><p className="mt-1 text-xs text-text-secondary">100 perubahan terakhir</p></div><Button variant="secondary" onClick={reload}><RefreshCw size={15} />Muat ulang</Button></div>
            <div className="overflow-x-auto"><Table><TableHead><TableRow><TableHeaderCell>Waktu</TableHeaderCell><TableHeaderCell>Produk</TableHeaderCell><TableHeaderCell>Jenis</TableHeaderCell><TableHeaderCell>Perubahan</TableHeaderCell><TableHeaderCell>Catatan</TableHeaderCell><TableHeaderCell>Dicatat oleh</TableHeaderCell></TableRow></TableHead><TableBody>{movements.map((item) => <TableRow key={item.id}><TableCell>{item.created_at ? new Date(item.created_at).toLocaleString('id-ID') : item.business_date}</TableCell><TableCell>{item.product_name}</TableCell><TableCell>{item.reason_label}</TableCell><TableCell className={item.direction === 'in' ? 'text-success-text' : 'text-error'}>{item.direction === 'in' ? '+' : '-'}{item.quantity} <span className="text-text-secondary">({item.stock_before} → {item.stock_after})</span></TableCell><TableCell>{item.note || '—'}</TableCell><TableCell>{item.created_by_name || '—'}</TableCell></TableRow>)}</TableBody></Table></div>
          </Card>
        </>
      )}

      {canScan && tab === 'receipts' && (
        <>
          <Card>
            <div className="mb-4"><h2 className="font-semibold text-text-primary">Pindai struk pembelian</h2><p className="mt-1 text-xs text-text-secondary">Pilih salah satu cara untuk memasukkan foto. Setelah foto tersedia, pindai untuk memeriksa hasil ekstraksi sebelum stok diterapkan.</p></div>
            <form onSubmit={uploadReceipt} className="flex flex-col gap-4">
              <Input
                inputRef={uploadInputRef}
                id="receipt-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Pilih foto struk dari perangkat"
                className="sr-only"
                disabled={submitting}
                onChange={(event) => {
                  setFile(event.target.files?.[0] ?? null);
                  setError('');
                }}
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button type="button" variant="secondary" onClick={() => uploadInputRef.current?.click()} disabled={submitting}>
                  <Upload size={16} />Unggah foto
                </Button>
                <Button type="button" variant="secondary" onClick={openCamera} disabled={submitting}>
                  <Camera size={16} />Foto langsung
                </Button>
              </div>
              {file && <p className="text-xs text-text-secondary" role="status">Foto siap dipindai: {file.name}</p>}
              <div>
                <Button type="submit" isLoading={submitting} disabled={!file}><ArrowDownToLine size={16} />Pindai struk</Button>
                {!file && <p className="mt-2 text-xs text-text-secondary">Pilih foto atau ambil foto langsung untuk mengaktifkan pemindaian.</p>}
              </div>
            </form>
          </Card>
          <Card className="p-0">
            <div className="flex items-center justify-between border-b border-border p-5"><div><h2 className="font-semibold">Riwayat scan</h2><p className="mt-1 text-xs text-text-secondary">Pilih scan untuk meninjau atau konfirmasi.</p></div><Button variant="secondary" onClick={reload}><RefreshCw size={15} />Muat ulang</Button></div>
            <div className="overflow-x-auto"><Table><TableHead><TableRow><TableHeaderCell>Tanggal</TableHeaderCell><TableHeaderCell>Pemasok</TableHeaderCell><TableHeaderCell>No. struk</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell>Pengunggah</TableHeaderCell><TableHeaderCell className="text-right">Aksi</TableHeaderCell></TableRow></TableHead><TableBody>{scans.map((scan) => {
              const [label, variant] = SCAN_STATUS[scan.status] ?? [scan.status, 'neutral'];
              return <TableRow key={scan.id}><TableCell>{scan.created_at ? new Date(scan.created_at).toLocaleString('id-ID') : '—'}</TableCell><TableCell>{scan.supplier_name || '—'}</TableCell><TableCell>{scan.receipt_number || '—'}</TableCell><TableCell><Badge variant={variant}>{label}</Badge></TableCell><TableCell>{scan.uploaded_by_name || '—'}</TableCell><TableCell><div className="flex justify-end"><Button variant="secondary" className="px-3 py-2" onClick={() => openScan(scan.id)}>Tinjau</Button></div></TableCell></TableRow>;
            })}</TableBody></Table></div>
            {!loading && scans.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">Belum ada struk yang dipindai.</p>}
          </Card>
          {selectedScan && (
            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
                <div><h2 className="font-semibold">Tinjau hasil scan</h2><p className="mt-1 text-xs text-text-secondary">{selectedScan.supplier_name || 'Pemasok tidak terbaca'}{selectedScan.receipt_date ? ` · ${selectedScan.receipt_date}` : ''}</p></div>
                <div className="flex items-center gap-2"><Badge variant={statusMeta[1]}>{statusMeta[0]}</Badge><Button variant="secondary" onClick={() => setSelectedScan(null)}>Tutup</Button></div>
              </div>
              {selectedScan.error_code && <p className="m-5 rounded-lg bg-error-bg p-3 text-sm text-error">Pemindaian gagal ({selectedScan.error_code}). Silakan gunakan input stok manual.</p>}
              {selectedScan.duplicate_of && <p className="mx-5 mt-5 rounded-lg bg-warning-bg p-3 text-sm text-warning-text">Struk ini diduga duplikat dari scan {selectedScan.duplicate_of}.</p>}
              <div className="overflow-x-auto">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Nama pada struk</TableHeaderCell>
                      <TableHeaderCell>Produk terhubung</TableHeaderCell>
                      <TableHeaderCell>Jumlah</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Catatan pencocokan</TableHeaderCell>
                      <TableHeaderCell>Aksi</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(selectedScan.items ?? []).map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>{item.raw_name}</TableCell>
                        <TableCell>
                          <select
                            disabled={!reviewable || submitting}
                            aria-label={`Produk untuk ${item.raw_name}`}
                            value={item.product_id || ''}
                            onChange={(event) => updateItem(item.id, { ['product_id']: event.target.value || null })}
                            className="max-w-56 rounded border border-border bg-white p-2 text-sm"
                          >
                            <option value="">Tidak dipetakan</option>
                            {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                          </select>
                        </TableCell>
                        <TableCell>
                          <input
                            disabled={!reviewable || submitting}
                            aria-label={`Jumlah untuk ${item.raw_name}`}
                            type="number"
                            min="1"
                            value={item.quantity ?? ''}
                            onBlur={(event) => {
                              if (!dirtyQuantities.includes(item.id)) return;
                              if (Number(event.target.value) > 0) {
                                updateItem(item.id, { quantity: Number(event.target.value) });
                              } else {
                                openScan(selectedScan.id);
                              }
                            }}
                            onChange={(event) => {
                              const { value } = event.target;
                              setSelectedScan((current) => ({
                                ...current,
                                items: current.items.map((row) => row.id === item.id
                                  ? { ...row, quantity: value }
                                  : row),
                              }));
                              setDirtyQuantities((current) => current.includes(item.id)
                                ? current
                                : [...current, item.id]);
                            }}
                            className="w-20 rounded border border-border p-2 text-sm"
                          />
                        </TableCell>
                        <TableCell>
                          <Badge variant={item.status === 'matched' ? 'success' : item.status === 'skipped' ? 'neutral' : 'warning'}>
                            {item.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-52 text-xs">{(item.issues ?? []).join(', ') || item.match_method || '—'}</TableCell>
                        <TableCell>
                          {reviewable && item.status !== 'skipped' && (
                            <Button
                              variant="secondary"
                              className="px-3 py-2"
                              disabled={submitting}
                              onClick={() => updateItem(item.id, { skip: true })}
                            >
                              Lewati
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {reviewable && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-5">
                  <div className="flex flex-wrap gap-2"><Button variant="secondary" disabled={submitting} onClick={() => runScanAction('rematch')}>Cocokkan ulang</Button><Button variant="danger" disabled={submitting} onClick={() => runScanAction('reject')}>Tolak struk</Button></div>
                  <div className="flex flex-wrap items-center gap-3">
                    {selectedScan.duplicate_of && user?.role === 'owner' && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={ackDuplicate} onChange={(event) => setAckDuplicate(event.target.checked)} />Saya memastikan ini bukan duplikat</label>}
                    <Button disabled={submitting || openItems.length > 0 || (selectedScan.duplicate_of && user?.role === 'owner' && !ackDuplicate)} onClick={() => runScanAction('confirm')}>Konfirmasi & tambah stok</Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </>
      )}
      <Modal isOpen={cameraOpen} onClose={closeCamera} title="Foto struk dengan kamera" className="max-w-2xl">
        <div className="flex flex-col gap-4">
          {cameraError ? (
            <p className="rounded-lg bg-error-bg p-3 text-sm text-error" role="alert">{cameraError}</p>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              onCanPlay={() => setCameraReady(true)}
              className="max-h-[65vh] w-full rounded-lg bg-black object-contain"
              aria-label="Pratinjau kamera"
            />
          )}
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={closeCamera}>Batal</Button>
            {!cameraError && <Button onClick={captureCameraPhoto} disabled={!cameraReady}><Camera size={16} />Ambil foto</Button>}
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default StockInPage;
