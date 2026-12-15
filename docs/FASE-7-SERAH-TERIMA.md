# Fase 7-baru — Serah Terima Backend: laporan akhir

## Jumlah test yang benar-benar lulus
- **131 test lulus**, 9 berkas (`npm test` pada clone baru mengikuti README saja).
- Diverifikasi pada **clone baru** (`git clone` ke `/tmp`, `npm install`, `npm run db:migrate`, `npm run db:seed`, `npm test` terhadap DB kosong → globalSetup auto-migrate). Output: `Test Files 9 passed, Tests 131 passed`.
- **E2E terhadap server asli** (`npm run e2e:smoke`, spawn `src/server.js`, alur A→F lewat HTTP): **E2E LULUS** pada clone baru juga.

## Deliverable
- **Koleksi request** `docs/api-collection.http` — satu request per endpoint API.md, urut **A→F**, dengan contoh body + respons sukses, **dan** contoh respons gagal untuk: `401 TOKEN_EXPIRED`/`INVALID_TOKEN`, `403 FORBIDDEN`, `422 INSUFFICIENT_STOCK`, `422 PAYMENT_INSUFFICIENT`, `409 DUPLICATE_RECEIPT`, serta kelompok kegagalan AI (`AI_EXTRACTION_FAILED`, `AI_TIMEOUT`, `AI_UNAVAILABLE`, `AI_INVALID_RESPONSE`, `NO_ITEMS_DETECTED`) beserta `details.fallback`.
- **`docs/SERAH-TERIMA-FRONTEND.md`** — base URL, auth, bentuk `{ data, meta }` & `{ error }`, tabel kode error → arti → tindakan, catatan `buy_price`/`gross_profit` tak dikirim ke penjaga, daftar wajib-kirim (`Idempotency-Key` pada `POST /sales`, `request_id` pada `/stock/in` & `/stock/adjustments`, `acknowledge_duplicate` hanya pemilik).
- **README** — clone → `.env` → migrate → seed → run → test, plus tabel seluruh variabel env + artinya.
- **Kode 401 lengkap** — `UNAUTHENTICATED` (tanpa header), `INVALID_TOKEN` (rusak), `TOKEN_EXPIRED` (kedaluwarsa); `UNAUTHORIZED` tidak ada lagi di kode. Diuji ketiganya.

## Di LUAR SCOPE (tidak dikerjakan di fase ini)
- **Frontend** (React/Vite, layar, komponen) — dikerjakan tim frontend. Fase 7 lama (frontend) dihapus.
- Panduan Figma/ekspor PNG layar (P-05 ditutup "di luar scope backend").
- Deploy/infra produksi.

## Masih TERBUKA
- **1b-C — verifikasi di Supabase.** Saat ini seluruh uji jalan di PostgreSQL **lokal**. Penghalang nyata untuk serah terima: butuh `backend/.env` (kredensial Supabase) dari Anda untuk membuktikan migrate/seed/test/e2e di Supabase. **Belum dilakukan** karena kredensial belum diterima.
