# Fase 1b — hasil tindak lanjut (A–I)

Konteks: isi dataset sudah diverifikasi tim (17 produk, 500 transaksi, ID unik, aritmetika benar,
harga cocok master, Tunai 335 / QRIS 103 / DANA 62, 4 kategori, 7 jam 7–21). Dokumen ini menutup 1b-A..1b-I.
Verifikasi pada PostgreSQL lokal (`warung_dev` demo, `warung_test` uji) karena `DATABASE_URL` Supabase dev
belum aktif. **1b-C menunggu Anda** mengisi `.env`.

## 1b-A · Seed dipisah
- `db:seed` → 17 produk + kategori + akun pemilik/penjaga. **Sales = 0.**
- `db:seed:demo` → 500 transaksi historis (prasyarat: katalog ada).
- Output terpasang:
  - `Seed katalog selesai: 17 produk + kategori + 2 akun.` → cek `sales=0, products=17, movements=17`.
  - `Seed demo selesai: 500 transaksi historis direplay.` → `sales=500, sale_items=500, movements=534, mismatch=0`.
- Test berjalan pada DB di-migrate (atau seed katalog saja), tidak pernah demo.

## 1b-B · Aritmetika ledger demo (bukti 17 baris)
Model: **ledger_awal = stok_dataset + terjual**, 500 penjualan direplay sebagai `sale` (out),
sehingga **saldo_akhir = ledger_awal − terjual = stok_dataset**. Sale BENAR tercatat sebagai out
(jumlah `sale` = 500). Angka, diambil dari DB setelah `db:seed:demo`:

| Produk | stok_dataset (initial) | batch pembuka (terjual) | sale (out) | saldo akhir | dataset + terjual − sale |
|---|---:|---:|---:|---:|---:|
| BRG-001 | 100 | 81 | 81 | 100 | 100 |
| BRG-002 | 48 | 92 | 92 | 48 | 48 |
| BRG-003 | 40 | 119 | 119 | 40 | 40 |
| BRG-004 | 60 | 112 | 112 | 60 | 60 |
| BRG-007 | 160 | 84 | 84 | 160 | 160 |
| BRG-008 | 160 | 81 | 81 | 160 | 160 |
| BRG-009 | 160 | 113 | 113 | 160 | 160 |
| BRG-010 | 160 | 81 | 81 | 160 | 160 |
| BRG-011 | 120 | 114 | 114 | 120 | 120 |
| BRG-012 | 120 | 86 | 86 | 120 | 120 |
| BRG-013 | 100 | 77 | 77 | 100 | 100 |
| BRG-014 | 100 | 71 | 71 | 100 | 100 |
| BRG-015 | 80 | 85 | 85 | 80 | 80 |
| BRG-016 | 96 | 55 | 55 | 96 | 96 |
| BRG-017 | 80 | 74 | 74 | 80 | 80 |
| BRG-018 | 80 | 83 | 83 | 80 | 80 |
| BRG-019 | 60 | 88 | 88 | 60 | 60 |

**Produk tekor (terjual > stok dataset)** — cocok persis dengan acuan tim:
BRG-002 (48/92), BRG-003 (40/119), BRG-004 (60/112), BRG-015 (80/85), BRG-018 (80/83), BRG-019 (60/88). 11 produk lain tidak tekor.

**Koreksi penting:** laporan Fase 1 lama menulis "saldo akhir = initial_stock dataset" sebagai hasil,
yang membingungkan seolah sale tidak tercatat. Yang benar: **sale tercatat (500 movement `out`)**;
saldo akhir = stok + terjual − terjual = stok dataset. Lihat `KEPUTUSAN.md` K-11.

- `min_stock` TIDAK dinaikkan (tetap 25% stok dataset; diuji di `1b-seed.test.js`).
- `sale_items.unit_price` & `unit_cost` adalah snapshot; dicek **0 selisih** vs master.
- `business_date` transaksi historis = tanggal bisnis (2026-11-01..11) pada zona Asia/Jakarta.

## 1b-C · Verifikasi migrasi di Supabase — MENUNGGU ANDA
Belum dijalankan: `.env` Supabase belum aktif. Rencana periksa setelah aktif:
`select version()`; lalu `citext`, `gen_random_uuid()` (pgcrypto), `CREATE OR REPLACE FUNCTION` trigger
PL/pgSQL, partial unique index, dan RLS. Jika ada yang tak kompatibel dengan versi Supabase (kemungkinan
lebih rendah dari 18), saya akan **membuat migrasi kompatibel**, bukan menurunkan target. Laporan versi
Supabase akan ditempel saat tersedia.

## 1b-D · Figma — TETAP TERBUKA
Ekspor PNG per layar belum diterima. Komponen frontend **belum ditulis** dan daftar layar **tidak
dianggap final** (lihat CATATAN-PERTENTANGAN P-05).

## 1b-E · Satuan (17 kode, apa adanya)
Lihat tabel `code, unit, name` (kg/botol/bungkus/sachet/cup) di `backend/scripts/seed.js` `UNIT_BY_CODE`.
Seed menolak jalan bila ada kode tanpa satuan.

## 1b-F · Tidak memakai `seed_warung_bang_jack.sql`
Hanya CSV yang dipakai; SQL repo tidak disalin. Dicatat di CATATAN-PERTENTANGAN P-08.

## 1b-G · Identitas
- Kode produk dataset dipertahankan apa adanya (`BRG-001`).
- Barang baru: `next_product_code()` → `BRG-0020, BRG-0021, BRG-0022` (diverifikasi di DB).
- `sale_number` demo: format kita `TRX-20261101-0001`; nomor asal dataset di `sales.source_reference`.

## 1b-H · Bentuk transaksi demo
- Status `completed`, kasir = akun pemilik, uang pas (`amount_paid=total`, `change_amount=0`); `sales_completed_ck` valid (0 pelanggaran).
- Keranjang multi-barang BUKAN dari dataset: fixture `MULTI_ITEM_CART` (4 barang) di `test/helpers/fixtures.js` untuk Fase 4.

## 1b-I · Kasus error ditolak
Sumber: `db/datasets/test_scenario_error.csv`. Hasil: `test/1b-validation.test.js` — Quantity −3/0 → `INVALID_QUANTITY`;
Transaction_ID duplikat → `DUPLICATE_TRANSACTION_ID`; Unit_Price kosong/float `17500.0` → `INVALID_PRICE`;
Payment_Method asing → `INVALID_PAYMENT_METHOD`. Semua **ditolak**.

## Output uji (terpasang, dijalankan)
```
✓ test/a-schema.test.js (10 tests)
✓ test/1b-validation.test.js (9 tests)
✓ test/1b-seed.test.js (6 tests)
Test Files  3 passed (3)
     Tests  25 passed (25)
```

## Catatan Fase 5 (belum dikerjakan)
Dataset **tidak memuat data struk** (foto, pemasok, nomor, tanggal, nama versi struk). Fase 5 akan
bergantung penuh pada `AI_PROVIDER=mock` dan hal ini dinyatakan terbuka (CATATAN-PERTENTANGAN P-09).
