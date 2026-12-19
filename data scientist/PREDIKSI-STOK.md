# Prediksi Stok Warung Bang Jack

Dashboard Streamlit untuk memperkirakan kapan stok habis dan berapa yang perlu dibeli.
Bagian Data Science (Nabil). Penyambungan ke database atau backend dikerjakan tim Full-Stack;
dokumen ini menjelaskan cara menjalankan, batasan penyambungan, dan alasan belum memakai ML.

## 1. Cara menjalankan

Butuh Python 3.9 atau lebih baru.

```powershell
cd "data scientist"
pip install -r requirements.txt
python test_forecast.py      # harus mencetak "Semua tes lolos"
streamlit run app.py         # buka alamat yang dicetak, biasanya http://localhost:8501
```

### Berkas

| Berkas | Isi |
|---|---|
| `forecast.py` | Baca CSV, validasi transaksi, hitung prediksi. Tidak bergantung pada Streamlit |
| `app.py` | Dashboard Streamlit |
| `test_forecast.py` | Tes angka dan aturan status |
| `requirements.txt` | streamlit, pandas, altair |
| `cleaned_transactions_warung_bang_jack.csv` | 500 transaksi sintetis, 01–11/11/2026 |
| `master_products_warung_bang_jack.csv` | 17 produk: harga beli, stok awal, stok minimum |
| `stok_uji.csv` | Opsional. Stok sekarang untuk uji (`code,stock`); menimpa stok awal produk yang tercantum. Hapus berkas ini untuk kembali ke stok awal |

### Yang bisa diatur di dashboard

- **Stok ingin cukup untuk berapa hari** (bawaan 7) dan **batas peringatan restok** (bawaan 3 hari), di sidebar.
- **Filter kategori**, di sidebar.
- **Ubah stok sekarang (uji prediksi)**: tabel di halaman. Perubahan hanya untuk sesi itu, tidak tersimpan, dan tidak mengubah database.
- **Uji file transaksi lain**: unggah CSV untuk diperiksa validasinya; tidak mengubah prediksi.

### Rumus

Untuk tiap produk:

```
n_hari        = jumlah hari dari transaksi pertama sampai hari ini (Asia/Jakarta),
                hari tanpa penjualan dihitung 0
rata_per_hari = total terjual / n_hari
sisa_hari     = stok / rata_per_hari            (kosong bila rata_per_hari = 0)
saran_tambah  = max(0, ceil(rata_per_hari x hari_dicukupi + stok_minimum - stok))
modal_restok  = saran_tambah x harga_beli
```

Status, diperiksa berurutan:

| Urutan | Kondisi | Status |
|---|---|---|
| 1 | stok <= 0 | habis |
| 2 | stok <= stok minimum | segera restok |
| 3 | n_hari < 7, atau produk laku kurang dari 3 hari | data belum cukup |
| 4 | sisa_hari <= batas peringatan | segera restok |
| 5 | selain itu | aman |

Status menilai kondisi sekarang. Saran tambah menghitung kebutuhan ke depan, jadi produk berstatus
**aman** pun bisa punya saran tambah.

Rata-rata dihitung sampai **hari ini**, bukan sampai transaksi terakhir. Data demo berakhir 11/11/2026,
jadi makin lama dari tanggal itu rata-ratanya makin kecil. Ini sesuai rumus, bukan galat.

## 2. Batasan penyambungan ke database (untuk Full-Stack)

Saat ini dashboard **hanya membaca CSV** dan **tidak tersambung** ke database maupun backend.

### Data yang dibutuhkan dan asalnya di skema aplikasi

`hitung_prediksi()` butuh dua DataFrame. Yang perlu diganti hanya bagian yang membaca data
(`baca_transaksi`, `baca_produk`); rumusnya tidak berubah.

**Transaksi** (satu baris per barang terjual):

| Kolom | Dari database |
|---|---|
| `Timestamp` (datetime) | `sales.business_date` |
| `Product_Code` | `products.code` (lewat `sale_items.product_id`) |
| `Quantity` | `sale_items.quantity` |

**Produk** (hanya `products.is_active = true`):

| Kolom | Dari database |
|---|---|
| `code`, `name` | `products.code`, `products.name` |
| `category` | `categories.name` (lewat `products.category_id`, bisa kosong) |
| `purchase_price` | `products.buy_price` |
| `stock` | `products.stock` (stok terkini) |
| `min_stock` | `products.min_stock` |

Data dari database tidak perlu lewat `validasi()`: constraint di database sudah menjamin
jumlah lebih dari 0 dan metode bayar valid.

### Aturan yang wajib diikuti agar angka benar

1. Hanya hitung `sales.status = 'completed'`. Transaksi `pending` dan `cancelled` jangan ikut.
2. Kelompokkan per `business_date` (tanggal Asia/Jakarta), bukan `created_at` (UTC).
3. Transaksi demo ditandai `sales.source_dataset = 'warung-bang-jack-demo'`; transaksi kasir asli bernilai `NULL`.
   Tentukan apakah demo ikut dihitung. Bila tidak ikut, prediksi akan "data belum cukup" sampai ada 7 hari data asli.
4. Stok diambil dari `products.stock`, bukan stok awal di CSV.
5. Abaikan produk nonaktif.
6. Hasil harus sama dengan `forecast.py` untuk data yang sama. Kasus uji yang wajib: data cukup,
   kurang dari 7 hari, stok 0, produk tanpa penjualan, tanpa transaksi sama sekali.
   Untuk CSV demo dengan rentang sampai 11/11/2026, saran tambah harus
   Gula 46, Telur 27, Minyak 23, Roti Aoka 11 (lihat `test_forecast.py`).

### Pilihan cara menyambungkan

| | A. Streamlit baca database langsung | B. Streamlit lewat endpoint backend | C. Rumus dipindah ke backend Express, ditampilkan di React |
|---|---|---|---|
| Perubahan backend | Tidak ada | 1 endpoint baru | 1 endpoint baru + halaman React |
| Kredensial di Streamlit | URL database (rahasia) | Tidak ada; pemilik login sendiri | Tidak ada Streamlit |
| Layanan yang di-deploy | +1 (Streamlit) | +1 (Streamlit) | Tidak ada tambahan |
| Login | Streamlit tidak punya login: siapa pun yang tahu link bisa melihat data | Login pemilik lewat `POST /auth/login` | JWT dan peran yang sudah ada |
| Catatan | Paling cepat, paling berisiko | Bergantung backend hidup | Satu aplikasi; `forecast.py` jadi acuan uji kesamaan |

**Bila memilih A:**
- Jangan pakai akun `postgres`. Buat akun read-only khusus, misalnya:
  ```sql
  CREATE ROLE ds_readonly LOGIN PASSWORD '<password kuat>';
  GRANT USAGE ON SCHEMA public TO ds_readonly;
  GRANT SELECT ON products, categories, sales, sale_items TO ds_readonly;
  ```
  Format username di pooler Supabase (biasanya `ds_readonly.<project-ref>`) perlu dicek.
- Simpan URL di secrets hosting atau variabel lingkungan, jangan di repo. `.streamlit/secrets.toml`
  belum ada di `.gitignore`.
- Jangan tampilkan pesan error koneksi mentah ke layar: bisa memuat alamat database.
- Akun read-only hanya mencegah perubahan data, **tidak** mencegah orang lain melihat data.

**Bila memilih B:** endpoint yang ada belum cukup. `GET /products` sudah memberi stok, stok minimum,
dan harga beli. Tetapi `GET /reports/sales` hanya memberi total per produk untuk seluruh periode dan
total per hari tanpa rincian produk. Perlu endpoint baru khusus pemilik, misalnya:

```
GET /api/v1/reports/daily-product-sales?from=2026-11-01&to=2026-12-19&include_demo=true
-> { "data": { "first_sale_date": "2026-11-01",
               "items": [ { "date": "2026-11-01", "code": "BRG-003", "quantity": 12 } ] } }
```

Streamlit menampilkan form login; pemilik mengetik kredensialnya sendiri, token disimpan di
`st.session_state`. Jangan simpan password pemilik di secrets: akun pemilik bisa mengubah stok,
transaksi, dan pengguna. Tangani 401 (`TOKEN_EXPIRED` dan lainnya) dengan meminta login ulang,
dan 403 untuk penjaga.

**Untuk A dan B:** batas free tier hosting (tidur saat tidak dipakai, kuota) perlu dicek. Bila
backend atau Streamlit tertidur, dashboard lambat dibuka atau gagal.

### Pertanyaan terbuka untuk tim

- Cara mana yang dipilih (A, B, atau C), dan di mana di-deploy?
- Apakah transaksi demo ikut dihitung saat presentasi?
- Database sempat punya tabel `stock_forecasts` yang tidak ada di migrasi mana pun, dan tabel itu
  sudah terhapus saat database dibangun ulang. Siapa yang membuatnya, dan apakah masih dibutuhkan?

## 3. Kenapa belum memakai machine learning

1. **Datanya terlalu sedikit.** 500 transaksi untuk 17 produk dalam 11 hari: rata-rata sekitar
   29 baris per produk. Model deret waktu butuh banyak siklus untuk belajar pola mingguan; 11 hari
   bahkan belum dua minggu penuh.
2. **Datanya sintetis.** Transaksi dibuat dengan bilangan acak (`random.seed(42)`). Model hanya akan
   mempelajari pola pembangkit acak itu, bukan kebiasaan pembeli di warung.
3. **Akurasinya tidak bisa diuji.** Untuk mengukur model, sebagian data harus disisihkan sebagai data
   uji. Dengan 11 hari, data latih dan data uji sama-sama terlalu pendek, jadi angka akurasi apa pun
   tidak bisa dipercaya.
4. **Rata-rata lebih mudah dijelaskan.** Pemilik warung bisa memeriksa sendiri: "rata-rata laku 2 per
   hari, stok 10, berarti habis sekitar 5 hari lagi". Saran yang tidak bisa dijelaskan lebih sulit
   dipercaya untuk keputusan belanja.
5. **Sesuai project plan.** Perkiraan stok habis termasuk fitur **Tambahan**, dan plan mencatat risiko
   "sampel data terlalu sedikit: jangan klaim akurasi berlebihan, pakai batas stok minimum".

**Kapan ML layak dicoba:** setelah ada data penjualan **asli** cukup panjang (setidaknya beberapa
minggu sampai bulan). Model dipakai hanya bila, diuji pada periode yang disisihkan, galatnya lebih
kecil daripada rata-rata sederhana ini. Rata-rata ini tetap menjadi pembanding dasar.
