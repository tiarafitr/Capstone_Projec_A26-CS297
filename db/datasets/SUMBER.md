# Sumber Dataset (salinan offline)

Disalin apa adanya dari https://github.com/aditianurwansyah/Studi_kasus-WarungBangJack
pada Fase 0, agar `npm run db:seed` tidak membutuhkan internet.

| Berkas | SHA-256 |
|---|---|
| `cleaned_transactions_warung_bang_jack.csv` | `f8d3383559444c16290d63f10d2c64514db41c27e8aab26a31fb87143d85194a` |
| `master_products_warung_bang_jack.csv` | `f2e8ad36dfe2fa18abafff049d2c848ee58b67c2f945728b6c1dea35ecd71a28` |

Isi: 18 produk master, 500 baris transaksi. Lihat `docs/LAPORAN-DATASET.md`.
Skrip seed MEMBACA berkas ini dan memetakan stok awal ke `stock_movements` (bukan menulis `products.stock`).
