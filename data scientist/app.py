from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st

import forecast

FOLDER = Path(__file__).parent
STOK_UJI = FOLDER / "stok_uji.csv"  # opsional: stok sekarang untuk uji (code, stock)
IKON = {"habis": "⛔", "segera restok": "⚠️", "data belum cukup": "❔", "aman": "✅"}
WARNA = {
    "habis": "#dc3c3d", "segera restok": "#fbb315",
    "data belum cukup": "#8a8a8a", "aman": "#0aac23",
}


def angka(nilai, desimal=0):
    """Format Indonesia: 1.234,5"""
    return f"{nilai:,.{desimal}f}".translate(str.maketrans(",.", ".,"))


def tampilkan_ditolak(ditolak):
    st.dataframe(ditolak, hide_index=True, width="stretch")


st.set_page_config(page_title="Prediksi Stok Warung Bang Jack", page_icon="🏪", layout="wide")
st.title("🏪 Prediksi Stok Warung Bang Jack")

try:
    produk = forecast.baca_produk(FOLDER / "master_products_warung_bang_jack.csv")
    if STOK_UJI.exists():
        produk = forecast.terapkan_stok_uji(produk, STOK_UJI)
    transaksi, ditolak = forecast.validasi(
        forecast.baca_transaksi(FOLDER / "cleaned_transactions_warung_bang_jack.csv")
    )
except (OSError, ValueError, KeyError) as e:
    st.error(f"Data tidak bisa dibaca: {e}")
    st.stop()
if transaksi.empty:
    st.error("Belum ada transaksi yang bisa dihitung.")
    st.stop()

harian = forecast.penjualan_harian(transaksi)

with st.sidebar:
    st.header("Pengaturan")
    hari_dicukupi = st.slider("Stok ingin cukup untuk berapa hari?", 1, 30, 7)
    batas_restok = st.slider("Ingatkan restok jika sisa hari kurang dari atau sama dengan", 1, 14, 3)
    daftar_kategori = list(produk["category"].unique())
    kategori = st.multiselect("Kategori", daftar_kategori, placeholder="Semua kategori")

st.warning(
    f"**Prediksi ini masih perkiraan kasar.** Datanya sintetis (bukan penjualan asli), "
    f"{len(harian)} hari ({harian.index[0]:%d/%m/%Y} – {harian.index[-1]:%d/%m/%Y}). "
    "Rata-rata dihitung dari transaksi pertama sampai hari ini; hari tanpa penjualan dihitung 0. "
    "Saran tambah bukan pesanan otomatis; periksa dulu stok di warung.\n\n"
    "**Stok:** stok awal dari CSV master"
    + (", sebagian ditimpa `stok_uji.csv`" if STOK_UJI.exists() else "")
    + ". Bisa diubah di bawah untuk uji; tidak tersimpan dan tidak mengubah database."
)

with st.expander("Ubah stok sekarang (uji prediksi)"):
    ubah = st.data_editor(
        produk[["code", "name", "stock", "min_stock"]],
        disabled=["code", "name", "min_stock"], hide_index=True, width="stretch",
        column_config={
            "code": "Kode", "name": "Produk", "min_stock": "Stok minimum",
            "stock": st.column_config.NumberColumn("Stok", min_value=0, step=1, required=True),
        },
    )
produk = produk.assign(stock=ubah["stock"].to_numpy())

prediksi = forecast.hitung_prediksi(transaksi, produk, hari_dicukupi, batas_restok)
if kategori:
    prediksi = prediksi[prediksi["kategori"].isin(kategori)]

k1, k2, k3, k4 = st.columns(4)
k1.metric("Jumlah produk", angka(len(prediksi)))
k2.metric("Produk perlu ditambah", angka((prediksi["saran_tambah"] > 0).sum()))
k3.metric("Total unit disarankan", angka(prediksi["saran_tambah"].sum()))
k4.metric("Perkiraan modal restok", f"Rp{angka(prediksi['modal_restok'].sum())}")

st.subheader("Daftar stok")
tabel = prediksi[
    ["produk", "kategori", "stok", "rata_per_hari", "sisa_hari", "status", "saran_tambah"]
].rename(columns={
    "produk": "Produk", "kategori": "Kategori", "stok": "Stok",
    "rata_per_hari": "Rata per hari", "sisa_hari": "Sisa hari",
    "status": "Status", "saran_tambah": "Saran tambah",
})
st.dataframe(
    tabel.assign(Status=tabel["Status"].map(lambda s: f"{IKON[s]} {s}"))
    .style.format(precision=1, decimal=",", thousands=".", na_rep="-"),
    hide_index=True, width="stretch",
    height=35 * (len(tabel) + 1) + 3,  # 35 px per baris, supaya semua produk terlihat
)
st.caption(
    f"Status menilai kondisi stok sekarang. Saran tambah menghitung kebutuhan {hari_dicukupi} hari "
    "ke depan ditambah stok minimum, jadi produk berstatus aman pun bisa punya saran tambah."
)
st.download_button(
    "Unduh tabel (CSV)",
    tabel.round(1).to_csv(index=False).encode("utf-8-sig"),  # BOM supaya Excel membaca UTF-8
    "prediksi_stok_warung_bang_jack.csv", "text/csv",
)

st.subheader("Perkiraan sisa hari per produk")
grafik = prediksi.dropna(subset=["sisa_hari"])
if grafik.empty:
    st.info("Belum ada penjualan untuk kategori ini.")
else:
    grafik = grafik.assign(
        label=grafik["sisa_hari"].map(lambda x: angka(x, 1)),
        status_ikon=grafik["status"].map(lambda s: f"{IKON[s]} {s}"),
    )
    ada = [s for s in WARNA if s in set(grafik["status"])]
    dasar = alt.Chart(grafik).encode(
        x=alt.X("sisa_hari:Q", title="Sisa hari"),
        y=alt.Y("produk:N", sort=None, title=None, axis=alt.Axis(labelLimit=220)),
        tooltip=[
            alt.Tooltip("produk:N", title="Produk"),
            alt.Tooltip("label:N", title="Sisa hari"),
            alt.Tooltip("status:N", title="Status"),
            alt.Tooltip("stok:Q", title="Stok"),
        ],
    )
    batang = dasar.mark_bar(cornerRadiusEnd=4, height=16).encode(
        color=alt.Color(
            "status_ikon:N", title="Status", legend=alt.Legend(orient="top"),
            scale=alt.Scale(domain=[f"{IKON[s]} {s}" for s in ada], range=[WARNA[s] for s in ada]),
        )
    )
    teks = dasar.mark_text(align="left", dx=5, color="#8a8a8a").encode(text="label:N")
    st.altair_chart((batang + teks).properties(height=alt.Step(26)))

st.subheader("Penjualan harian")
nama = dict(zip(prediksi["code"], prediksi["produk"]))
kode = st.selectbox("Pilih produk", list(nama), format_func=nama.get)
jual = harian[kode] if kode in harian else pd.Series(0, index=harian.index)
data_harian = pd.DataFrame({"Tanggal": harian.index.strftime("%d/%m"), "Unit": jual.to_numpy()})
st.altair_chart(
    alt.Chart(data_harian).mark_bar(color="#257de0", cornerRadiusEnd=4, size=24).encode(
        x=alt.X("Tanggal:O", sort=None, title="Tanggal", axis=alt.Axis(labelAngle=0)),
        y=alt.Y("Unit:Q", title="Unit terjual", axis=alt.Axis(tickMinStep=1)),
        tooltip=["Tanggal:O", alt.Tooltip("Unit:Q", title="Unit terjual")],
    ).properties(height=280)
)

st.subheader("Pemeriksaan data")
if ditolak.empty:
    st.success(f"Data utama: {angka(len(transaksi))} transaksi valid, tidak ada yang ditolak.")
else:
    st.error(f"Data utama: {len(ditolak)} baris ditolak dan tidak ikut dihitung.")
    tampilkan_ditolak(ditolak)

unggahan = st.file_uploader("Uji file transaksi lain (CSV, opsional)", type="csv")
st.caption("File ini hanya diperiksa, tidak mengubah prediksi di atas.")
if unggahan:
    try:
        uji_valid, uji_ditolak = forecast.validasi(forecast.baca_transaksi(unggahan))
    except ValueError as e:  # termasuk CSV rusak, kosong, atau bukan UTF-8
        st.error(f"File tidak bisa diperiksa: {e}")
    else:
        st.write(f"**{len(uji_valid)} baris valid, {len(uji_ditolak)} baris ditolak.**")
        if not uji_ditolak.empty:
            tampilkan_ditolak(uji_ditolak)
