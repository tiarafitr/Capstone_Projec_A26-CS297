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
- **Bertentangan/kosong:** dataset tidak punya satuan, struk, nomor struk, varian angka, atau "2 DUS".
- **Tindakan:** `unit` diisi saat seed (lihat KEPUTUSAN.md K-02). Skenario matcher & UNIT_MISMATCH memakai **fixture sintetis yang ditandai**.

## P-05 · Figma tidak terbaca sebagai teks
- **Keadaan:** `https://www.figma.com/proto/kn1sSAIYIfNXrlL1q3tts4/...` adalah prototipe interaktif; tidak bisa dibaca sebagai teks oleh tooling saya (butuh JS/auth). Kosong saat di-fetch.
- **Tindakan:** daftar layar diambil dari **daftar LAYAR FRONTEND pada instruksi** (yang tegas menyebut setiap rute). Tata letak mengikuti prinsip mobile-first; verifikasi visual terhadap Figma **belum dilakukan** dan akan dicatat di Fase 7. Tidak ada klaim bahwa tampilan = Figma sampai dicek manual.
- **Status:** TIDAK memblokir (instruksi menyebut daftar layar eksplisit). Mohon kirim ekspor PNG/PDF bila ingin verifikasi visual.

## P-06 · "93 test"
- **Bertentangan:** RANCANGAN-BACKEND §6 menyebut "93 test otomatis".
- **Tindakan:** itu target cakupan, bukan baseline. Saya bangun dari nol dan laporkan jumlah yang benar-benar lulus dengan output terpasang. Angka dokumen tidak pernah disebut sebagai hasil eksekusi.

## P-07 · `SELL_BELOW_BUY` tetap tersimpan + peringatan
- **Catatan (bukan pertentangan):** API.md `POST /products` mengembalikan `meta.warnings` berisi `SELL_BELOW_BUY` saat harga jual < harga beli. RANCANGAN-BACKEND §3B menyebut "tetap tersimpan tetapi mengembalikan peringatan". Konsisten → diterapkan sebagai warning, bukan penolakan.
