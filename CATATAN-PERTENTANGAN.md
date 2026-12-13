# CATATAN-PERTENTANGAN.md

Hierarki sumber kebenaran: **dokumen > Figma > seleraku > dataset**.
Aturan bisnis / bentuk respons yang bertentangan → berhenti & tanya.
Berikut semua pertentangan yang ditemukan. Kolom "Tindakan" = apa yang dilakukan.

## P-01 · Alur C5 vs Project Plan (struk bersih langsung menambah stok)
- **Bertentangan:** RANCANGAN-BACKEND §4 memakai `RECEIPT_AUTO_APPLY=true` (struk bersih langsung menambah stok, alur use case C5). Project Plan menyebut "tidak ada stok berubah sebelum konfirmasi".
- **Tindakan (keputusan tim #1, FINAL):** `RECEIPT_AUTO_APPLY=true`, ikut C5. Tidak diminta konfirmasi lagi.
- **Dampak uji:** struk "clean" → `status=confirmed`, `auto_applied=true`; struk bermasalah → `needs_review`, stok tidak berubah sampai `POST /receipts/:id/confirm`.

## P-02 · Dataset mengisi `current_stock` langsung
- **Bertentangan:** dataset & `seed_*.sql` menulis `current_stock` langsung, sedangkan aturan #3 melarang `UPDATE products SET stock`.
- **Tindakan:** dokumen menang. Seed memetakan `initial_stock` → baris `stock_movements` reason `initial_stock`; `products.stock` diisi hanya oleh trigger.

## P-03 · Dataset memakai float rupiah
- **Bertentangan:** `test_scenario_error.csv` memuat `Unit_Price = 17500.0` (float), sedangkan aturan #2 mewajibkan integer.
- **Tindakan:** dokumen menang; seluruh hargia integer. Berkas error CSV tidak dipakai sebagai seed.

## P-04 · Dataset tanpa `unit` / tanpa struk
- **Bertentangan/kosong:** dataset tidak punya kolom satuan, struk, nomor struk, varian angka, atau "2 DUS".
- **Tindakan (diperbarui di Fase 1b, keputusan 1b-E):** satuan diambil **apa adanya** dari daftar resmi tim (17 kode). Tidak lagi ditebak dari nama. Skenario matcher & UNIT_MISMATCH memakai **fixture sintetis yang ditandai**.

## P-08 · `seed_warung_bang_jack.sql` repo dataset TIDAK DIPAKAI (1b-F)
- **Bertentangan:** `seed_warung_bang_jack.sql` mendefinisikan `products(product_code, product_name, category, purchase_price, selling_price, current_stock, min_stock)` dan satu tabel `transactions` denormalisasi (kategori sebagai teks, `current_stock` ditulis langsung) — persis melanggar aturan "stok hanya lewat buku besar" dan model kategori ternormalisasi kita.
- **Tindakan:** SQL tersebut **tidak dipakai sebagai sumber** apa pun. Hanya CSV (`master_products`, `cleaned_transactions`) yang diambil, dan seed ditulis sendiri sesuai skema 001/002/003.

## P-09 · Dataset tidak memuat data struk sama sekali (bahan Fase 5)
- **Kekurangan bahan:** dataset tidak punya foto nota, nama pemasok, nomor struk, tanggal struk, maupun nama barang versi struk untuk `product_aliases`.
- **Tindakan & keterbukaan:** Fase 5 akan **sepenuhnya bergantung pada `AI_PROVIDER=mock`** untuk struktur data AI. Ini dinyatakan terbuka di laporan Fase 5, bukan ditutupi. Alur HTTP ke layanan AI sungguhan tetap diuji dengan RESPONS TIRUAN yang berbentuk sama; tidak ada klaim bahwa dataset menyediakan data struk nyata.

## P-10 · Format identitas dataset ≠ generator kita (1b-G)
- **Bertentangan:** kode dataset `BRG-001` (3 digit; 005–006 hilang) vs generator kita `BRG-0017` (4 digit berurutan); `TRX-202611-001` (per bulan) vs `TRX-20261116-0001` (per hari).
- **Tindakan:** kode dataset dipertahankan apa adanya sebagai `products.code`; penomoran barang baru mulai `BRG-0020` (sequence). `sale_number` demo memakai format kita via `sale_counters`; nomor asal dataset disimpan di `sales.source_reference`. Format `sale_number` kita **tidak diubah**.

## P-05 · Figma tidak terbaca sebagai teks
- **Keadaan:** `https://www.figma.com/proto/kn1sSAIYIfNXrlL1q3tts4/...` adalah prototipe interaktif; tidak bisa dibaca sebagai teks oleh tooling saya (butuh JS/auth). Kosong saat di-fetch.
- **Tindakan:** daftar layar diambil dari **daftar LAYAR FRONTEND pada instruksi** (yang tegas menyebut setiap rute). Tata letak mengikuti prinsip mobile-first; verifikasi visual terhadap Figma **belum dilakukan** dan akan dicatat di Fase 7. Tidak ada klaim bahwa tampilan = Figma sampai dicek manual.
- **Status (diperbarui 1b-D / perubahan scope):** **DITUTUP** — alasan "di luar scope backend". Pekerjaan berhenti di backend; frontend dikerjakan tim lain (lihat KEPUTUSAN K-41).

## P-06 · "93 test"
- **Bertentangan:** RANCANGAN-BACKEND §6 menyebut "93 test otomatis".
- **Tindakan:** itu target cakupan, bukan baseline. Saya bangun dari nol dan laporkan jumlah yang benar-benar lulus dengan output terpasang. Angka dokumen tidak pernah disebut sebagai hasil eksekusi.

## P-07 · `SELL_BELOW_BUY` tetap tersimpan + peringatan
- **Catatan (bukan pertentangan):** API.md `POST /products` mengembalikan `meta.warnings` berisi `SELL_BELOW_BUY` saat harga jual < harga beli. RANCANGAN-BACKEND §3B menyebut "tetap tersimpan tetapi mengembalikan peringatan". Konsisten → diterapkan sebagai warning, bukan penolakan.

## P-08 · Jalur http AI sempat mengirim JSON + base64 (DIPERBAIKI, 5a-1)
- **Alasan teknis kenapa base64 sempat dipilih:** pilihan cepat saat implementasi agar tidak perlu menyusun multipart manual di Node; jaminan `fetch`+`FormData` belum dipakai sehingga base64 dalam JSON terasa "lebih sederhana" untuk server tiruan. Ini keliru: KONTRAK-AI.md §Request mewajibkan `multipart/form-data` dengan field **`image`** (berkas) dan **`catalog`** (JSON string barang aktif + aliases), serta header **`X-API-Key`** (bukan `Authorization: Bearer`).
- **Dampak bila dibiarkan:** layanan AE dibangun terhadap bentuk multipart; menerima JSON `image_base64` akan ditolak saat integrasi nyata, dan gejalanya menyesatkan ("AI rusak").
- **Tindakan:** `aiClient` (lib/ai.js) kini memakai `FormData` → multipart dengan field `image` + `catalog` (17 barang aktif: id/code/name/unit/aliases), `X-API-Key` hanya bila `AI_SERVICE_API_KEY` terisi. Uji server tiruan meng-ASSERT isi permintaan (content-type multipart, byte gambar, catalog JSON 17 barang & kunci, ada/tidaknya X-API-Key), bukan sekadar status 200.
- **Catatan agar tidak terulang:** respons AI yang divalidasi tetap JSON (kontrak respons), tetapi **request** wajib multipart. Jangan menaruh gambar di body JSON.
