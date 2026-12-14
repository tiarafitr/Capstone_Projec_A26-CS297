# POS Warung Bang Jack — Tim A26-CS297 (Asah 2026)

Sistem pencatatan penjualan & pemantauan stok warung: PostgreSQL (Supabase) + Express REST API + React/Vite,
termasuk integrasi layanan AI pembaca struk.

> README lengkap (git clone → login pertama) dirampungkan pada **Fase 8**. Status saat ini: Fase 0, 1, 1b, 2, 2a, 3, 3a, 4, 5, 6 (backend). Frontend di luar scope.

## Struktur repo
```
db/migrations/   001_init.sql (skema, trigger stok, view, RLS)
db/datasets/     salinan dataset (master produk + transaksi)
backend/         Express API (pg, transaksi eksplisit) + scripts db:migrate/db:seed + test
frontend/        React + Vite (Fase 7)
docs/            laporan dataset, alur & layar, bukti per fase
CATATAN-PERTENTANGAN.md   KEPUTUSAN.md
```

## Prasyarat
- Node 20+ dan npm 10+
- Akses PostgreSQL (Supabase mode Session/5432) untuk database pengembangan

## Setup cepat (saat ini: DB & skema)
```bash
npm install
cp backend/.env.example backend/.env      # isi DATABASE_URL & JWT_SECRET
npm run db:migrate                        # buat skema
npm run db:seed                           # isi KATALOG (17 produk + kategori + 2 akun)
npm run db:seed:demo                      # opsional: 500 transaksi historis (data demo)
```
Akun seed: `pemilik / owner12345` (pemilik), `penjaga / keeper12345` (penjaga).
`npm run dev` (menjalankan backend+frontend) aktif penuh mulai Fase 7.

## Test
```bash
cd backend
DATABASE_URL="<db dev terpisah>" npm test
```
Test berjalan terhadap PostgreSQL asli. Jangan arahkan ke database produksi.

## Dokumen acuan
- `docs/LAPORAN-DATASET.md` — isi repo dataset apa adanya.
- `docs/ALUR-DAN-LAYAR.md` — alur & daftar layar.
- `docs/FASE-1-DATABASE.md` — bukti DoD Fase 1.
- `CATATAN-PERTENTANGAN.md`, `KEPUTUSAN.md`.
