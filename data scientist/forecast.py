"""Baca, validasi, dan hitung prediksi stok. Tidak bergantung pada Streamlit."""
import math

import pandas as pd

METODE_BAYAR = ["Tunai", "QRIS", "DANA"]
KOLOM_TRANSAKSI = [
    "Transaction_ID", "Timestamp", "Product_Code", "Product_Name", "Quantity",
    "Unit_Purchase_Price", "Unit_Price", "Payment_Method",
]


def baca_transaksi(sumber) -> pd.DataFrame:
    """Sumber: path atau file upload CSV."""
    return pd.read_csv(sumber, dtype={"Transaction_ID": str, "Product_Code": str})


def baca_produk(sumber) -> pd.DataFrame:
    """CSV master belum punya stok terkini, jadi stok dianggap sama dengan stok awal."""
    return pd.read_csv(sumber, dtype={"code": str}).rename(columns={"initial_stock": "stock"})


def terapkan_stok_uji(produk: pd.DataFrame, sumber) -> pd.DataFrame:
    """Timpa stok dengan CSV uji (kolom code, stock). Produk yang tidak ada di CSV tetap."""
    uji = pd.read_csv(sumber, dtype={"code": str}).set_index("code")["stock"]
    return produk.assign(stock=produk["code"].map(uji).fillna(produk["stock"]).astype(int))


def validasi(transaksi: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Kembalikan (baris valid, baris ditolak). Baris ditolak punya kolom Baris_CSV dan Alasan."""
    hilang = [k for k in KOLOM_TRANSAKSI if k not in transaksi.columns]
    if hilang:
        raise ValueError(f"Kolom tidak ditemukan: {', '.join(hilang)}")

    df = transaksi.reset_index(drop=True)
    qty = pd.to_numeric(df["Quantity"], errors="coerce")
    harga = df[["Unit_Purchase_Price", "Unit_Price"]].apply(pd.to_numeric, errors="coerce")
    waktu = pd.to_datetime(df["Timestamp"], errors="coerce")

    aturan = {
        "Quantity harus lebih dari 0": ~(qty > 0),
        "Harga kosong": harga.isna().any(axis=1),
        "Transaction_ID ganda": df["Transaction_ID"].duplicated(keep=False),
        "Metode bayar tidak dikenal": ~df["Payment_Method"].isin(METODE_BAYAR),
        # Di luar aturan bisnis, tapi tanpa tanggal baris tidak bisa dihitung.
        "Tanggal tidak valid": waktu.isna(),
    }
    alasan = pd.Series(
        ["; ".join(nama for nama, kena in aturan.items() if kena[i]) for i in df.index],
        index=df.index, dtype=str,
    )
    tolak = alasan != ""

    ditolak = df[tolak].copy()
    ditolak.insert(0, "Baris_CSV", ditolak.index + 2)  # +2: baris judul dan hitungan mulai dari 1
    ditolak.insert(1, "Alasan", alasan[tolak])
    valid = df.assign(Quantity=qty, Timestamp=waktu)[~tolak]
    return valid, ditolak


def hari_ini() -> pd.Timestamp:
    return pd.Timestamp.now(tz="Asia/Jakarta").tz_localize(None).normalize()


def penjualan_harian(transaksi: pd.DataFrame, sampai=None) -> pd.DataFrame:
    """Unit terjual per tanggal (baris) dan kode produk (kolom), dari transaksi pertama
    sampai `sampai` (bawaan: hari ini, Asia/Jakarta); hari tanpa penjualan bernilai 0."""
    if transaksi.empty:
        return pd.DataFrame()
    tanggal = transaksi["Timestamp"].dt.normalize().rename("Tanggal")
    harian = transaksi.pivot_table(
        index=tanggal, columns="Product_Code", values="Quantity", aggfunc="sum", fill_value=0
    )
    akhir = hari_ini() if sampai is None else pd.Timestamp(sampai).normalize()
    # Transaksi bertanggal setelah `akhir` tetap dihitung, bukan dibuang diam-diam.
    semua_hari = pd.date_range(tanggal.min(), max(akhir, tanggal.max()), name="Tanggal")
    return harian.reindex(semua_hari, fill_value=0)


def tentukan_status(stok, min_stock, n_hari, hari_laku, sisa_hari, batas_restok) -> str:
    if stok <= 0:
        return "habis"
    if stok <= min_stock:
        return "segera restok"
    if n_hari < 7 or hari_laku < 3:
        return "data belum cukup"
    if sisa_hari <= batas_restok:
        return "segera restok"
    return "aman"


def hitung_prediksi(
    transaksi: pd.DataFrame, produk: pd.DataFrame, hari_dicukupi: int = 7, batas_restok: int = 3,
    sampai=None,
) -> pd.DataFrame:
    """Satu baris per produk, urut dari sisa hari paling sedikit. Angka belum dibulatkan."""
    harian = penjualan_harian(transaksi, sampai)
    n_hari = len(harian)
    baris = []
    for p in produk.itertuples():
        stok = p.stock
        jual = harian[p.code] if p.code in harian else pd.Series(dtype=float)
        total = jual.sum()
        rata = total / n_hari if n_hari else 0.0
        sisa = stok / rata if rata > 0 else float("nan")
        # Dikali dulu baru dibagi, supaya galat desimal tidak membuat ceil kelebihan 1.
        butuh = total * hari_dicukupi / n_hari if n_hari else 0
        saran = max(0, math.ceil(butuh + p.min_stock - stok))
        baris.append({
            "code": p.code,
            "produk": p.name,
            "kategori": p.category,
            "stok": stok,
            "rata_per_hari": rata,
            "sisa_hari": sisa,
            "status": tentukan_status(
                stok, p.min_stock, n_hari, (jual > 0).sum(), sisa, batas_restok
            ),
            "saran_tambah": saran,
            "modal_restok": saran * p.purchase_price,
        })
    return pd.DataFrame(baris).sort_values("sisa_hari", ignore_index=True)
