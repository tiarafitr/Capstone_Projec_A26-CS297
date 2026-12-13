# Laporan Isi Repo Dataset — apa adanya

Sumber: https://github.com/aditianurwansyah/Studi_kasus-WarungBangJack
Metode: `GET /git/trees/HEAD?recursive=1` (GitHub API + raw.githubusercontent.com).
Semua angka di bawah diverifikasi dari berkas mentah saat Fase 0, bukan dikarang.

## 1. Daftar berkas (8 berkas)

| Berkas | Ukuran | Isi (dicek) |
|---|---|---|
| `README.md` | 2035 B | Dokumentasi teknis pengelolaan data (sumber, wrangling, mitigasi risiko). Bukan README proyek. |
| `Studi_Kasus_WarungBangJack.ipynb` | 27969 B | Notebook Python pembangkit data (seed `random.seed(42)`). Tidak dipakai runtime; hanya rujukan cara data dibuat. |
| `cleaned_transactions_warung_bang_jack.csv` | 60091 B | **500 baris data + 1 header**, 14 kolom. |
| `data_dictionary_warung_bang_jack.csv` | 857 B | Kamus data, 14 kolom transaksi. |
| `master_products_warung_bang_jack.csv` | 991 B | **17 baris data produk** (dikonfirmasi `awk 'NR>1' | wc -l` = 17), kolom: `code,name,category,purchase_price,price,initial_stock,min_stock`. |
| `seed_warung_bang_jack.sql` | 165531 B | 520 baris SQL: **17** `INSERT INTO products` (dihitung `grep -c`), 500 `INSERT INTO transactions`. **Skema yang dipakai tidak ada di repo.** |
| `test_scenario_normal.csv` | 1974 B | 15 baris transaksi valid (skenario normal). |
| `test_scenario_error.csv` | 795 B | 5 baris sengaja cacat (lihat §4). |

## 2. Kolom transaksi (dari data_dictionary + header CSV)

`Transaction_ID` (string, unik, pola `TRX-YYYYMM-XXX`), `Timestamp` (datetime),
`Date` (date), `Hour` (int 0–23), `Product_Code`, `Product_Name`, `Category`,
`Quantity` (int), `Unit_Purchase_Price` (int), `Unit_Price` (int),
`Total_Cost`, `Total_Revenue`, `Profit`, `Payment_Method`.

## 3. Contoh nama barang nyata di data

17 produk master (kode bolong: `BRG-001..004`, lalu `BRG-007..019`; 005 & 006 tidak ada):
Beras Medium Super, Minyak Goreng Sawit 1L, Gula Pasir Putih, Telur Ayam Negeri,
Indomie Goreng Original, Mie Sedaap Goreng, Indomie Ayam Bawang, Mie Sedaap Soto,
Kopi Hitam Kapal Api Saset, Luwak White Koffie Saset, Minuman Cup Ale-Ale,
Minuman Cup Teh Rio, Teh Pucuk Harum 350ml, Air Mineral Le Minerale 600ml,
Chiki Balls Kecil, Snack Momogi, Roti Kemasan Aoka.
Kategori: Sembako, Makanan Instan, Minuman, Snack.

## 4. `test_scenario_error.csv` — cacat sengaja (bahan uji negatif, BUKAN seed)

1. `Quantity = -3` (baris TRX-202611-001).
2. `Quantity = 0` (baris TRX-202611-002).
3. `Transaction_ID` duplikat `TRX-202611-002` (dipakai dua baris).
4. `Unit_Price` kosong + float `17500.0` (baris TRX-202611-004/005).
5. `Payment_Method = 'Transfer_Bank_Tidak_Terdaftar'` (di luar enum cash/qris/dana).

## 5. Metode pembayaran yang benar-benar muncul

`Tunai` 335 · `QRIS` 103 · `DANA` 62 (total 500). Cocok dengan enum dokumen
(`cash | qris | dana`), hanya beda label/kapitalisasi — dipetakan di seed.

## 6. Yang TIDAK ada di dataset (jangan dikarang)

- Tidak ada kolom **satuan per barang** (`unit`). Dataset hanya punya nama yang kadang memuat volume ("1L", "350ml", "600ml").
- Tidak ada data **struk pemasok**, **nomor struk**, atau item baris pembelian.
- Tidak ada varian angka seperti "Surya 12 vs 16" atau "25g vs 65g", tidak ada "2 DUS".
- Tidak ada skema tabel (`CREATE TABLE`); `seed_*.sql` meng-INSERT ke tabel yang tidak didefinisikan di repo.
- Stok awal hanya berupa angka `initial_stock` per produk, bukan buku besar.

## 7. Pertentangan dataset vs dokumen (dokumen menang)

- Dataset mengisi `current_stock` langsung → melanggar aturan #3 (stok hanya lewat buku besar).
  Saat seed, `initial_stock` dipetakan menjadi baris `stock_movements` reason `initial_stock`.
- `test_scenario_error.csv` memakai `Unit_Price` float (`17500.0`) → melanggar aturan #2.
  Seed hanya memakai nilai integer.
- Fixture untuk matcher (varian angka, UNIT_MISMATCH, "1.000") akan **dibuat sintetis** dan ditandai jelas sebagai data uji.
