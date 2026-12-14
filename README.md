# POS Warung Bang Jack — Tim A26-CS297 (Asah 2026)

Sistem pencatatan penjualan & pemantauan stok warung: PostgreSQL (Supabase) + Express REST API,
termasuk integrasi layanan AI pembaca struk.

> **Status backend: FASE 0–7-baru selesai.** README ini cukup untuk clone → jalan → test oleh orang
> yang belum pernah melihat repo ini. Frontend dikerjakan tim lain (lihat `docs/SERAH-TERIMA-FRONTEND.md`).

## Struktur repo
```
db/migrations/   001_init.sql (skema, trigger stok, view, RLS)
db/datasets/     salinan dataset (master produk + transaksi)
backend/         Express API (pg, transaksi eksplisit) + scripts + test
docs/            bukti per fase, koleksi request, serah terima frontend
CATATAN-PERTENTANGAN.md   KEPUTUSAN.md
```

## Prasyarat
- **Node 20+** dan **npm 10+**
- **PostgreSQL 14+** yang bisa diakses. Bisa Supabase (mode Session, port 5432, `sslmode=require`)
  atau PostgreSQL lokal. **Gunakan database terpisah untuk test** — jangan arahkan ke produksi.

## Langkah cepat (clone → jalan)

```bash
# 1) Ambil kode & dependensi
git clone <url-repo> && cd Capstone_Project_A26-CS297
npm install

# 2) Siapkan environment
cp backend/.env.example backend/.env
#   lalu edit backend/.env: isi minimal DATABASE_URL dan JWT_SECRET (lihat tabel di bawah)

# 3) Buat skema
npm run db:migrate

# 4) Isi katalog (17 produk + kategori + 2 akun pemilik/penjaga)
npm run db:seed
#    opsional, data demo historis:
# npm run db:seed:demo

# 5) Jalankan server
npm run dev --workspace backend
#    → http://localhost:4000  (cek: curl http://localhost:4000/health)

# 6) Login pertama
#    pemilik / owner12345   (peran: owner)
#    penjaga / keeper12345  (peran: keeper)
curl -X POST http://localhost:4000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"identifier":"pemilik","password":"owner12345"}'
```

## Test

Test berjalan terhadap **PostgreSQL asli** (bukan in-memory). Sediakan database test kosong:

```bash
# mis. PostgreSQL lokal
createdb warung_test

cd backend
DATABASE_URL="postgresql://<user>@localhost:5432/warung_test?sslmode=disable" \
JWT_SECRET="secret-khusus-test" npm test
```

`npm test` otomatis menjalankan migrasi skema ke database test (idempoten) sebelum test.
Hasil acuan: **131 test lulus** (lihat `docs/FASE-7-SERAH-TERIMA.md`).

### Uji E2E terhadap server yang benar-benar berjalan
`npm test` menjalankan app in-process. Untuk membuktikan alur A→F lewat HTTP ke **server asli**
(spawn `src/server.js` lalu panggil endpoint):

```bash
cd backend
DATABASE_URL="postgresql://<user>@localhost:5432/warung_e2e?sslmode=disable" \
JWT_SECRET="e2e-secret" AI_PROVIDER=mock npm run e2e:smoke
```
(Pastikan DB `warung_e2e` sudah di-migrate + seed. Default port 4055, ubah via `PORT`.)

## Variabel environment (`backend/.env`)

| Variabel | Wajib | Default | Arti |
|---|---|---|---|
| `DATABASE_URL` | **ya** | — | Koneksi Postgres. Supabase: Connection string (URI, Session/5432, `sslmode=require`). Hanya di backend, jangan ke bundel frontend. |
| `JWT_SECRET` | **ya** | — | Rahasia penandatangan token. Acak panjang. Ganti di produksi. |
| `JWT_EXPIRES_IN` | tidak | `12h` | Masa berlaku token (format `jsonwebtoken`, mis. `12h`, `7d`). |
| `BUSINESS_TZ` | tidak | `Asia/Jakarta` | Zona waktu "hari bisnis" (bukan zona server). |
| `PORT` | tidak | `4000` | Port HTTP backend. |
| `CORS_ORIGIN` | tidak | — | Origin frontend yang diizinkan (mis. `http://localhost:5173`). |
| `AI_PROVIDER` | tidak | `mock` | `mock` (lokal, tanpa layanan luar) atau `http` (panggil layanan AI). |
| `AI_MOCK_SCENARIO` | tidak | `review` | Skenario default mock: `review`/`clean`/`fail`/`timeout`/`invalid`/`empty`/… |
| `AI_SERVICE_URL` | bila `http` | — | URL endpoint layanan AI (kontrak multipart, lihat `KONTRAK-AI.md`). |
| `AI_SERVICE_API_KEY` | tidak | — | Bila diisi, dikirim sebagai header `X-API-Key` ke layanan AI. |
| `AI_TIMEOUT_MS` | tidak | `20000` | Batas waktu panggilan AI (ms); lewat → `504 AI_TIMEOUT`. |
| `RECEIPT_AUTO_APPLY` | tidak | `true` | Struk bersih langsung menambah stok (tanpa konfirmasi). |
| `RECEIPT_DUPLICATE_LOOKBACK_DAYS` | tidak | `3` | Jendela deteksi duplikat struk (hari). |
| `RECEIPT_STORAGE` | tidak | `local` | Penyimpanan foto struk: `local` atau `supabase`. |
| `RECEIPT_UPLOAD_DIR` | tidak | `./uploads` | Folder foto struk bila penyimpanan lokal. |
| `VITE_API_BASE_URL` | (frontend) | — | Base URL API untuk frontend. |

## Dokumen penting
- `docs/SERAH-TERIMA-FRONTEND.md` — integrasi frontend (auth, bentuk respons, tabel kode error, wajib-kirim).
- `docs/api-collection.http` — koleksi request A→F siap dijalankan (VS Code REST Client).
- `docs/FASE-7-SERAH-TERIMA.md` — laporan akhir: test lulus, di luar scope, masih terbuka.
- `CATATAN-PERTENTANGAN.md`, `KEPUTUSAN.md` — keputusan & pertentangan.
