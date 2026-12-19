"""Generate dummy receipt images and ground-truth manifest for AE testing.

All generated receipts are synthetic/dummy data for development and evaluation
of the receipt extraction + catalog matching pipeline.
"""

import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT_DIR = Path(__file__).resolve().parent / "dummy_receipts"
FONT_REGULAR = "/System/Library/Fonts/Supplemental/Courier New.ttf"
FONT_BOLD = "/System/Library/Fonts/Supplemental/Courier New Bold.ttf"


def _load_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def _render_receipt(
    lines: list[tuple[str, bool]],
    bg_color: tuple[int, int, int] = (248, 247, 242),
    text_color: tuple[int, int, int] = (28, 28, 28),
    width: int = 560,
    line_height: int = 26,
    padding: int = 28,
) -> Image.Image:
    height = padding * 2 + len(lines) * line_height + 20
    img = Image.new("RGB", (width, height), color=bg_color)
    draw = ImageDraw.Draw(img)
    font_reg = _load_font(FONT_REGULAR, 17)
    font_bld = _load_font(FONT_BOLD, 18)

    y = padding
    for text, is_bold in lines:
        font = font_bld if is_bold else font_reg
        draw.text((padding, y), text, fill=text_color, font=font)
        y += line_height
    return img


def _add_thermal_noise(img: Image.Image, amount: int = 18, seed: int = 42) -> Image.Image:
    rng = random.Random(seed)
    noisy = img.copy()
    pixels = noisy.load()
    w, h = noisy.size
    for _ in range(int(w * h * 0.04)):
        x = rng.randrange(w)
        y = rng.randrange(h)
        r, g, b = pixels[x, y]
        delta = rng.randint(-amount, amount)
        pixels[x, y] = (
            max(0, min(255, r + delta)),
            max(0, min(255, g + delta)),
            max(0, min(255, b + delta)),
        )
    return noisy


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest: list[dict] = []

    # 1. Clear sembako wholesale receipt
    img1 = _render_receipt(
        [
            ("       TOKO GROSIR MAJU JAYA", True),
            ("     Jl. Pasar Baru No. 14, Bekasi", False),
            ("==========================================", False),
            ("No Nota : INV-2026-00101", False),
            ("Tanggal : 2026-12-10   Kasir: RINA", False),
            ("------------------------------------------", False),
            ("Beras Medium Super", False),
            ("  10 kg x 12.500              125.000", False),
            ("Minyak Goreng Sawit 1L", False),
            ("  12 botol x 15.000           180.000", False),
            ("Gula Pasir Putih", False),
            ("  5 kg x 15.500                77.500", False),
            ("Indomie Goreng Original", False),
            ("  40 bungkus x 2.800          112.000", False),
            ("Mie Sedaap Goreng", False),
            ("  20 bungkus x 2.800           56.000", False),
            ("------------------------------------------", False),
            ("TOTAL                         550.500", True),
            ("TUNAI                         600.000", False),
            ("KEMBALI                        49.500", False),
            ("==========================================", False),
            ("   TERIMA KASIH SUDAH BERBELANJA", False),
        ]
    )
    img1.save(OUT_DIR / "01_grosir_jelas_sembako.png")
    manifest.append(
        {
            "file": "01_grosir_jelas_sembako.png",
            "scenario": "Struk jelas sembako & mie instan",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-001", "name": "Beras Medium Super", "quantity": 10, "unit": "kg"},
                {"code": "BRG-002", "name": "Minyak Goreng Sawit 1L", "quantity": 12, "unit": "botol"},
                {"code": "BRG-003", "name": "Gula Pasir Putih", "quantity": 5, "unit": "kg"},
                {"code": "BRG-007", "name": "Indomie Goreng Original", "quantity": 40, "unit": "bungkus"},
                {"code": "BRG-008", "name": "Mie Sedaap Goreng", "quantity": 20, "unit": "bungkus"},
            ],
        }
    )

    # 2. Clear drinks & snacks wholesale receipt
    img2 = _render_receipt(
        [
            ("       AGEN MINUMAN BERKAH JAYA", True),
            ("      Pasar Induk Blok C-08", False),
            ("==========================================", False),
            ("Nota    : BRK-20261211-04", False),
            ("Tanggal : 2026-12-11", False),
            ("------------------------------------------", False),
            ("Kopi Hitam Kapal Api Saset  24 saset  26.400", False),
            ("Luwak White Koffie Saset    20 saset  22.000", False),
            ("Minuman Cup Ale-Ale         24 cup    18.000", False),
            ("Minuman Cup Teh Rio         24 cup    18.000", False),
            ("Teh Pucuk Harum 350ml       12 botol  38.400", False),
            ("Air Mineral Le Minerale 600ml 24 btl  67.200", False),
            ("Chiki Balls Kecil           20 bks    15.000", False),
            ("Snack Momogi                20 bks    15.000", False),
            ("Roti Kemasan Aoka           15 pcs    34.500", False),
            ("------------------------------------------", False),
            ("TOTAL BAYAR                          254.500", True),
            ("==========================================", False),
        ]
    )
    img2.save(OUT_DIR / "02_grosir_jelas_minuman_snack.png")
    manifest.append(
        {
            "file": "02_grosir_jelas_minuman_snack.png",
            "scenario": "Struk jelas minuman & snack (9 item)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-011", "quantity": 24, "unit": "saset"},
                {"code": "BRG-012", "quantity": 20, "unit": "saset"},
                {"code": "BRG-013", "quantity": 24, "unit": "cup"},
                {"code": "BRG-014", "quantity": 24, "unit": "cup"},
                {"code": "BRG-015", "quantity": 12, "unit": "botol"},
                {"code": "BRG-016", "quantity": 24, "unit": "btl"},
                {"code": "BRG-017", "quantity": 20, "unit": "bks"},
                {"code": "BRG-018", "quantity": 20, "unit": "bks"},
                {"code": "BRG-019", "quantity": 15, "unit": "pcs"},
            ],
        }
    )

    # 3. Heavy POS abbreviations/aliases
    img3 = _render_receipt(
        [
            ("       SUMBER REZEKI GROSIR", True),
            ("==========================================", False),
            ("INV     : SR-88412", False),
            ("TGL     : 2026-12-12", False),
            ("------------------------------------------", False),
            ("BRS MED SPR           15 KG       187.500", False),
            ("MYK GRG SWT 1L         6 BTL       90.000", False),
            ("INDM GRG ORI          30 BKS       84.000", False),
            ("INDM AYM BWG          20 BKS       50.000", False),
            ("KPL API SST           30 SST       33.000", False),
            ("LE MIN 600ML          12 BTL       33.600", False),
            ("ROTI AOKA             10 PCS       23.000", False),
            ("------------------------------------------", False),
            ("GRAND TOTAL                       501.100", True),
            ("==========================================", False),
        ]
    )
    img3.save(OUT_DIR / "03_grosir_singkatan_alias.png")
    manifest.append(
        {
            "file": "03_grosir_singkatan_alias.png",
            "scenario": "Struk singkatan/alias produk untuk uji model pencocokan",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-001", "quantity": 15, "unit": "KG"},
                {"code": "BRG-002", "quantity": 6, "unit": "BTL"},
                {"code": "BRG-007", "quantity": 30, "unit": "BKS"},
                {"code": "BRG-009", "quantity": 20, "unit": "BKS"},
                {"code": "BRG-011", "quantity": 30, "unit": "SST"},
                {"code": "BRG-016", "quantity": 12, "unit": "BTL"},
                {"code": "BRG-019", "quantity": 10, "unit": "PCS"},
            ],
        }
    )

    # 4. Mixed registered + unregistered items
    img4 = _render_receipt(
        [
            ("       TOKO SERBA ADA SENTOSA", True),
            ("==========================================", False),
            ("NO      : SSA-0093", False),
            ("TGL     : 2026-12-13", False),
            ("------------------------------------------", False),
            ("Telur Ayam Negeri      5 kg       125.000", False),
            ("Mie Sedaap Soto       25 bks       62.500", False),
            ("SABUN LIFEBUOY 100G    6 pcs       24.000", False),
            ("ROKOK SURYA 12         4 bks      112.000", False),
            ("------------------------------------------", False),
            ("TOTAL                             323.500", True),
            ("==========================================", False),
        ]
    )
    img4.save(OUT_DIR / "04_grosir_campur_tak_terdaftar.png")
    manifest.append(
        {
            "file": "04_grosir_campur_tak_terdaftar.png",
            "scenario": "Campuran barang terdaftar dan barang tidak terdaftar di katalog",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-004", "quantity": 5, "unit": "kg"},
                {"code": "BRG-010", "quantity": 25, "unit": "bks"},
                {"code": None, "name": "SABUN LIFEBUOY 100G", "quantity": 6, "unit": "pcs"},
                {"code": None, "name": "ROKOK SURYA 12", "quantity": 4, "unit": "bks"},
            ],
        }
    )

    # 5. Slightly tilted + thermal noise (still readable)
    img5_base = _render_receipt(
        [
            ("       GROSIR HARAPAN BARU", True),
            ("==========================================", False),
            ("NO      : HB-2026-771", False),
            ("TGL     : 2026-12-14", False),
            ("------------------------------------------", False),
            ("Gula Pasir Putih       8 kg       124.000", False),
            ("Teh Pucuk Harum 350ml 10 btl       32.000", False),
            ("Snack Momogi          12 bks        9.000", False),
            ("------------------------------------------", False),
            ("TOTAL                             165.000", True),
            ("==========================================", False),
        ],
        bg_color=(236, 231, 218),
        text_color=(52, 52, 52),
    )
    img5 = _add_thermal_noise(img5_base, amount=22, seed=7).rotate(2.2, expand=True, fillcolor=(220, 215, 204))
    img5.save(OUT_DIR / "05_struk_miring_noise.jpg", quality=82)
    manifest.append(
        {
            "file": "05_struk_miring_noise.jpg",
            "scenario": "Struk agak miring + noise kertas termal (masih terbaca)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-003", "quantity": 8, "unit": "kg"},
                {"code": "BRG-015", "quantity": 10, "unit": "btl"},
                {"code": "BRG-018", "quantity": 12, "unit": "bks"},
            ],
        }
    )

    # 6. Heavily blurred receipt -> IMAGE_UNREADABLE
    img6 = _add_thermal_noise(img1, amount=30, seed=11).filter(ImageFilter.GaussianBlur(radius=6.5))
    img6.save(OUT_DIR / "06_struk_buram_parah.jpg", quality=55)
    manifest.append(
        {
            "file": "06_struk_buram_parah.jpg",
            "scenario": "Struk sangat buram untuk uji IMAGE_UNREADABLE",
            "expected_status": "failed",
            "expected_error_code": "IMAGE_UNREADABLE",
        }
    )

    # 7. Cropped receipt -> quality.is_cropped = true
    w, h = img2.size
    img7 = img2.crop((0, 40, int(w * 0.62), int(h * 0.68)))
    img7.save(OUT_DIR / "07_struk_terpotong.jpg", quality=85)
    manifest.append(
        {
            "file": "07_struk_terpotong.jpg",
            "scenario": "Struk terpotong kanan dan bawah untuk uji deteksi is_cropped",
            "expected_status": "success_or_failed_needs_review",
        }
    )

    # 8. Not a receipt -> NOT_A_RECEIPT
    img8 = Image.new("RGB", (560, 320), color=(35, 78, 125))
    draw8 = ImageDraw.Draw(img8)
    font_title = _load_font(FONT_BOLD, 28)
    font_sub = _load_font(FONT_REGULAR, 18)
    draw8.text((60, 95), "WARUNG BANG JACK", fill=(255, 224, 102), font=font_title)
    draw8.text((60, 145), "BUKA SETIAP HARI 06.00 - 22.00", fill=(255, 255, 255), font=font_sub)
    draw8.text((60, 180), "SEDIA SEMBAKO & MINUMAN DINGIN", fill=(220, 235, 250), font=font_sub)
    img8.save(OUT_DIR / "08_bukan_struk_spanduk.png")
    manifest.append(
        {
            "file": "08_bukan_struk_spanduk.png",
            "scenario": "Gambar spanduk toko (bukan struk) untuk uji NOT_A_RECEIPT",
            "expected_status": "failed",
            "expected_error_code": "NOT_A_RECEIPT",
        }
    )

    # 9. Wholesale units: dus, karton, renceng, lusin
    img9 = _render_receipt(
        [
            ("       DISTRIBUTOR SUMBER MAKMUR", True),
            ("==========================================", False),
            ("NO      : DSM-2026-301", False),
            ("TGL     : 2026-12-14", False),
            ("------------------------------------------", False),
            ("Indomie Goreng Original  2 dus     224.000", False),
            ("Kopi Hitam Kapal Api     3 renceng  33.000", False),
            ("Teh Pucuk Harum 350ml    1 karton   76.800", False),
            ("Roti Kemasan Aoka        2 lusin    55.200", False),
            ("------------------------------------------", False),
            ("TOTAL                              389.000", True),
            ("==========================================", False),
        ]
    )
    img9.save(OUT_DIR / "09_grosir_kuantitas_dus_renceng.png")
    manifest.append(
        {
            "file": "09_grosir_kuantitas_dus_renceng.png",
            "scenario": "Struk satuan grosir (dus, renceng, karton, lusin)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-007", "quantity": 2, "unit": "dus"},
                {"code": "BRG-011", "quantity": 3, "unit": "renceng"},
                {"code": "BRG-015", "quantity": 1, "unit": "karton"},
                {"code": "BRG-019", "quantity": 2, "unit": "lusin"},
            ],
        }
    )

    # 10. Fractional/decimal quantities (kg)
    img10 = _render_receipt(
        [
            ("       TOKO SEMBAKO JAYA ABADI", True),
            ("==========================================", False),
            ("NO      : SJA-1102", False),
            ("TGL     : 2026-12-14", False),
            ("------------------------------------------", False),
            ("Beras Medium Super       2.5 kg     31.250", False),
            ("Telur Ayam Negeri        1.5 kg     37.500", False),
            ("Gula Pasir Putih         0.5 kg      7.750", False),
            ("------------------------------------------", False),
            ("TOTAL                               76.500", True),
            ("==========================================", False),
        ]
    )
    img10.save(OUT_DIR / "10_grosir_kuantitas_desimal.png")
    manifest.append(
        {
            "file": "10_grosir_kuantitas_desimal.png",
            "scenario": "Struk kuantitas pecahan/desimal (2.5 kg, 1.5 kg, 0.5 kg)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-001", "quantity": 2.5, "unit": "kg"},
                {"code": "BRG-004", "quantity": 1.5, "unit": "kg"},
                {"code": "BRG-003", "quantity": 0.5, "unit": "kg"},
            ],
        }
    )

    # 11. Receipt with subtotal, discount, PPN, and admin fee (must NOT be extracted as items)
    img11 = _render_receipt(
        [
            ("       PT GROSIR NUSANTARA TBK", True),
            ("==========================================", False),
            ("NO      : GN-2026-9901", False),
            ("TGL     : 2026-12-14", False),
            ("------------------------------------------", False),
            ("Minyak Goreng Sawit 1L  10 btl     150.000", False),
            ("Air Mineral Le Minerale 24 btl      67.200", False),
            ("Chiki Balls Kecil       20 bks      15.000", False),
            ("------------------------------------------", False),
            ("SUBTOTAL                           232.200", False),
            ("DISKON MEMBER                      -10.000", False),
            ("PPN 11%                             24.442", False),
            ("TOTAL                              246.642", True),
            ("TUNAI                              250.000", False),
            ("KEMBALI                              3.358", False),
            ("==========================================", False),
        ]
    )
    img11.save(OUT_DIR / "11_grosir_diskon_ppn.png")
    manifest.append(
        {
            "file": "11_grosir_diskon_ppn.png",
            "scenario": "Struk dengan subtotal, diskon, dan PPN (tidak boleh masuk items)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-002", "quantity": 10, "unit": "btl"},
                {"code": "BRG-016", "quantity": 24, "unit": "btl"},
                {"code": "BRG-017", "quantity": 20, "unit": "bks"},
            ],
        }
    )

    # 12. Wrapped / multi-line product names
    img12 = _render_receipt(
        [
            ("       GROSIR WARUNG MANDIRI", True),
            ("==========================================", False),
            ("NO      : WM-4421", False),
            ("TGL     : 2026-12-15", False),
            ("------------------------------------------", False),
            ("Luwak White Koffie Saset", False),
            ("  Original 20g   15 saset           16.500", False),
            ("Minuman Cup Ale-Ale", False),
            ("  Rasa Anggur    24 cup             18.000", False),
            ("Minuman Cup Teh Rio", False),
            ("  Gula Batu      24 cup             18.000", False),
            ("------------------------------------------", False),
            ("TOTAL                               52.500", True),
            ("==========================================", False),
        ]
    )
    img12.save(OUT_DIR / "12_grosir_nama_dua_baris.png")
    manifest.append(
        {
            "file": "12_grosir_nama_dua_baris.png",
            "scenario": "Struk dengan deskripsi barang dua baris",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-012", "quantity": 15, "unit": "saset"},
                {"code": "BRG-013", "quantity": 24, "unit": "cup"},
                {"code": "BRG-014", "quantity": 24, "unit": "cup"},
            ],
        }
    )

    # 13. Receipt without supplier header or date (null metadata)
    img13 = _render_receipt(
        [
            ("------------------------------------------", False),
            ("Mie Sedaap Goreng       10 bks      28.000", False),
            ("Mie Sedaap Soto         10 bks      25.000", False),
            ("Indomie Ayam Bawang     10 bks      25.000", False),
            ("------------------------------------------", False),
            ("TOTAL                               78.000", True),
        ]
    )
    img13.save(OUT_DIR / "13_struk_tanpa_header_tanggal.png")
    manifest.append(
        {
            "file": "13_struk_tanpa_header_tanggal.png",
            "scenario": "Struk tanpa nama toko dan tanggal (metadata boleh null)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-008", "quantity": 10, "unit": "bks"},
                {"code": "BRG-010", "quantity": 10, "unit": "bks"},
                {"code": "BRG-009", "quantity": 10, "unit": "bks"},
            ],
        }
    )

    # 14. Informal warung note style
    img14 = _render_receipt(
        [
            ("NOTA BELANJA WARUNG", True),
            ("------------------------------------------", False),
            ("indomie goreng          25 pcs      70.000", False),
            ("kopi kapal api saset    20 pcs      22.000", False),
            ("le minerale 600ml       12 btl      33.600", False),
            ("momogi                  15 bks      11.250", False),
            ("------------------------------------------", False),
            ("jml                                136.850", True),
        ],
        bg_color=(252, 250, 232),
        text_color=(32, 48, 96),
    )
    img14.save(OUT_DIR / "14_nota_informal_huruf_kecil.png")
    manifest.append(
        {
            "file": "14_nota_informal_huruf_kecil.png",
            "scenario": "Nota informal huruf kecil (mirip catatan toko)",
            "expected_status": "success",
            "expected_items": [
                {"code": "BRG-007", "quantity": 25, "unit": "pcs"},
                {"code": "BRG-011", "quantity": 20, "unit": "pcs"},
                {"code": "BRG-016", "quantity": 12, "unit": "btl"},
                {"code": "BRG-018", "quantity": 15, "unit": "bks"},
            ],
        }
    )

    # 15. Dark / low-contrast lighting (still readable)
    img15 = _add_thermal_noise(img1, amount=15, seed=21).point(lambda p: int(p * 0.48))
    img15.save(OUT_DIR / "15_struk_gelap_kontras_rendah.jpg", quality=78)
    manifest.append(
        {
            "file": "15_struk_gelap_kontras_rendah.jpg",
            "scenario": "Struk pencahayaan gelap / kontras rendah (masih terbaca)",
            "expected_status": "success",
            "expected_items": manifest[0]["expected_items"],
        }
    )

    # 16. Receipt with dark shadow band across middle
    img16 = img2.copy()
    px16 = img16.load()
    w16, h16 = img16.size
    for yy in range(int(h16 * 0.35), int(h16 * 0.58)):
        for xx in range(w16):
            r, g, b = px16[xx, yy]
            px16[xx, yy] = (int(r * 0.55), int(g * 0.55), int(b * 0.55))
    img16.save(OUT_DIR / "16_struk_bayangan_lipatan.jpg", quality=80)
    manifest.append(
        {
            "file": "16_struk_bayangan_lipatan.jpg",
            "scenario": "Struk dengan bayangan gelap melintang di tengah",
            "expected_status": "success",
        }
    )

    # 17. Strongly rotated receipt (~12 degrees)
    img17 = _add_thermal_noise(img3, amount=16, seed=33).rotate(
        -12.0, expand=True, fillcolor=(185, 180, 170)
    )
    img17.save(OUT_DIR / "17_struk_rotasi_miring.jpg", quality=82)
    manifest.append(
        {
            "file": "17_struk_rotasi_miring.jpg",
            "scenario": "Struk miring -12 derajat di atas meja",
            "expected_status": "success",
            "expected_items": manifest[2]["expected_items"],
        }
    )

    # 18. Receipt with header/footer only, no items -> NO_ITEMS_FOUND
    img18 = _render_receipt(
        [
            ("       TOKO GROSIR MAJU JAYA", True),
            ("     Jl. Pasar Baru No. 14, Bekasi", False),
            ("==========================================", False),
            ("No Nota : INV-2026-00000", False),
            ("Tanggal : 2026-12-15", False),
            ("------------------------------------------", False),
            ("   *** TRANSAKSI DIBATALKAN ***", False),
            ("------------------------------------------", False),
            ("TOTAL                                    0", True),
            ("==========================================", False),
        ]
    )
    img18.save(OUT_DIR / "18_struk_tanpa_item.png")
    manifest.append(
        {
            "file": "18_struk_tanpa_item.png",
            "scenario": "Struk transaksi batal tanpa baris barang (uji NO_ITEMS_FOUND)",
            "expected_status": "failed",
            "expected_error_code": "NO_ITEMS_FOUND",
        }
    )

    # 19. Severe blur variant 2 -> IMAGE_UNREADABLE
    img19 = _add_thermal_noise(img3, amount=35, seed=99).filter(ImageFilter.GaussianBlur(radius=8.0))
    img19.save(OUT_DIR / "19_struk_buram_ekstrem.jpg", quality=45)
    manifest.append(
        {
            "file": "19_struk_buram_ekstrem.jpg",
            "scenario": "Struk buram ekstrem untuk uji IMAGE_UNREADABLE (sampel ke-2)",
            "expected_status": "failed",
            "expected_error_code": "IMAGE_UNREADABLE",
        }
    )

    # 20. Non-receipt payment QR / promo card -> NOT_A_RECEIPT
    img20 = Image.new("RGB", (520, 360), color=(245, 245, 245))
    draw20 = ImageDraw.Draw(img20)
    font_h = _load_font(FONT_BOLD, 24)
    font_p = _load_font(FONT_REGULAR, 17)
    draw20.rectangle([20, 20, 500, 340], outline=(40, 120, 70), width=4)
    draw20.text((85, 65), "PEMBAYARAN QRIS WARUNG", fill=(40, 120, 70), font=font_h)
    draw20.text((115, 120), "NMID: ID102030405060", fill=(40, 40, 40), font=font_p)
    draw20.rectangle([185, 165, 335, 285], outline=(20, 20, 20), width=3)
    draw20.text((215, 215), "[ QR CODE ]", fill=(20, 20, 20), font=font_p)
    img20.save(OUT_DIR / "20_bukan_struk_qris.png")
    manifest.append(
        {
            "file": "20_bukan_struk_qris.png",
            "scenario": "Poster QRIS (bukan struk) untuk uji NOT_A_RECEIPT (sampel ke-2)",
            "expected_status": "failed",
            "expected_error_code": "NOT_A_RECEIPT",
        }
    )

    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Generated {len(manifest)} dummy test images in {OUT_DIR}")


if __name__ == "__main__":
    main()
