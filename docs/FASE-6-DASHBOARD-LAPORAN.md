# Fase 6 — Dashboard & laporan: bukti DoD

Verifikasi pada PostgreSQL asli. Uji: `test/e-dashboard-reports.test.js` (**12 lulus**, termasuk alur A→F). Total suite: **129 lulus**.

## SATU fungsi hitung
`services/analytics.js` → `computeSalesReport({ from, to })` dipakai **dashboard dan laporan**. Hanya transaksi `completed`, menurut `business_date` (Asia/Jakarta). `gross_profit = Σ quantity × (unit_price − unit_cost)` dari **snapshot `sale_items`** (bukan harga produk saat ini). **Diuji: angka `total_sales`, `transaction_count`, `items_sold`, `gross_profit` GET /dashboard IDENTIK dengan GET /reports/sales** untuk tanggal sama.

## GET /dashboard (dua bentuk per peran)
- **Pemilik**: `role, date, timezone, sales_today{total_sales, transaction_count, items_sold, gross_profit, average_per_transaction}, payment_methods (cash/qris/dana SELALU muncul walau 0), stock{total_products, available, low_stock, out_of_stock, low_stock_items, out_of_stock_items}, top_products{has_data (false bila kosong), items (5)}, sales_by_hour, receipt_scans_needing_review`.
- **Penjaga**: `role, date, timezone, my_sales_today{total_sales, transaction_count, items_sold}, my_pending_sales, receipt_scans_needing_review` — **tanpa `gross_profit` dan tanpa data kasir lain**. Diuji **struktural**: JSON respons di-parse lalu ditelusuri **rekursif** — kunci `gross_profit`/`cashier_id` **tidak ada di objek mana pun** (bukan cek string). Pemeriksaan rekursif yang sama dipakai untuk `buy_price` pada `GET /products` (penjaga tidak ada; pemilik ada).

## GET /reports/sales (hanya pemilik; penjaga → 403)
- `date` ATAU `from+to` (maks 366 hari); tanpa parameter = hari ini.
- Isi: `period, summary{total_sales, transaction_count, items_sold, gross_profit, average_per_transaction}, by_payment_method (ketiganya selalu muncul), by_product, by_date, not_counted{pending_count, cancelled_count}`.
- **`400 INVALID_PERIOD` untuk KETIGA kasus** (API.md §F): format tanggal salah, `from > to`, dan periode > 366 hari. Diuji dengan assert status **dan** code eksplisit per kasus.
- **Batas**: tepat **366 hari lolos** (200), **367 hari** → `400 INVALID_PERIOD`.

## Aturan lain yang diuji
- Ubah harga produk setelah transaksi → angka laporan lama **tidak bergerak** (snapshot).
- Pending & cancelled tidak dihitung tapi muncul di `not_counted`; **transaksi cancelled tidak mengurangi stok** (stok = hanya potongan completed).
- Hari tanpa transaksi → angka 0, `has_data:false`, bukan error.
- **Alur A→F** (login → daftar barang → stok masuk → pindai struk → koreksi → confirm → penjualan → dashboard → laporan) berjalan; dashboard = laporan; ditutup cek `v_stock_mismatch` kosong.
