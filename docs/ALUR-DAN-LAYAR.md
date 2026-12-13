# Alur Sistem & Daftar Layar

## Aktor
- **Pemilik (owner)** — home `/dashboard`; akses penuh (barang, stok, laporan, akun, persetujuan struk ganda).
- **Penjaga (keeper)** — home `/sales/new`; kasir, pindai struk, lihat barang tanpa harga beli, riwayat miliknya sendiri.

## Alur utama (A–F, dari Project Plan / Rancangan)
- **A · Login & akses** — username/email case-insensitive, pesan sama untuk sandi salah & akun tak dikenal, lock 5×→15 menit, respons memuat `permissions` + `home`; status akun dibaca ulang tiap request.
- **B · Pendaftaran barang** — validasi, normalisasi nama+satuan (duplikat ditolak), `SELL_BELOW_BUY` warning, stok awal lewat `initial_stock` di buku besar, nonaktif (bukan hapus).
- **C · Stok** — status derived (available/low_stock/out_of_stock) dari satu definisi; stok masuk manual (`/stock/in`) & koreksi (`/stock/adjustments`) semua-atau-tidak; buku besar `/stock/movements`.
- **C3–C5 · Pindai struk + AI** — SHA-256 berkas → cek duplikat → AI (di luar transaksi, timeout) → matcher → keputusan `confirmed` (auto) / `needs_review` → koreksi/rematch/confirm/reject; kegagalan AI tidak menyentuh stok + `fallback: manual_stock_in`.
- **D · Penjualan** — preview → buat (1 langkah `confirm_payment` / 2 langkah pending→confirm-payment) → snapshot harga, kembalian, idempotensi, konkurensi aman.
- **E/F · Dashboard & laporan** — satu fungsi hitung; dashboard = laporan untuk tanggal sama; pending/cancelled tidak dihitung tapi muncul di `not_counted`.

## Daftar layar (rute — P = pemilik, J = penjaga)
| Rute | Peran | Catatan |
|---|---|---|
| `/login` | publik | pesan INVALID_CREDENTIALS/ACCOUNT_INACTIVE di atas form; ACCOUNT_LOCKED hitung mundur |
| `/dashboard` | P | ringkasan hari ini, 3 metode bayar, stok menipis/habis, top produk, penjualan/jam, struk menunggu |
| `/sales/new` | P,J | kasir; keranjang, cek stok, bayar |
| `/sales` | P,J | P semua; J hanya miliknya |
| `/products` | P,J | J tanpa harga beli |
| `/products/new`, `/products/:id` | P | form tambah/edit |
| `/stock` | P | daftar stok, urut Habis→Menipis→Tersedia |
| `/stock/in` | P | stok masuk manual (batch) |
| `/stock/adjustments` | P | koreksi in/out dengan catatan |
| `/stock/movements` | P | buku besar |
| `/receipts/scan` | P,J | unggah foto, kompres < 8 MB, indikasi menunggu AI |
| `/receipts/:id` | P,J | pemeriksaan baris, koreksi, confirm/reject |
| `/receipts` | P,J | daftar struk (filter status) |
| `/reports` | P | filter periode, ringkasan, per metode, per produk, per hari, not_counted |
| `/users` | P | kelola akun + LAST_OWNER |

> Catatan: Figma tidak terbaca sebagai teks oleh tooling (lihat CATATAN-PERTENTANGAN P-05). Daftar rute diambil dari instruksi LAYAR FRONTEND. Tata letak mobile-first 360 px; verifikasi visual Figma ditunda ke Fase 7 dan tidak diklaim selesai.
