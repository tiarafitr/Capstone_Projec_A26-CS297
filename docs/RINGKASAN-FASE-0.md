# Ringkasan Fase 0 — Pemahaman

## Alur (10 baris)
1. React+Vite → Express `/api/v1` → Supabase Postgres via `pg` (pool + transaksi eksplisit); tanpa supabase-js.
2. Auth sendiri (bcrypt+JWT): login username/email case-insensitive, pesan seragam, lock 5×/15 mnt, status akun dibaca ulang tiap request.
3. Respons login memuat `permissions` + `home`; frontend membangun menu & guard dari situ (bukan role hardcode).
4. Stok HANYA berubah lewat `stock_movements`; trigger mengisi `stock_before/after` + saldo; tulis `products.stock` langsung ditolak.
5. Stok tak pernah negatif (`CHECK stock >= 0` + trigger), buku besar append-only; koreksi = baris baru.
6. Penjualan & stok masuk atomik: satu transaksi, kunci baris berurutan (anti-deadlock), cek ulang stok, catat, tandai selesai.
7. Idempotensi: `Idempotency-Key` (sales), `request_id` (stock in/adjust), `confirm`/`confirm-payment`/`confirm` struk aman diulang.
8. "Hari ini" = `Asia/Jakarta` (`business_date`), bukan zona server.
9. AI pembaca struk: SHA-256 → cek duplikat → AI di luar transaksi + timeout → matcher di backend → confirmed/needs_review; gagal AI tidak pernah mengubah stok dan memuat `fallback: manual_stock_in`.
10. Dashboard & laporan memakai SATU fungsi hitung; pending/cancelled tidak dihitung tapi muncul di `not_counted`.

## Hasil Fase 0
- `docs/LAPORAN-DATASET.md` — isi repo dataset apa adanya (8 berkas, 18 produk, 500 transaksi, contoh nama).
- `docs/ALUR-DAN-LAYAR.md` — alur & 15 rute layar (P/J).
- `CATATAN-PERTENTANGAN.md` — 7 catatan (P-01..P-07).
- `KEPUTUSAN.md` — keputusan tim + keputusan sendiri K-01..K-10.

## Pertanyaan pemblokir yang tersisa
- **Tidak ada** untuk menulis kode Fase 0.
- **Satu ketergantungan eksekusi** (bukan pertanyaan desain): `DATABASE_URL` pengembangan belum terisi → Fase 1 dapat ditulis, tetapi **eksekusi migrasi & bukti DoD menunggu** kredensial dev. Saya tidak akan mengaku migrasi jalan tanpa output.
