# KEPUTUSAN.md

Setiap keputusan yang saya ambil sendiri, beserta alasan satu kalimat.
Keputusan tim yang sudah final (RECEIPT_AUTO_APPLY, matcher di backend, UNIT_MISMATCH, lookback 3 hari, tanpa void, harga beli tidak otomatis) dicatat di CATATAN-PERTENTANGAN.md dan di sini hanya sebagai konfirmasi.

## Keputusan tim (final, dirujuk)
- **T-01** `RECEIPT_AUTO_APPLY=true` (alur C5). — struk bersih langsung menambah stok.
- **T-02** Pencocokan nama 100% di backend; `product_id` AI hanya petunjuk dengan `match_confidence >= 0.86`. — mencegah AI menembak salah barang.
- **T-03** Satuan beda → `UNIT_MISMATCH`, penjaga isi jumlah dalam satuan barang; tanpa tabel konversi. — hindari tebakan.
- **T-04** `RECEIPT_DUPLICATE_LOOKBACK_DAYS=3`. — jendela deteksi struk ganda tanpa nomor.
- **T-05** Tanpa void/retur; koreksi lewat `POST /stock/adjustments`. — buku besar append-only.
- **T-06** Harga beli tidak diperbarui otomatis dari struk. — AI hanya baca nama & jumlah.

## Fase 0
- **K-01** Saya TIDAK memegang kredensial DB. Menyediakan `.env.example` dengan `DATABASE_URL` kosong + `db:migrate`/`db:seed` yang membaca env. — sesuai instruksi B1.
- **K-02** Dataset tidak punya `unit`; saat seed `unit` default = `"pcs"` kecuali nama memuat volume kemasan (`1L`→`botol`, `350ml`/`600ml`→`botol`, `saset`→`saset`, `cup`→`cup`). — nama produk dataset sudah memuat jenis kemasan sehingga ini tebakan yang dapat diaudit, bukan halusinasi; akan ditandai di skrip seed.
- **K-03** DB pengembangan: instruksi meminta schema pengembangan terpisah bila belum ada. Rencana: jalankan di **schema default (`public`) pada project Supabase pengembangan** yang disediakan, karena trigger & RLS dirancang untuk `public`. Bila Anda menyediakan database dev terpisah, tidak ada perubahan kode. — **belum final sampai `DATABASE_URL` dev diberikan**; bila ternyata hanya ada satu project, saya akan tanyakan lagi sebelum migrasi ditulis ke DB.
- **K-04** `category_id` dan `category_name` pada body product: `category_id` menang bila keduanya dikirim. — API.md tidak menyatakan prioritas secara eksplisit.
- **K-05** Port & origin default: `PORT=4000`, `CORS_ORIGIN=http://localhost:5173`, `VITE_API_BASE_URL=http://localhost:4000/api/v1`. — nilai lazim untuk Vite + Express.
- **K-06** Rupiah & jumlah disimpan `integer`; seluruh konversi tipe dilakukan di batas API (parse + validasi integer), tidak ada float di DB/backend/frontend. — aturan mutlak #2.
- **K-07** `BUSINESS_TZ` dibaca dari env, default `Asia/Jakarta`, dan dihitung via `AT TIME ZONE` di SQL agar konsisten server & DB. — aturan #7.
- **K-08** Migrasi SQL mentah berurutan di `db/migrations/` dengan tabel penanda `schema_migrations` (`filename`, `applied_at`) supaya `db:migrate` idempoten. — tanpa ORM.
- **K-09** Seed membaca berkas dataset dari folder `db/datasets/` yang saya commit ulang isinya (master products + transactions) guna build offline; sumber asli tetap direferensikan. — agar `npm run db:seed` tidak butuh internet.
- **K-10** Data uji matcher (varian angka, "1.000", UNIT_MISMATCH) dibuat sintetis dan ditandai `// FIXTURE UJI` — tidak berasal dari dataset, tidak dipakai di seed produksi.
- **K-11** Dataset transaksi dibangkitkan terpisah dari stok, sehingga total penjualan historis melebihi `initial_stock`. Karena aturan #4 (stok tak negatif) menang, seed mencatat satu `initial_stock` = `initial_stock` dataset + total unit terjual di histori, sehingga saldo akhir setelah seluruh penjualan historic = `initial_stock` dataset dan ledger tidak pernah negatif. Terbukti: stok akhir 17 produk di DB = persis `initial_stock` dataset (100, 48, 40, …).
- **K-12** DB pengembangan lokal `warung_dev` (PostgreSQL 18 asli) dipakai untuk memverifikasi Fase 1 karena `DATABASE_URL` Supabase belum diisi. Test memakai DB terpisah `warung_test` agar data demo tidak terhapus. Mengganti ke Supabase dev cukup mengubah `DATABASE_URL`.
- **K-13** `master_products` CSV = **17 baris data** (saya salah hitung 18 di draf pertama & sudah dikoreksi dengan `awk 'NR>1' | wc -l` = 17; `grep -c` INSERT produk di seed SQL juga 17).
- **K-14** `multer` dinaikkan ke 2.x (API sama) karena 1.x punya kerentanan yang dipublikasikan; hal ini tidak mengubah kontrak. Sisa temuan `npm audit` berasal dari dependensi transitif (mis. `node-tar` di jalur bcrypt/prebuild), bukan kode aplikasi.
