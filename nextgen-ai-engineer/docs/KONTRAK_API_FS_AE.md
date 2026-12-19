# Kontrak API FS–AE: Pindai Struk Pembelian

**Acuan:** `KONTRAK-AI.md` milik tim FS, sebagaimana diterapkan di backend
[`tiarafitr/Capstone_Projec_A26-CS297`](https://github.com/tiarafitr/Capstone_Projec_A26-CS297)
(`backend/src/lib/ai.js`, `aiResponseSchema.js`, `matcher.js`; dicek pada commit `0de5997`, 17 Des 2026).
**Status:** layanan AI sudah disesuaikan dengan format yang divalidasi backend. Seluruh 20 respons evaluasi lolos `validateAiResponse` milik backend.
**Pemilik:** Fakhri (AE), Tiara (FS)

## Pembagian tugas

| Langkah | Siapa |
|---|---|
| Unggah foto, hitung SHA-256, tolak berkas duplikat (`409 DUPLICATE_RECEIPT`) **sebelum** memanggil AI | Backend |
| Baca struk (Gemini) → nama, jumlah, satuan, info nota, kualitas foto | **Layanan AI** |
| Saran `product_id` dari model pencocokan nama + tanda `issues` per baris | **Layanan AI** |
| Validasi skema, pencocokan final (persis → alias → saran AI → kemiripan), `needs_review` vs auto-apply, konfirmasi, stok masuk | Backend |
| Menampilkan baris bermasalah dan form koreksi | Frontend |

## Request (dikirim backend)

```
POST {AI_SERVICE_URL}            # mis. https://<host>/api/v1/scan-receipt
Content-Type: multipart/form-data
X-API-Key: <AI_SERVICE_API_KEY>  # hanya bila diisi di kedua sisi
```

| Field | Isi |
|---|---|
| `image` | File foto JPEG/PNG/WebP, maks. 8 MB |
| `catalog` | String JSON barang aktif: `[{ "id", "code", "name", "unit", "aliases": [] }]` |

`product_id` pada respons selalu berisi **`id`** dari katalog. Model AE dilatih dengan `code` (`BRG-xxx`), jadi `code` harus ikut dikirim.

## Respons sukses (HTTP 200)

```json
{
  "status": "ok",
  "supplier_name": "SUMBER REZEKI GROSIR",
  "receipt_number": "SR-88412",
  "receipt_date": "2026-12-12",
  "total_amount": 501100,
  "quality": { "is_blurry": false, "is_cropped": false, "notes": null },
  "items": [
    {
      "line_no": 3,
      "raw_text": "INDM GRG ORI 30 BKS 84.000",
      "raw_name": "INDM GRG ORI",
      "raw_quantity": 30,
      "raw_unit": "bungkus",
      "raw_unit_original": "BKS",
      "ai_confidence": 0.98,
      "product_id": "<uuid barang>",
      "match_confidence": 0.93,
      "issues": []
    }
  ],
  "warnings": [],
  "needs_review": false,
  "image_sha256": "9b74c989...",
  "model": "gemini-3.1-flash-lite+char_2_4",
  "request_id": "3f2a9c1b-7d4"
}
```

**Field yang dibaca backend** (`aiResponseSchema.js`): `status`, `supplier_name`, `receipt_number`, `receipt_date`, `error_code`, `quality.is_blurry`, `quality.is_cropped`, `items[].raw_name`, `raw_quantity`, `raw_unit`, `product_id`, `match_confidence`, `ai_confidence`.

**Field tambahan dari AE** (diabaikan validator backend, berguna untuk UI dan log): `line_no`, `raw_text`, `raw_unit_original`, `issues`, `warnings`, `needs_review`, `total_amount`, `quality.notes`, `image_sha256`, `model`, `request_id`.

### Aturan nilai

- `raw_name` / `raw_quantity` bernilai `null` bila tidak terbaca. AI tidak menebak, dan backend menandainya `NAME_UNREADABLE` / `QUANTITY_UNREADABLE`.
- `raw_quantity` berupa angka apa adanya dari struk, bisa pecahan (2.5 kg). Backend menolak pecahan (`QUANTITY_INVALID`), sehingga penjaga harus memutuskan.
- `raw_unit` diisi **ejaan satuan katalog** bila satuan struk adalah sinonimnya (`BKS`→`bungkus`, `SST`→`sachet`, `BTL`→`botol`), supaya pengecekan satuan literal di backend tidak salah. Satuan kemasan (dus, renceng, karton, karung, ...) **tidak** diubah, dan teks aslinya selalu ada di `raw_unit_original`.
- `product_id` hanya diisi bila keyakinan model ≥ ambang hasil pelatihan (saat ini **0.60**). Backend sendiri baru memakai saran ini bila `match_confidence` ≥ **0.86** (lihat "Perlu disepakati").
- `match_confidence` = 1.0 untuk nama/alias persis, selain itu probabilitas model.

### Kode `issues` per item (tambahan AE)

Nama disamakan dengan `matcher.js` backend bila artinya sama.

| Kode | Arti |
|---|---|
| `NAME_UNREADABLE` | Nama tidak terbaca |
| `QUANTITY_UNREADABLE` | Jumlah tidak terbaca |
| `QUANTITY_INVALID` | Jumlah ≤ 0 |
| `QUANTITY_NOT_INTEGER` | Jumlah pecahan (stok backend bilangan bulat) |
| `NO_MATCH` | Tidak ada saran produk di atas ambang |
| `LOW_CONFIDENCE` | Bacaan baris kurang jelas (`ai_confidence` < 0.7) |
| `UNIT_MISMATCH` | Satuan dikenal tapi beda dengan katalog (mis. `pcs` vs `bungkus`) |
| `UNIT_CONVERSION_NEEDED` | Satuan kemasan grosir (dus, renceng, karton, karung, bal, peti, pak, lusin) |
| `UNIT_UNRECOGNIZED` | Satuan tidak dikenal, sering karena terpotong (`s`, `b`) |
| `DUPLICATE_PRODUCT` | Produk sama muncul lebih dari sekali di satu struk |

`warnings` (level struk): `TOTAL_MISSING` (total tidak terbaca, sering tanda struk terpotong), `POSSIBLY_CROPPED`, `BLURRY`.

## Respons gagal terkendali (HTTP 200)

```json
{ "status": "failed", "error_code": "NOT_A_RECEIPT",
  "error_message": "Foto yang diunggah bukan struk pembelian.", "items": [], "needs_review": true }
```

| `error_code` | Kapan |
|---|---|
| `NOT_A_RECEIPT` | Bukan struk (spanduk, QRIS, selfie, ...) |
| `IMAGE_UNREADABLE` | Terlalu buram, gelap, atau terpotong parah |
| `NO_ITEMS_FOUND` | Struk terbaca tapi tidak ada baris barang |

Backend mengubah semua `status: "failed"` menjadi `422 AI_EXTRACTION_FAILED` dengan fallback input manual.

## Error HTTP (backend memetakan semua non-2xx ke `502 AI_UNAVAILABLE`)

| HTTP | Kapan |
|---|---|
| 400 | Format/ukuran gambar salah, `catalog` bukan JSON array valid |
| 401 | `X-API-Key` salah |
| 429 | Kuota Gemini habis |
| 503 | Gemini gagal/penuh setelah 3 kali percobaan |
| 504 | Gemini tidak merespons dalam `GEMINI_TIMEOUT_SECONDS` (25 dtk per percobaan) |

## Perlu disepakati dengan FS (Tiara)

1. **Timeout.** `AI_TIMEOUT_MS` backend = 20 000 ms. Respons normal sekitar 3–6 detik, tetapi saat Gemini penuh bisa 15–46 detik karena retry. Usul: `AI_TIMEOUT_MS=60000`, dan frontend menampilkan "sedang memproses".
2. **Ambang saran AI.** Backend memakai saran `product_id` dari AE hanya bila `match_confidence ≥ 0.86`, sedangkan AE sudah menerapkan ambang hasil pelatihan (0.60, dipilih agar 0 barang asing lolos). Pada 20 struk uji semua saran AE kebetulan ≥ 0.86, tapi untuk singkatan baru bisa saja tidak. Usul: backend memakai saran AE bila `product_id` terisi, atau menurunkan ambangnya, tetap dengan `needs_review` bila ada `issues`.
3. **Auto-apply.** `RECEIPT_AUTO_APPLY=true` membuat stok langsung bertambah tanpa konfirmasi bila semua baris cocok. Ini berbeda dari rencana AE ("AI tidak mengubah stok sebelum dikonfirmasi"). Usul: auto-apply hanya bila `needs_review` dari AE juga `false`, atau matikan untuk demo.
4. **Satuan.** Satuan resmi backend (`seed.js`, keputusan 1b-E) berbeda dari file DS untuk BRG-002 (`botol` vs `pouch`) dan BRG-018 (`bungkus` vs `pcs`). AE memakai versi backend.
5. **Dokumen `KONTRAK-AI.md`** belum ada di repo. Mohon diunggah supaya bisa dicocokkan.
