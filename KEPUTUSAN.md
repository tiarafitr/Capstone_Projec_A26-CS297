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
- **K-02** ~~(digantikan K-15)~~ Dataset tidak punya `unit`; awalnya saya tebak dari nama. **Sekarang memakai daftar satuan resmi tim apa adanya (1b-E).**
- **K-03** DB pengembangan: instruksi meminta schema pengembangan terpisah bila belum ada. Rencana: jalankan di **schema default (`public`) pada project Supabase pengembangan** yang disediakan, karena trigger & RLS dirancang untuk `public`. Bila Anda menyediakan database dev terpisah, tidak ada perubahan kode. — **belum final sampai `DATABASE_URL` dev diberikan**; bila ternyata hanya ada satu project, saya akan tanyakan lagi sebelum migrasi ditulis ke DB.
- **K-04** `category_id` dan `category_name` pada body product: `category_id` menang bila keduanya dikirim. — API.md tidak menyatakan prioritas secara eksplisit.
- **K-05** Port & origin default: `PORT=4000`, `CORS_ORIGIN=http://localhost:5173`, `VITE_API_BASE_URL=http://localhost:4000/api/v1`. — nilai lazim untuk Vite + Express.
- **K-06** Rupiah & jumlah disimpan `integer`; seluruh konversi tipe dilakukan di batas API (parse + validasi integer), tidak ada float di DB/backend/frontend. — aturan mutlak #2.
- **K-07** `BUSINESS_TZ` dibaca dari env, default `Asia/Jakarta`, dan dihitung via `AT TIME ZONE` di SQL agar konsisten server & DB. — aturan #7.
- **K-08** Migrasi SQL mentah berurutan di `db/migrations/` dengan tabel penanda `schema_migrations` (`filename`, `applied_at`) supaya `db:migrate` idempoten. — tanpa ORM.
- **K-09** Seed membaca berkas dataset dari folder `db/datasets/` yang saya commit ulang isinya (master products + transactions) guna build offline; sumber asli tetap direferensikan. — agar `npm run db:seed` tidak butuh internet.
- **K-10** Data uji matcher (varian angka, "1.000", UNIT_MISMATCH) dibuat sintetis dan ditandai `// FIXTURE UJI` — tidak berasal dari dataset, tidak dipakai di seed produksi.
- **K-11 (diperjelas di Fase 1b, 1b-B)** Dataset transaksi dibangkitkan terpisah dari stok, sehingga 6 produk terjualnya melebihi stok dataset. Karena aturan #4 (stok tak negatif) menang, model ledger demo yang benar adalah: **ledger_awal = stok_dataset + terjual**, lalu **500 penjualan direplay sebagai movement `sale` (out)**. Maka **saldo_akhir = (stok_dataset + terjual) − terjual = stok_dataset** untuk tiap produk, dan tidak ada stok negatif.
  - Laporan Fase 1 sebelumnya menulis "saldo akhir = initial_stock dataset" sebagai hasil akhir, yang BENAR angkanya tetapi **menghilangkan langkah** bahwa sale tercatat sebagai out. Kekeliruan penyajian ini dikoreksi; bukti tabel 17 baris ada di `docs/FASE-1B.md`.
  - Implementasi: `initial_stock` katalog = stok dataset (reason `initial_stock`); `db:seed:demo` menambah satu batch `purchase_manual` = total terjual per produk, lalu replay 500 `sale`. Jumlah movement demo = 17 initial + 17 purchase_manual + 500 sale = 534.
  - `min_stock` **TIDAK** dinaikkan; tetap 25% stok dataset.
  - `sale_items` menyimpan snapshot `unit_price` & `unit_cost`; `business_date` memakai tanggal bisnis Asia/Jakarta (2026-11-01..11).
- **K-12** DB pengembangan lokal `warung_dev` (PostgreSQL 18 asli) dipakai untuk memverifikasi Fase 1 karena `DATABASE_URL` Supabase belum diisi. Test memakai DB terpisah `warung_test` agar data demo tidak terhapus. Mengganti ke Supabase dev cukup mengubah `DATABASE_URL`.
- **K-13** `master_products` CSV = **17 baris data** (saya salah hitung 18 di draf pertama & sudah dikoreksi dengan `awk 'NR>1' | wc -l` = 17; `grep -c` INSERT produk di seed SQL juga 17).
- **K-14** `multer` dinaikkan ke 2.x (API sama) karena 1.x punya kerentanan yang dipublikasikan; hal ini tidak mengubah kontrak. Sisa temuan `npm audit` berasal dari dependensi transitif (mis. `node-tar` di jalur bcrypt/prebuild), bukan kode aplikasi.

## Fase 1b
- **K-15 (1b-E)** Satuan produk diambil **apa adanya** dari daftar resmi tim (17 kode, `kg/botol/bungkus/sachet/cup`). Tidak ditebak. `seed.js` menolak jalan bila ada kode tanpa satuan di daftar.
- **K-16 (1b-A)** Seed dipisah: `db:seed` = 17 produk + kategori + 2 akun saja; `db:seed:demo` = 500 transaksi historis; `db:seed:demo` menolak jalan bila katalog kosong. Test berjalan di DB yang hanya di-migrate atau di-seed katalog, tidak pernah pada data demo.
- **K-17 (1b-G)** Kode dataset dipertahankan apa adanya (`products.code`). Barang baru memakai sequence `product_code_seq` mulai `BRG-0020` (`next_product_code()`). Nomor transaksi demo pakai format kita `TRX-<YYYYMMDD>-<4 digit>`; nomor asal dataset disimpan di `sales.source_reference` (migrasi `002_sale_source_meta.sql`). Format `sale_number` tidak diubah.
- **K-18 (1b-H)** Dataset = 1 transaksi = 1 produk, tanpa `amount_paid/change_amount/status/cashier_id`. Seed demo: `status=completed`, kasir = akun pemilik, tunai/qris/dana dianggap uang pas (`amount_paid=total`, `change_amount=0`) — memenuhi `sales_completed_ck`. Keranjang multi-barang **bukan** dari dataset; fixture buatan sendiri ada di `test/helpers/fixtures.js` (`MULTI_ITEM_CART`, 4 barang) untuk uji Fase 4.
- **K-20 (Fase 2)** Pencatatan percobaan login gagal (`failed_login_count`, `locked_until`) dilakukan **di luar** `withTransaction` (autocommit). Alasan: `withTransaction` melakukan ROLLBACK saat handler men-throw, sehingga counter kegagalan & lock tidak pernah tersimpan (bug ditemukan oleh uji, sudah diperbaiki). Perubahan ganti-sandi tetap dalam transaksi (rollback bila sandi lama salah, memang diinginkan).

## Fase 2 (auth)
- **K-21** Pesan `INVALID_CREDENTIALS` identik untuk akun tak dikenal & sandi salah; akun tak dikenal tetap membandingkan hash dummy agar waktu respons serupa (anti-enumerasi).
- **K-22** `ACCOUNT_INACTIVE` hanya terungkap **setelah** sandi benar, agar status akun tidak bocor ke penebak.
- **K-23 (DIKOREKSI di 2a-1)** Lock memakai **`429`** dengan `details.retry_after_seconds` sesuai API.md (baris 429: `ACCOUNT_LOCKED`/`TOO_MANY_REQUESTS`). Sebelumnya saya memakai 423 — itu pelanggaran kontrak dan sudah diperbaiki. Uji meng-assert status 429 eksplisit.
- **K-25 (2a-2)** `ACCOUNT_INACTIVE` punya dua status sesuai API.md: **403 saat login** (kredensial benar, akun nonaktif) dan **401 untuk token yang sudah ada** milik akun nonaktif (kelompok UNAUTHENTICATED/INVALID_TOKEN/TOKEN_EXPIRED → "sesi habis, ke /login"). Middleware memakai 401; login memakai 403. Uji meng-assert keduanya.
- **K-24** `GET /auth/me` & setiap request ber-autentikasi membaca ulang `is_active`/`role` dari DB (bukan hanya token), sehingga penonaktifan berlaku seketika.

- **K-19 (1b-I)** `test_scenario_error.csv` dipakai sebagai sumber kasus uji; `validateTransaction.js` menolak Quantity −3/0 (`INVALID_QUANTITY`), Transaction_ID duplikat (`DUPLICATE_TRANSACTION_ID`), Unit_Price kosong/float `17500.0` (`INVALID_PRICE`), Payment_Method asing (`INVALID_PAYMENT_METHOD`). Bukti: `test/1b-validation.test.js` (**9 lulus**).

## Fase 3 (barang, kategori, stok)
- **K-26** `normalizeName` di JS dibuat **identik** dengan `normalize_name_key()` di DB (pola ASCII `[^a-z0-9]+`), agar pesan "duplikat" di aplikasi konsisten dengan unique index `(name_key, unit_key)`. Terbukti lewat uji banding JS vs SQL.
- **K-27 (DIKOREKSI 3a-2)** Duplikat & kode bentrok dibedakan: `DUPLICATE_PRODUCT` (dengan `details.existing`) vs `DUPLICATE_CODE`. Unique violation ditangani **SAVEPOINT** di dalam transaksi (ROLLBACK TO SAVEPOINT lalu RELEASE); transaksi tidak ditinggalkan. Hanya **pembacaan** `existing` (read-only) yang memakai pool. INSERT produk + movement `initial_stock` tetap satu transaksi = atomik (3a-2a).
- **K-28** Filter `buy_price`: penjaga **tidak pernah** menerima `buy_price` di respons produk (termasuk `GET /products/:id`).
- **K-29** `DELETE /products/:id` = nonaktifkan (`is_active=false`), idempoten; riwayat `stock_movements` utuh.
- **K-30** `POST /stock/in` idempotensi lewat `request_id` (dicek di awal transaksi: bila ada movement dengan request_id itu → kembalikan batch lama, `replayed=true`, tanpa menambah stok). Satu movement per produk per batch (`batch_id` acak, `unique(batch_id, product_id)`), kuantitas baris produk sama digabung.
- **K-31 (DIKOREKSI 3a-1)** `PATCH /products` dengan `stock` → `400 VALIDATION_ERROR` dengan `details:[{in:'body',field:'stock',message}]` (kontrak API.md; frontend memakai `details[]` untuk error per-field). Respons tidak memakai kode karangan. Trigger DB `STOCK_DIRECT_WRITE_FORBIDDEN` tetap sebagai pengaman lapis database.
- **K-32** `GET /stock` urutan status dipaksakan di SQL (`CASE` Habis/Menipis/Tersedia) lalu `name_key`, agar stabil & deterministik.

## Fase 4 (penjualan)
- **K-33** Preview menghitung dari harga saat ini TANPA menyimpan; `total_amount` hanya menjumlah baris yang tidak bermasalah. Pending TETAP divalidasi stok saat dibuat (agar pending tidak menjanjikan barang yang tak ada) dan divalidasi ulang saat `confirm-payment`.
- **K-34** Snapshot harga: `unit_price` & `unit_cost` disalin ke `sale_items`; laporan historis tidak terpengaruh perubahan harga produk.
- **K-35** `gross_profit` = `total_amount - total_cost`, DIHITUNG saat serialisasi dan HANYA disertakan untuk `role=owner` (kunci tidak ada sama sekali untuk penjaga).
- **K-36** Idempotency lewat `Idempotency-Key` (fallback `idempotency_key` di body). Cek kunci di awal + tangkap `sales_idempotency_uq` (balapan) → ambil milik pemenang, `replayed:true`.
- **K-37** `sale_number` dibuat dari `sale_counters` (UPSERT `ON CONFLICT (business_date)` → `last_seq+1`), format `TRX-YYYYMMDD-NNNN`. Zona bisnis Asia/Jakarta lewat `BUSINESS_TZ`.
- **K-38** Konkurensi: baris produk dikunci `FOR UPDATE ... ORDER BY id` (urutan tetap) → bebas deadlock; stok tak pernah negatif (trigger + `INSUFFICIENT_STOCK`).
- **K-39** Penjaga membuka penjualan milik orang lain via id → **404** (bukan 403), agar keberadaan transaksi orang lain tidak bocor.
- **K-40** `business_date` (DATE) dinormalkan ke `YYYY-MM-DD` dari komponen tanggal LOKAL (bukan `toISOString()` yang menggeser zona).

## PERUBAHAN SCOPE (mulai Fase 5)
- **K-41** Pekerjaan berhenti di **BACKEND**. Frontend dikerjakan tim lain.
  - **Fase 7 (frontend) DIHAPUS** dari rencana. Tidak membuat komponen/halaman/proyek Vite apa pun.
  - **1b-D** (ekspor PNG Figma) **DITUTUP**, bukan lagi penghalang. **P-05 ditutup** dengan alasan "di luar scope backend".
  - Baris checklist penerimaan menyangkut **layar, 360 px, dan console.error** **DICABUT**; dilaporkan sebagai **di luar scope**, bukan lulus/gagal.
  - **CORS_ORIGIN tetap** ada dan harus benar (frontend tim lain memanggil API ini).
  - Sisa rencana: Fase 5 → Fase 6 → **Fase 7-baru (serah terima backend)**.
- **K-42** `buy_price` & `gross_profit` tetap tidak dikirim ke penjaga; kontrak `{ data, meta }` / `{ error }` tetap. Tim frontend akan mengandalkan `Idempotency-Key` (sales) dan `request_id` (stock/in) — didokumentasikan di `docs/SERAH-TERIMA-FRONTEND.md` pada Fase 7-baru.

## Fase 5 (pindai struk + AI)
- **K-43** AI_PROVIDER=mock dikerjakan penuh; jalur http dibuat & diuji terhadap **server HTTP tiruan** (bukan layanan AE). Tidak mengklaim jalur http "berhasil" tanpa dijalankan.
- **K-44** SHA-256 dihitung SEBELUM AI; duplikat berkas pada scan hidup → 409, AI tidak dipanggil (dibuktikan via `aiStats.callCount`).
- **K-45** AI dipanggil DI LUAR transaksi DB dengan `AI_TIMEOUT_MS`. Kegagalan: 504 AI_TIMEOUT, 502 AI_UNAVAILABLE, 502 AI_INVALID_RESPONSE, 422 AI_EXTRACTION_FAILED, 422 NO_ITEMS_DETECTED — semua `details.fallback="manual_stock_in"` + `details.scan_id`, scan `failed`, stok tak berubah.
- **K-46** `aiResponseSchema` mengabaikan field tak dikenal, menolak hanya bila field wajib salah tipe/tiada.
- **K-47** matcher: persis→alias→ai_hint(≥0.86)→similarity; auto hanya bila ≥0.86 DAN unggul ≥0.1 (MARGIN). "1.000" = QUANTITY_INVALID. Issues §3C: NO_MATCH, AMBIGUOUS_MATCH, QUANTITY_INVALID, UNIT_MISMATCH, PRODUCT_INACTIVE.
- **K-48** Alias dipelajari saat confirm (raw_name→product_id di `product_aliases`); pindai berikutnya match_method='alias'. UNIT_MISMATCH tetap dilaporkan bila satuan struk beda (data nyata), tanpa menghalangi pemetaan alamat alias.
- **K-49** Duplikat isi (content_fingerprint) ditahan di needs_review; penjaga approve → 403; pemilik perlu acknowledge_duplicate:true.
- **K-50** `ai_raw` & `ai_duration_ms` selalu tersimpan; untuk timeout/unavailable `ai_raw` boleh null (AI tak menjawab) tapi `ai_duration_ms` tetap ada.

## Fase 5a (perbaikan + klarifikasi)
- **K-51 (5a-1)** Jalur http AI memakai `multipart/form-data` field `image` (berkas) + `catalog` (JSON string barang aktif: id/code/name/unit/aliases), header `X-API-Key` hanya bila `AI_SERVICE_API_KEY` terisi. Uji meng-assert isi permintaan terhadap server tiruan. Alasan base64 sempat dipilih dicatat di CATATAN P-08.
- **K-52 (5a-2)** `quality.is_blurry`/`is_cropped` true → `needs_review` + `auto_applied:false` meski semua matched & tak diduga ganda; flag masuk `quality_flags` di respons.
- **K-53 (5a-3)** `NAME_UNREADABLE`/`QUANTITY_UNREADABLE` saat AI kirim null (jangan ditebak); `raw_name:null` sah (bukan invalid response), tipe salah tetap invalid. `UNIT_MISMATCH` (mis. DUS vs botol) → produk terpetakan tapi quantity TIDAK dikonversi otomatis.

## Fase 6 (dashboard & laporan)
- **K-54** Satu fungsi hitung computeSalesReport(from,to) dipakai dashboard & laporan -> angka identik (diuji).
- **K-55** Hanya completed, menurut business_date (Asia/Jakarta). gross_profit dari snapshot sale_items. Pending/cancelled tak dihitung, muncul di not_counted; cancelled tak mengurangi stok.
- **K-56** payment_methods/by_payment_method selalu cash/qris/dana walau 0. top_products.has_data=false bila kosong.
- **K-57** /reports maks 366 hari inklusif; format salah -> 400 VALIDATION_ERROR; penjaga -> 403.
- **K-58** Dashboard penjaga tanpa gross_profit & tanpa data kasir lain (diuji lewat string output).

## Fase 6a (perbaikan + penguatan uji)
- **K-59 (6a-1)** API.md §F memakai SATU kode untuk ketiga kasus periode -> 400 INVALID_PERIOD (format salah, from>to, >366 hari). Sebelumnya keliru 400 VALIDATION_ERROR / 422 INVALID_PERIOD; 422 INVALID_PERIOD tidak ada di tabel 422 API.md. Usulan alternatif (format salah = VALIDATION_ERROR) TIDAK diterapkan sepihak.
- **K-60 (6a-2)** Uji "penjaga tanpa gross_profit/buy_price/data kasir lain" memakai penelusuran rekursif kunci pada JSON, bukan cek string.

## Fase 7-baru (serah terima backend)
- **K-61** Koleksi request docs/api-collection.http (A->F, sukses+gagal) adalah deliverable utama; didampingi SERAH-TERIMA-FRONTEND.md & README runnable.
- **K-62** Token kedaluwarsa vs rusak kini kode berbeda: 401 TOKEN_EXPIRED vs 401 INVALID_TOKEN (sebelumnya semua UNAUTHORIZED). Sesuai kelompok sesi-habis API.md (rujukan K-25).
- **K-63** npm test auto-migrate skema ke DB test (vitest globalSetup) agar clone->test tanpa langkah manual; README hasil acuan 131 lulus.
- **K-64** e2e:smoke menjalankan server asli (spawn server.js) dan alur A->F lewat HTTP untuk membuktikan dari sisi klien.
- **K-65 (TERBUKA)** 1b-C verifikasi Supabase belum dilakukan; butuh backend/.env. Semua uji masih di PostgreSQL lokal.

## Fase 7a (klarifikasi 401)
- **K-66 (7a-1)** Tiga kode 401 sesuai API.md: UNAUTHENTICATED (tanpa header Authorization), INVALID_TOKEN (token rusak), TOKEN_EXPIRED (kedaluwarsa). Kode UNAUTHORIZED sudah dihapus dari seluruh kode. Diuji ketiganya.

## Fase 1b-C (verifikasi Supabase) — TERBLOKIR
- **Status: belum bisa dijalankan.** backend/.env TIDAK ADA di mesin ini (hanya backend/.env.example yang ter-commit). Sesuai aturan, nilai tidak diminta lewat chat.
- **Alat siap:** scripts/supabase-verify.js (npm run supabase:verify) — membaca backend/.env, MENOLAK port 6543 (Transaction pooler) dengan exit 2, TIDAK menjalankan npm test/globalSetup terhadap Supabase, tidak pernah mencetak DATABASE_URL/JWT_SECRET. Menjalankan db:migrate -> db:seed -> cek v_stock_mismatch & RLS (pg_class/pg_policies) -> e2e:smoke. Diuji pada Postgres lokal (dry + penuh): migrate LOLOS, seed 17 produk/4 kategori/2 akun, v_stock_mismatch 0, RLS aktif tanpa policy (kecuali schema_migrations = tabel bookkeeping kami), e2e LULUS.
- **Begitu backend/.env muncul:** jalankan npm run supabase:verify, lalu laporkan 6 butir (version, migrate, seed, e2e, perbedaan perilaku, mode koneksi).
