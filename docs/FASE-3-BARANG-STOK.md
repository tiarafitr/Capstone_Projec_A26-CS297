# Fase 3 — Barang, kategori, stok: bukti DoD

Verifikasi pada PostgreSQL asli (`warung_test`, hanya migrate). Uji: `test/b-products-stock.test.js` (**19 lulus**).

## Normalisasi nama (RANCANGAN §3B)
`normalizeName` di JS **identik** dengan `normalize_name_key()` di DB (dipakai unique index). Terbukti:
`"KOPI  kapal-api 25G"` → `kopi kapal api 25g` = `"Kopi Kapal Api 25g"`. Duplikat → `409 DUPLICATE_PRODUCT` + `details.existing` (kode barang lama).

## Barang
- **Nama sama + satuan berbeda DITERIMA** (rokok `bungkus` vs `batang`) — diuji.
- **POST satu transaksi**: barang disimpan stok 0 lalu `initial_stock` dicatat sebagai movement `initial_stock`; `meta.initial_stock_movement` terisi (`stock_before=0`, `stock_after=initial`). `initial_stock=0` → tanpa movement.
- **SELL_BELOW_BUY**: harga jual < beli tetap tersimpan + `meta.warnings` memuat `SELL_BELOW_BUY`.
- **PATCH `stock`** → `400` `details.code=STOCK_EDIT_FORBIDDEN`; stok tidak berubah.
- **DELETE = nonaktifkan**: `is_active=false`, `stock_movements` utuh, hilang dari daftar aktif (kasir & pencocokan struk memakai `is_active`).
- **Penjaga**: `GET /products` **tanpa `buy_price`**; pemilik dengan `buy_price`. Penjaga `403` saat membuat barang.
- Kode baru otomatis dari `next_product_code()` (mulai `BRG-0020`).

## Kategori
- `category_id` **atau** `category_name` (dibuat bila belum ada, case/format-insensitive); boleh kosong (`null`).
- `409 DUPLICATE_CATEGORY`; `409 CATEGORY_IN_USE` saat hapus kategori yang masih dipakai; `422 CATEGORY_NOT_FOUND`.
- Lihat kategori: pemilik & penjaga; mutasi: pemilik.

## Stok (khusus pemilik; penjaga 403 di semua endpoint)
- **GET /stock** terurut **Habis → Menipis → Tersedia**, `meta.summary` {out_of_stock, low_stock, available, total}.
- **POST /stock/in**: beberapa baris **semua-atau-tidak-sama-sekali** (satu transaksi; satu baris gagal → tidak ada yang tersimpan). `request_id` → submit ganda `meta.replayed=true` dan **stok hanya bertambah sekali** (diuji kirim dua kali). Satu movement per produk per batch (kuantitas digabung).
- **POST /stock/adjustments**: `note` wajib (`400` bila kosong); pengurangan melebihi stok → `422 INSUFFICIENT_STOCK` (ditangkap dari trigger DB).
- **GET /stock/movements**: memuat `reason_label`, `stock_before/after`, `created_by_name`.

## Bug nyata ditemukan & diperbaiki
- Query lanjutan setelah unique violation dijalankan di transaksi yang sudah **ABORT** → 500. Diperbaiki: lookup `existing`/duplikat memakai pool autocommit; fungsi SQL diberi cast `::text` (`normalize_name_key($1::text)`).

## DoD
`test/b-products-stock.test.js` **hijau (19)** dan **ditutup** dengan pemeriksaan saldo semua barang = buku besar: `v_stock_mismatch` **kosong** + cek langsung `products.stock = Σ ledger` untuk semua produk = 0 selisih.
