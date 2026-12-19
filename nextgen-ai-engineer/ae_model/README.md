# Model pencocokan nama barang dari struk

Model ini menerima **teks nama barang hasil pembacaan struk** dan menyarankan `product_id` katalog. Model ini **tidak membaca gambar**, tidak menentukan kuantitas, dan tidak memperbarui stok. Foto dibaca oleh API AI yang dipilih tim; hasil akhir selalu diperiksa penjaga sebelum backend mencatat stok masuk.

## Data dari DS

Simpan CSV berlabel di lokasi yang disepakati tim, dengan kolom:

```csv
raw_name,product_id
```

Setiap baris berisi variasi nama yang benar-benar diketahui beserta ID produk katalog. Minimal ada dua produk, masing-masing tiga variasi nama **berbeda** agar ada data uji terpisah. Jangan menyalin baris yang sama untuk memenuhi jumlah minimum. Catat sumber, izin, dan apakah variasi berasal dari data asli atau buatan.

## Pelatihan dan evaluasi

```bash
python3 ae_model/train.py ae_model/data/product_aliases.csv --output ae_model/artifacts
```

Script membandingkan 8 kandidat (TF-IDF karakter 2–4 / 3–5 gram × C = 1, 10, 30, 100) dengan cross-validation pada data latih, lalu memilih ambang keyakinan memakai `data/unregistered_names.csv` (nama barang yang **tidak** ada di katalog). Ambang ini ikut tersimpan di `product_matcher.joblib`. Data uji hanya dipakai sekali untuk laporan. Penjelasan lengkap ada di README.md (folder nextgen-ai-engineer) bagian 5. Variasi nama identik tidak bocor ke data latih dan uji. Hasil tersimpan di `evaluation.json`; model terpilih tersimpan di `product_matcher.joblib`. Angka ini mengukur pencocokan **teks**, bukan ketepatan membaca foto struk.

```bash
python3 ae_model/predict.py ae_model/artifacts/product_matcher.joblib "KOPI ABC"
```

Prediksi selalu berstatus `needs_review`, termasuk bila ID produk terisi. Backend dan pengguna wajib memvalidasi hasil sebelum stok berubah.

## Langkah berikutnya

1. DS/UMKM menyediakan label nama barang dan `product_id` yang sesuai katalog.
2. AE mengisi nama API generatif untuk pembacaan struk dan mencatat sumbernya.
3. Fakhri dan Tiara menyesuaikan bentuk respons dengan kontrak API FS.
4. Setelah data cukup, jalankan evaluasi dan salin hasil nyata ke README utama.
