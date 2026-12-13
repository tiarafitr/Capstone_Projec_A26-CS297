# Fase 4 — Penjualan & stok keluar: bukti DoD

Verifikasi pada PostgreSQL asli (`warung_test`, hanya migrate). Uji: `test/d-sales.test.js` (**19 lulus**).

## Endpoint
| Metode | Path | Akses | Keterangan |
|---|---|---|---|
| POST | `/api/v1/sales/preview` | login | Hitung total **tanpa menyimpan**; per baris `available, sufficient, problem, max_quantity`; `can_proceed` di atas. |
| POST | `/api/v1/sales` | login | Buat transaksi. 1 langkah (`confirm_payment:true`) atau 2 langkah (`false` → pending). `Idempotency-Key`. |
| POST | `/api/v1/sales/:id/confirm-payment` | login | Selesaikan pending, potong stok. Dipanggil ulang → `meta.replayed:true`. |
| POST | `/api/v1/sales/:id/cancel` | login | Hanya pending. |
| GET | `/api/v1/sales` | login | Penjaga hanya miliknya; pemilik semua. |
| GET | `/api/v1/sales/:id` | login | Penjaga hanya miliknya (lain → 404). |

## Aturan yang dipenuhi
- **Preview** tidak menyimpan apa pun (diuji: `sales` tetap 0). Stok kurang → `problem=INSUFFICIENT_STOCK`, `can_proceed=false`.
- **Keranjang**: barang nonaktif → `422 PRODUCT_INACTIVE`; jumlah non-integer ≤0 → 400; **baris kembar DIGABUNG** (dua baris produk sama → satu `sale_item` dengan quantity 5).
- **Total di server** dari harga saat itu; `unit_price`/`unit_cost` **disalin** ke `sale_items`. Uji: ubah harga produk sesudahnya → total & snapshot laporan lama tidak berubah.
- **Satu vs dua langkah**: `confirm_payment:true` → `completed`, stok berkurang. `false` → `pending`, stok **belum** berubah; `confirm-payment` → `completed`, stok berkurang.
- **Tunai**: `amount_paid ≥ total`, `change_amount = selisih`, kosong = uang pas. Kurang → `422 PAYMENT_INSUFFICIENT` + `details.shortfall`.
- **QRIS/DANA** dicatat sebesar total; `amount_paid` beda → `422 PAYMENT_AMOUNT_MISMATCH`.
- **sale_number** `TRX-YYYYMMDD-NNNN` lewat `sale_counters` (UPSERT per `business_date`). **business_date** = tanggal **Asia/Jakarta**; uji unit `businessDate(01:30 WIB)` → tanggal hari itu, bukan kemarin.
- **gross_profit HANYA pemilik**: tidak ada kunci `gross_profit` sama sekali di respons penjaga (POST, GET list, GET :id); pemilik menerima nilainya.
- **meta.stock_updates** per barang: `quantity, stock_before, stock_after, stock_status, stock_status_label`.
- **Idempotency-Key**: kirim 2× → satu transaksi, `meta.replayed:true` di kedua, stok dipotong sekali. `confirm-payment` ulang → replayed, tidak potong lagi. Cancel-completed → `409 SALE_ALREADY_COMPLETED`; confirm-pending-yang-cancel → `409 SALE_CANCELLED`.
- **Cancel** hanya `pending` → `cancelled`; stok tidak pernah dipotong.
- **Penjaga** hanya melihat transaksinya sendiri; membuka milik orang lain via id → **404** (tidak membocorkan keberadaan).
- **MULTI_ITEM_CART** (fixture 1b-H) → keranjang 4 barang, total = Σ qty×harga, 4 item.
- **Konkurensi**: dua penjualan bersamaan atas stok yang cukup untuk satu → satu `201`, satu `422 INSUFFICIENT_STOCK`, stok tidak negatif, **tanpa deadlock** (baris produk dikunci `ORDER BY id`).

## Bug nyata ditemukan & diperbaiki
- `business_date` (DATE) dikembalikan `pg` sebagai objek `Date`; `toISOString()` menggeser zona (2026-12-13 lokal → 2026-12-12T17:00Z → salah tanggal). Diperbaiki: ambil komponen tanggal **lokal** (`getFullYear/getMonth/getDate`) → `YYYY-MM-DD`. Berlaku juga di `GET /stock/movements`.

## DoD
`test/d-sales.test.js` **hijau (19, termasuk uji konkurensi)**, ditutup cek saldo stok semua barang = buku besar: `v_stock_mismatch` **kosong** + cek langsung `products.stock = Σ ledger` = 0 selisih.
