"""Jalankan: python test_forecast.py"""
import math

import pandas as pd

import forecast as f

produk = f.baca_produk("master_products_warung_bang_jack.csv")
valid, ditolak = f.validasi(f.baca_transaksi("cleaned_transactions_warung_bang_jack.csv"))
assert (len(valid), len(ditolak)) == (500, 0)

h = f.hitung_prediksi(valid, produk, sampai="2026-11-11").set_index("produk")
assert h.loc[h["saran_tambah"] > 0, "saran_tambah"].to_dict() == {
    "Gula Pasir Putih": 46, "Telur Ayam Negeri": 27,
    "Minyak Goreng Sawit 1L": 23, "Roti Kemasan Aoka": 11,
}
assert round(h.loc["Gula Pasir Putih", "sisa_hari"], 1) == 3.7
assert h["sisa_hari"].is_monotonic_increasing

# Rata-rata dihitung dari transaksi pertama (1/11) sampai hari ini, termasuk hari tanpa penjualan.
assert len(f.penjualan_harian(valid, "2026-11-20")) == 20
gula_11 = h.loc["Gula Pasir Putih", "rata_per_hari"]
h20 = f.hitung_prediksi(valid, produk, sampai="2026-11-20").set_index("produk")
assert math.isclose(h20.loc["Gula Pasir Putih", "rata_per_hari"], gula_11 * 11 / 20)
# `sampai` sebelum transaksi terakhir tidak membuang data.
assert len(f.penjualan_harian(valid, "2026-11-05")) == 11
assert len(f.penjualan_harian(valid)) == (f.hari_ini() - pd.Timestamp("2026-11-01")).days + 1

valid_e, ditolak_e = f.validasi(f.baca_transaksi("test_scenario_error.csv"))
assert (len(valid_e), len(ditolak_e)) == (0, 5)
assert list(ditolak_e["Alasan"]) == [
    "Quantity harus lebih dari 0",
    "Quantity harus lebih dari 0; Transaction_ID ganda",
    "Transaction_ID ganda", "Harga kosong", "Metode bayar tidak dikenal",
]

# Tanpa penjualan: sisa hari kosong, tidak ada pembagian nol.
kosong = f.hitung_prediksi(valid_e, produk)
assert kosong["sisa_hari"].isna().all() and (kosong["status"] == "data belum cukup").all()

# Urutan status: (stok, min_stock, n_hari, hari_laku, sisa_hari, batas_restok)
assert f.tentukan_status(0, 5, 1, 0, math.nan, 3) == "habis"
assert f.tentukan_status(5, 5, 1, 0, math.nan, 3) == "segera restok"
assert f.tentukan_status(9, 5, 6, 5, 1, 3) == "data belum cukup"
assert f.tentukan_status(9, 5, 7, 2, 1, 3) == "data belum cukup"
assert f.tentukan_status(9, 5, 7, 3, 3, 3) == "segera restok"
assert f.tentukan_status(9, 5, 7, 3, 3.1, 3) == "aman"
# Stok uji: hanya produk di CSV uji yang berubah.
produk_uji = f.terapkan_stok_uji(produk, "stok_uji.csv")
uji = produk_uji.set_index("code")["stock"]
assert (uji["BRG-003"], uji["BRG-004"], uji["BRG-001"]) == (0, 12, 100)
hu = f.hitung_prediksi(valid, produk_uji, sampai="2026-11-20").set_index("code")
assert hu.loc["BRG-003", "status"] == "habis" and hu.loc["BRG-004", "status"] == "segera restok"

print("Semua tes lolos")
