# Fase 1 — Database: bukti DoD

Lingkungan verifikasi: **PostgreSQL 18 asli lokal** (`warung_dev` untuk demo, `warung_test` untuk uji),
karena `DATABASE_URL` Supabase dev belum diisi. Mengganti ke Supabase cukup mengisi `DATABASE_URL`
(mode Session/5432, `sslmode=require`). Tidak ada SQLite/in-memory.

## Berkas
- `db/migrations/001_init.sql` — semua tabel, trigger, constraint, view, RLS.
- `backend/scripts/migrate.js` (`npm run db:migrate`) — membaca `DATABASE_URL`; tabel `schema_migrations`.
- `backend/scripts/seed.js` (`npm run db:seed`) — membaca dataset dari `db/datasets/`.
- `backend/test/a-schema.test.js` — 10 uji yang membuktikan aturan menolak pelanggaran.

## Aturan & cara terbukti
| Aturan | Mekanisme | Uji |
|---|---|---|
| Stok hanya lewat buku besar | trigger `stock_movements_apply` isi `stock_before/after` + saldo | `schema` uji 1 |
| Larangan tulis `products.stock` | trigger `products_stock_guard` + penanda `SET LOCAL` | uji 2 (`STOCK_DIRECT_WRITE_FORBIDDEN`) |
| Stok tak negatif | trigger tolak `stock_after < 0` + `CHECK (stock >= 0)` | uji 3, 4 |
| Buku besar append-only | trigger UPDATE/DELETE → `STOCK_LEDGER_APPEND_ONLY` | uji 5 |
| 1 stok awal / barang | unique index partial `reason='initial_stock'` | uji 6 |
| Duplikat (name_key, unit_key) | unique index partial `WHERE is_active` | uji 7 |
| completed butuh bayar lengkap | `sales_completed_ck` | uji 8 |
| `v_stock_mismatch` kosong | view diff saldo vs ledger | uji 9 + cek seed |
| RLS aktif tanpa policy | `ENABLE ROW LEVEL SECURITY`, 0 policy | uji 10 |

## Output migrasi & seed (warung_dev)
```
APPLY 001_init.sql ...
OK    001_init.sql
Migrasi selesai.
Seed selesai: 17 produk, 500 transaksi.
```

## Output uji (warung_test)
```
✓ test/a-schema.test.js (10 tests)
Test Files  1 passed (1)
     Tests  10 passed (10)
```

## Bukti seed konsisten
- `SELECT * FROM v_stock_mismatch;` → **0 rows**.
- Brp barang saldo ≠ ledger → **0**.
- Ringkasan: 17 produk, 500 sales, 517 movements (17 initial + 500 sale), 4 kategori, 2 user.
- Stok akhir tiap produk = `initial_stock` dataset (lihat `v_product_stock`), membuktikan ledger konsisten.

## Yang perlu Anda lakukan untuk Supabase dev
1. Salin `backend/.env.example` → `backend/.env`, isi `DATABASE_URL` (Session/5432, `sslmode=require`) dan `JWT_SECRET`.
2. `npm run db:migrate` lalu `npm run db:seed`.
3. Untuk test, sediakan DB test terpisah (boleh project/schema dev sendiri) dan jalankan `DATABASE_URL=... npm test`.
   Jika Anda ingin test memakai Supabase yang sama, beri tahu — saya tidak akan menjalankan test destruktif pada data yang bukan dev.
