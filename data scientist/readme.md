# Studi_kasus-WarungBangJack
===================================================================
# Dokumentasi Teknis Pengelolaan Data — Warung Bang Jack
<h1>A. Sumber Data (Data Source)</h1>
<p>Asal Data: Dataset transaksi sintetis (dummy) berbasis Python yang dirancang berdasarkan katalog produk riil Warung Bang Jack (Jl. Rancakendal No.33, Bandung) dengan jumlah total 500 baris transaksi.</p>
<p>Reproduksibilitas: Menggunakan fungsi random.seed(42) untuk memastikan seluruh anggota tim mendapatkan dataset yang konsisten dan identik saat menjalankan skrip ulang.</p>
====================================================================
<h1>B. Proses Pengolahan Data (Data Wrangling)</h1>
<p>Pembersihan Nilai Kosong (Missing Values): Memastikan tidak ada sel bernilai null pada kolom atribut produk maupun transaksi.</p>
<p>Konversi Tipe Data: Mengubah kolom waktu dari string teks menjadi format datetime64 (Timestamp), serta mengekstrak fitur pendukung berupa Tanggal (Date) dan Jam (Hour) untuk analisis pola jam sibuk (pukul 07.00–12.00).</p>
<p>Penyempurnaan Struktur Kolom: Memisahkan nama merek produk secara spesifik tanpa tanda miring (/), serta menambahkan kolom kalkulasi krusial berupa Harga Beli (Unit_Purchase_Price), Total Modal (Total_Cost), Omset (Total_Revenue), dan Keuntungan (Profit).</p>
======================================================================
<h1>C. Mitigasi Risiko Data (Data Risk Mitigation)</h1>
<p>Integritas Aritmatika: Menerapkan fungsi sanity check otomatis untuk memastikan rumus Total_Revenue = Quantity * Unit_Price dan Profit = Total_Revenue - Total_Cost selalu akurat tanpa selisih.</p>
<p>Pencegahan Duplikasi: Pemeriksaan otomatis terhadap keunikan Transaction_ID agar tidak ada transaksi ganda yang tercatat di sistem kasir.</p>
<p>Validasi Stok Minimum: Menetapkan batas ambang restock (25% dari stok awal) untuk produk berputar cepat (seperti kopi sachet, minuman cup, mie instan, dan snack) guna mencegah risiko kehabisan stok (stockout) di jam operasional sibuk.</p>
