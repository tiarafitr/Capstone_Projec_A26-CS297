# AI Pemindaian Struk — POS Warung Bang Jack

Layanan AI tim A26-CS297 (learning path AI Engineer) untuk membaca struk pembelian dan menyiapkan draf stok masuk.

> Bagian bertanda **[belum]** menunggu data atau hasil yang belum ada. Angka di dokumen ini berasal dari data **dummy/sintetis** dan tidak boleh dibaca sebagai akurasi pada struk asli.

## 1. Masalah dan tujuan

Warung Bang Jack belum punya pencatatan stok digital. Saat barang datang dari grosir, penjaga harus mengetik setiap barang satu per satu, sehingga stok sering tidak dicatat. Fitur ini membaca **nama barang dan jumlah** dari foto struk pembelian, mencocokkannya dengan katalog warung, dan menandai baris yang perlu diperiksa. Penjaga mengoreksi lalu mengonfirmasi. **AI tidak pernah mengubah stok secara langsung**, dan input stok manual tetap tersedia bila AI gagal.

## 2. Alur penggunaan

```
Penjaga ──foto──▶ Frontend (React) ──▶ Backend (Express) ──▶ Layanan AI (FastAPI)
                                                              ├─ Gemini: baca struk → nama, qty, satuan
                                                              ├─ Model pencocokan: nama → product_id
                                                              └─ Validasi: tandai issues, needs_review
Penjaga ◀─draf─ Frontend ◀────────── Backend ◀──────────────────┘
Penjaga ──koreksi + konfirmasi──▶ Backend: validasi ulang, cek struk ganda, catat stok masuk (Supabase)
```

## 3. Data dan sumber

| Data | Sumber | Jumlah | Kegunaan |
|---|---|---:|---|
| Katalog barang | `ae_model/data/master_products_warung_bang_jack.csv`: **dari tim DS**, sama dengan repo [aditianurwansyah/Studi_kasus-WarungBangJack](https://github.com/aditianurwansyah/Studi_kasus-WarungBangJack) (commit `b2c1a64`), ditambah kolom `unit` dari satuan resmi backend (`backend/scripts/seed.js`, keputusan tim 1b-E). Kode produk `BRG-xxx` menjadi label kelas model. | 17 produk | Label kelas model, katalog evaluasi |
| Alias nama barang | `ae_model/data/product_aliases.csv`: **data dummy**, 102 alias disusun AE lalu **direview dan disetujui tim DS** (semua "ok"), ditambah 4 alias baru dari DS. Versi DS: `data scientist/review_alias_nama_barang_filled.csv` di repo [tiarafitr/Capstone_Projec_A26-CS297](https://github.com/tiarafitr/Capstone_Projec_A26-CS297/tree/main/data%20scientist) | 106 baris, 6–7 per produk | Data latih dan uji model pencocokan |
| Satuan dan isi kemasan | `ae_model/data/satuan_dan_kemasan.csv`: **dari tim DS (dummy)**, mis. 1 dus Indomie = 40 bungkus | 17 produk | Dasar penandaan `UNIT_CONVERSION_NEEDED`, dan rencana konversi otomatis |
| Nama barang tidak terdaftar | `ae_model/data/unregistered_names.csv`: **dibuat tim (dummy)**, 30 nama barang warung yang tidak ada di katalog, beberapa sengaja mirip (mis. `Sampo Sunsilk Saset`, `MIZONE 500ML`) | 30 nama | Memilih dan menguji ambang agar barang asing tidak tercocokkan. Tidak dipakai sebagai label latih. |
| Struk dummy | `api/tests/generate_dummy_receipts.py`: **gambar sintetis** buatan tim, jawaban benar di `manifest.json` | 20 gambar | Uji ujung ke ujung pipeline |
| Foto struk asli | **[belum]**, perlu izin pemilik warung dan penyamaran data pribadi | – | Uji pada kondisi nyata |

**Keterbatasan data dummy:** alias dan struk dibuat oleh tim, sehingga polanya lebih rapi dan lebih mirip satu sama lain daripada struk asli. Hasil di bawah adalah batas atas kasar, bukan perkiraan akurasi lapangan.

**Library dan API yang dipakai:** FastAPI, Uvicorn, Pydantic, scikit-learn, pandas, joblib, python-dotenv, httpx, google-genai (Google Gemini API, model `gemini-3.1-flash-lite`), Pillow (pembuat struk dummy), pytest.

## 4. Persiapan data

- **Format masukan:** JPEG, PNG, atau WebP, maksimal 8 MB.
- **Normalisasi teks nama barang** (`normalize()` di `ae_model/train.py`): huruf kecil (casefold), tanda baca diganti spasi, spasi ganda dirapikan. Langkah yang sama dipakai saat latih dan saat prediksi.
- **Pembersihan data latih:** baris kosong dibuang, duplikat dihapus, dan alias yang sama dengan label berbeda ditolak.
- **Penyeragaman satuan** (`api/validation.py`): `btl`→botol, `bks`→bungkus, `sst`/`sachet`→saset, `rcg`→renceng, `krg`/`sak`→karung, dan seterusnya. Bila satuan struk sinonim satuan katalog, respons memakai ejaan katalog (mis. `BKS`→`bungkus`) supaya cek satuan di backend tidak salah.
- **Pembagian data:** per produk, sekitar 25% alias **berbeda** disisihkan sebagai data uji (seed 42), sehingga teks yang sama tidak muncul di data latih dan uji. Hasilnya 72 baris latih dan 34 baris uji. Setelah model terbaik dipilih, model dilatih ulang dengan seluruh data.
- **Keseimbangan kelas (checklist D12):** setiap produk punya 6–7 alias (13 produk × 6, 4 produk × 7), jadi data praktis seimbang dan tidak perlu oversampling atau class weight. Pengecekan: `cut -d, -f2 ae_model/data/product_aliases.csv | sort | uniq -c`.

## 5. Pendekatan AI

**Pembacaan struk (Gen AI proprietary):** Google Gemini `gemini-3.1-flash-lite` lewat SDK `google-genai`. Prompt terstruktur (`api/receipt_ocr.py`) dan `response_schema` Pydantic memaksa keluaran JSON. Model diminta tidak menebak (isi `null` bila tidak terbaca), tidak memasukkan baris total/diskon/pajak, dan menandai foto yang bukan struk atau tidak terbaca. Temperature 0.1. Jika Gemini sedang penuh (503), layanan mencoba ulang otomatis hingga 3 kali. Model `gemini-2.5-flash` sudah tidak tersedia untuk key baru, sehingga dipakai `gemini-3.1-flash-lite`. Model bisa diganti lewat variabel `GEMINI_MODEL`.

**Model yang dilatih:** klasifikasi teks nama barang ke kode produk dengan TF-IDF n-gram karakter dan Logistic Regression. Masukannya teks nama dari Gemini, keluarannya kode produk beserta probabilitas. Saat dipakai, pencocokan nama/alias persis dicoba lebih dulu (keyakinan 1.0). Jika tidak ada yang persis, model dipakai, dan hasilnya diterima hanya jika probabilitas ≥ **ambang hasil pelatihan (0.60)**, yang disimpan di dalam file model. Selain itu `product_id = null` dan item ditandai `NO_MATCH`.

**Cara memilih model (tanpa memakai data uji):**
- 8 kandidat: 2 rentang n-gram (2–4 dan 3–5) × 4 nilai regularisasi `C` (1, 10, 30, 100). Ini sekaligus penyetelan hyperparameter (checklist D13).
- Setiap kandidat dinilai dengan 4-fold stratified cross-validation **pada data latih saja**.
- Untuk setiap kandidat dicari ambang terendah yang memberi **0 salah cocok** pada prediksi cross-validation **dan 0 barang asing lolos**. Barang asing diambil dari separuh daftar `unregistered_names.csv` (15 nama barang yang tidak ada di katalog).
- Pemenangnya adalah kandidat dengan porsi alias benar-diterima tertinggi pada ambangnya.
- Data uji (34 alias + 15 barang asing sisanya) hanya dipakai sekali di akhir untuk laporan.

**Perbandingan (metrik sama untuk semua kandidat; 106 alias dengan data DS; detail lengkap di `ae_model/artifacts/evaluation.json`):**

| Kandidat | CV akurasi | Ambang | CV diterima benar | Uji akurasi | Uji macro F1 | Uji diterima benar | Barang asing lolos (uji) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `char_2_4`, C=1 | 0.903 | 0.30 | 0.000 | 0.971 | 0.969 | 0.059 | 0/15 |
| `char_2_4`, C=10 | 0.958 | 0.40 | 0.639 | 1.000 | 1.000 | 0.971 | 0/15 |
| `char_2_4`, C=30 | 0.944 | 0.50 | 0.667 | 1.000 | 1.000 | 0.971 | 0/15 |
| **`char_2_4`, C=100 (terpilih)** | **0.944** | **0.60** | **0.750** | **1.000** | **1.000** | **0.971** | **0/15** |
| `char_3_5`, C=1 | 0.875 | 0.30 | 0.000 | 0.971 | 0.969 | 0.029 | 0/15 |
| `char_3_5`, C=10 | 0.931 | 0.50 | 0.403 | 1.000 | 1.000 | 0.971 | 0/15 |
| `char_3_5`, C=30 | 0.931 | 0.65 | 0.514 | 1.000 | 1.000 | 0.971 | 0/15 |
| `char_3_5`, C=100 | 0.931 | 0.80 | 0.486 | 1.000 | 1.000 | 0.971 | 0/15 |

"Diterima benar" = porsi alias yang tebakannya benar **dan** keyakinannya di atas ambang, artinya benar-benar terisi otomatis di aplikasi.

**Alasan memilih `char_2_4`, C=100:** porsi alias diterima benar paling tinggi pada cross-validation (0.75), tanpa satu pun salah cocok atau barang asing yang lolos. N-gram 2 huruf juga lebih tahan terhadap singkatan ekstrem seperti `KPL API SST`. Keyakinannya yang lebih tinggi juga membuat saran AE lolos ambang 0.86 milik backend (bagian 8). Sebelum data DS masuk (102 alias), pemenangnya `char_2_4`, C=30, ambang 0.70. Pemilihan sepenuhnya otomatis, jadi bisa berubah saat data bertambah.

**Pengaruh penyetelan (checklist D13):** dengan setelan bawaan (C=1), akurasi tebakan teratas memang 1.0. Tapi probabilitasnya hanya 0.12–0.4, sehingga dengan ambang lama 0.86 **hampir tidak ada** tebakan yang diterima. Hanya **3%** alias uji yang lolos, dan pada evaluasi ujung ke ujung recall produk cuma **0.60**: semua struk bersingkatan gagal tercocokkan. Setelah C dan ambang disetel, alias uji yang diterima benar naik menjadi **97%** dan recall ujung ke ujung menjadi **1.00**, tanpa barang asing yang lolos. Pelajarannya, akurasi saja tidak cukup. Yang perlu diukur adalah akurasi pada ambang yang benar-benar dipakai aplikasi.

**Keterbatasan evaluasi ini:** data uji hanya 34 alias dummy, dan perbedaan antar-kandidat di data uji paling banyak satu prediksi. Angka cross-validation lebih rendah (sekitar 0.93) karena tiap fold hanya melatih 3 alias per produk.

## 6. Integrasi dengan aplikasi

- **Layanan model:** FastAPI (`api/app.py`), endpoint `POST /api/v1/scan-receipt`.
- **Alamat layanan online:** **[belum]**, isi setelah deploy. Backend mengisinya di `AI_SERVICE_URL` dengan `AI_PROVIDER=http`.
- Hanya backend Express ([tiarafitr/Capstone_Projec_A26-CS297](https://github.com/tiarafitr/Capstone_Projec_A26-CS297)) yang memanggil layanan AI, frontend tidak. Panggilan dilindungi header `X-API-Key`.
- **Format respons mengikuti backend** (`KONTRAK-AI.md`, divalidasi `backend/src/lib/aiResponseSchema.js`): `status: "ok" | "failed"`, `supplier_name`, `receipt_number`, `receipt_date`, `error_code`, `quality`, `items[]` dengan `raw_name`, `raw_quantity`, `raw_unit`, `product_id`, `match_confidence`, `ai_confidence`. Field tambahan AE (`issues`, `warnings`, `needs_review`, `image_sha256`, `raw_unit_original`) diabaikan validator backend.
- **Kontrak lengkap dan hal yang masih perlu disepakati:** [docs/KONTRAK_API_FS_AE.md](docs/KONTRAK_API_FS_AE.md). Swagger tersedia di `/docs`.
- Backend menghitung SHA-256 dan menolak foto duplikat **sebelum** memanggil AI, lalu memutuskan `needs_review` atau auto-apply. Stok baru berubah lewat backend.

## 7. Cara menjalankan dan mencoba

1. **Persyaratan:** Python 3.12+ (dikembangkan di 3.14).
2. **Instalasi:**
   ```bash
   python3 -m venv .venv && source .venv/bin/activate
   pip install -r requirements.txt
   ```
3. **Konfigurasi:** salin `.env.example` menjadi `.env`, lalu isi `GEMINI_API_KEY`. Variabel opsional: `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS`, `AI_SERVICE_API_KEY`. Jangan commit `.env`.
4. **Menjalankan layanan:**
   ```bash
   uvicorn api.app:app --reload --port 8000
   ```
5. **Mencoba endpoint:** buka http://localhost:8000/docs, atau:
   ```bash
   curl -X POST http://localhost:8000/api/v1/scan-receipt \
     -F "image=@api/tests/dummy_receipts/03_grosir_singkatan_alias.png" \
     -F 'catalog=[{"id":"BRG-007","code":"BRG-007","name":"Indomie Goreng Original","unit":"bungkus"}]'
   ```
6. **Melatih ulang model:** `python ae_model/train.py ae_model/data/product_aliases.csv --output ae_model/artifacts`
7. **Menjalankan tes:** `pytest`
8. **Evaluasi ujung ke ujung dengan Gemini:** `python ae_model/evaluate_extraction.py --sleep 5`

## 8. Pengujian dan hasil

**Tes otomatis (`pytest`, 59 tes, tanpa memanggil Gemini):** semua lulus. Tes mencakup endpoint dengan Gemini tiruan, pemetaan error SDK, aturan validasi, schema, model pencocokan, dan fungsi penilaian evaluasi.

| Skenario | Hasil yang diharapkan | Hasil aktual (tes otomatis) |
|---|---|---|
| Struk jelas dan barang terdaftar | `status: "ok"`, `issues` kosong, `needs_review=false` | Lulus |
| Struk buram atau terpotong | `IMAGE_UNREADABLE`, atau `needs_review=true` jika masih ada item | Lulus |
| Bukan struk / struk tanpa barang | `NOT_A_RECEIPT` / `NO_ITEMS_FOUND` | Lulus |
| Barang tidak terdaftar | `product_id=null`, `NO_MATCH` | Lulus |
| Jumlah kosong, nol, negatif, pecahan | `QUANTITY_UNREADABLE` / `QUANTITY_INVALID` / `QUANTITY_NOT_INTEGER` | Lulus |
| Satuan singkatan (`BKS`, `SST`) | `raw_unit` memakai ejaan katalog, asli di `raw_unit_original` | Lulus |
| Satuan kemasan (dus, renceng) | `UNIT_CONVERSION_NEEDED` | Lulus |
| Nota sama diunggah lagi | Backend menolak (`409 DUPLICATE_RECEIPT`) sebelum memanggil AI | Diuji di backend (`c-receipts.test.js`) |
| Gemini kuota habis / timeout / gagal | HTTP 429 / 504 / 503 dengan pesan jelas | Lulus |
| Format/ukuran file salah, katalog rusak, API key salah | HTTP 400 / 401 | Lulus |

**Evaluasi ujung ke ujung pada 20 struk dummy** (`python ae_model/evaluate_extraction.py`, Gemini `gemini-3.1-flash-lite`). Hasil mentah ada di `ae_model/artifacts/extraction_eval.json`.

| Metrik | Awal (16 Des) | Setelah penyetelan ambang (16 Des) | Data DS + format backend (17 Des) |
|---|---:|---:|---:|
| Akurasi status/kode error (20 struk) | 0.95 (19/20) | 1.00 (20/20) | **1.00 (20/20)**\* |
| Presisi produk | 1.00 | 1.00 | **1.00** |
| Recall produk | 0.60 | 1.00 | **1.00** |
| F1 produk | 0.75 | 1.00 | **1.00** |
| Akurasi jumlah pada produk yang cocok | 1.00 | 1.00 | **1.00** |
| Barang tak terdaftar yang tertandai | 1.00 (2/2) | 1.00 (2/2) | **1.00 (2/2)** |
| Struk yang ditandai `needs_review` | 0.60 | 0.40 | 0.75\*\* |
| Median waktu respons | 5.7 dtk | 3.7 dtk | 5.1 dtk |

\* Struk 05 sempat gagal HTTP 503 (Gemini *high demand* setelah 3 kali retry). Setelah diulang, hasilnya benar. Gangguan seperti ini dihitung sebagai gangguan layanan, bukan salah baca, dan dicatat di `extraction_eval.json`.
\*\* Naik karena katalog evaluasi kini punya kolom satuan, sehingga cek satuan aktif (dus/renceng, `pcs` vs `bungkus`, satuan terpotong, jumlah pecahan). Ini perilaku yang diinginkan, bukan penurunan kualitas.

**Uji kecocokan dengan backend (tanpa server, memakai kode asli backend).** Ke-20 respons di atas dilewatkan ke `validateAiResponse` dan `matchItem` dari repo backend (commit `0de5997`):
- **20/20 respons diterima** validator backend.
- 76 baris barang: 51 cocok persis, **23 memakai saran `product_id` dari AE** (singkatan seperti `KPL API SST`), dan 2 `NO_MATCH` (memang barang tak terdaftar). **Tidak ada saran AE yang dibuang backend.**
- Sebelum format disesuaikan, semua respons akan ditolak (`status: "success"` tidak dikenal backend). Sebelum ejaan satuan disamakan, `BKS`/`SST` juga dianggap `UNIT_MISMATCH` oleh backend.

**Kegagalan yang ditemukan dan perbaikannya:**
1. **Struk bersingkatan tidak tercocokkan** (struk 03, 12, 14, 17: 0 produk cocok). Penyebabnya ambang 0.86 jauh di atas probabilitas model. Perbaikan: penyetelan C dan ambang (bagian 5). Ada tes regresi di `api/tests/test_matcher_threshold.py`.
2. **Struk terpotong dianggap normal** (struk 07). Gemini menjawab `is_cropped=false` walaupun satuan terpotong menjadi `s`/`c`/`b` dan TOTAL tidak terlihat. Perbaikan: prompt diperjelas, ditambah dua cek yang tidak bergantung pada Gemini, yaitu issue `UNIT_UNRECOGNIZED` per item dan peringatan `TOTAL_MISSING` per struk.
3. **Model `gemini-2.5-flash` ditolak untuk key baru, dan Gemini sesekali membalas 503 (high demand).** Perbaikan: ganti ke `gemini-3.1-flash-lite` dan tambah retry otomatis 3 kali. Beberapa struk memakan 15–46 detik karena retry ini.
4. **Format respons tidak cocok dengan backend.** Perbaikan: respons disesuaikan dengan `aiResponseSchema.js`, dan satuan sinonim memakai ejaan katalog.

## 9. Keterbatasan

- Model pencocokan hanya mengenal 17 produk yang ada di data latih. Produk baru di katalog hanya cocok lewat nama/alias persis, sampai model dilatih ulang dengan aliasnya.
- Alias dan struk uji masih dummy dan dibuat tim, jadi skor 1.0 belum mencerminkan struk asli. Struk asli lebih berantakan: tulisan tangan, kertas thermal pudar, dan singkatan yang belum pernah dilihat model.
- Alias `INDM GRG ORI` (tambahan DS) sama persis dengan teks di struk dummy 03 dan 17, sehingga baris itu cocok lewat alias persis. Alias `KA SP MIX SCT` dilabeli BRG-011 (Kopi Hitam), padahal kemungkinan maksudnya Kapal Api Special Mix. Perlu dikonfirmasi DS.
- Ambang 0.60 dipilih dari 15 nama barang asing. Dengan katalog dan struk asli, ambang perlu dihitung ulang dengan menjalankan `train.py` lagi.
- Konversi kemasan ke satuan stok (dus → bungkus) belum dihitung otomatis, baru ditandai.
- Deteksi struk ganda lewat hash hanya menangkap file yang identik. Foto ulang dari nota yang sama perlu dicek backend lewat nomor nota + pemasok.
- Bergantung pada kuota gratis Gemini. Bila habis, layanan membalas 429 dan pengguna diarahkan ke input manual.

## 10. Pembagian tugas

- **Yazid (AE):** sampel struk, pipeline pembacaan Gemini, pelatihan dan evaluasi model.
- **Fakhri (AE):** format hasil, validasi, kontrak API, integrasi dengan FS, uji kasus gagal.
- **Tiara/Fian (FS):** backend, katalog, antarmuka koreksi, konfirmasi, dan stok masuk.
- **Aditia/Nabil (DS):** data yang diperlukan model dan penjelasan sumber/label data.
