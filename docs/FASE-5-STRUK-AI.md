# Fase 5 — Pindai struk + AI (mock): bukti DoD

Verifikasi pada PostgreSQL asli (`warung_test`). Uji: `test/matcher.test.js` (**12 lulus**) + `test/c-receipts.test.js` (**22 lulus**). Dikerjakan penuh dengan `AI_PROVIDER=mock`; jalur `http` diuji terhadap **server HTTP tiruan** (bukan layanan AE).

## Alur
`POST /api/v1/receipts` (unggah `image`) → **SHA-256 berkas SEBELUM AI** → cek duplikat berkas (scan hidup) → **AI di luar transaksi DB** (`AI_TIMEOUT_MS`) → validasi `aiResponseSchema` → matcher → simpan scan+items → keputusan `confirmed` (auto-apply) / `needs_review`.

Endpoint: `GET /receipts`, `GET /receipts/:id`, `GET /receipts/:id/image` (butuh Authorization), `PATCH /receipts/:id/items/:itemId`, `POST /receipts/:id/rematch`, `POST /receipts/:id/confirm`, `POST /receipts/:id/reject`.

## Mock skenario (benar-benar jalan & diuji)
- **review**: 3 cocok + 1 tidak terdaftar → `needs_review`, stok **tidak berubah**.
- **clean**: 3 cocok → `confirmed`, `auto_applied:true`, stok langsung bertambah.
- **fail**: `422 AI_EXTRACTION_FAILED`, scan `failed`, stok tidak berubah.

## SHA-256 & duplikat
- Hash dihitung **sebelum** AI. Berkas sama pada scan hidup (`processing/needs_review/confirmed`) → `409 DUPLICATE_RECEIPT`, **AI tidak dipanggil** (diuji dengan `aiStats.callCount`).
- Setelah scan **rejected**, foto sama boleh diunggah lagi (diuji).

## Kegagalan AI (semua: `details.fallback="manual_stock_in"` + `details.scan_id`, scan `failed`, stok terbukti tidak berubah)
| Kondisi | Status | Kode |
|---|---|---|
| timeout | 504 | `AI_TIMEOUT` |
| HTTP 500 / tak terjangkau | 502 | `AI_UNAVAILABLE` |
| respons melanggar skema | 502 | `AI_INVALID_RESPONSE` |
| status failed dari AI | 422 | `AI_EXTRACTION_FAILED` |
| items kosong | 422 | `NO_ITEMS_DETECTED` |

Field tak dikenal di respons AI **diabaikan** (skenario `extra_fields` → 201). `ai_raw` & `ai_duration_ms` **selalu** tersimpan (termasuk gagal; untuk timeout/unavailable `ai_raw` boleh null karena AI tak menjawab, `ai_duration_ms` tetap ada).

## matcher.js
Urutan: **nama persis → alias → petunjuk product_id AI (hanya `match_confidence>=0.86`) → kemiripan nama**. Cocok otomatis hanya bila skor `>=0.86` **dan** unggul jelas dari kandidat kedua (`MARGIN 0.1`).
- D iuji eksplisit: **Surya 12 vs 16** dan **25g vs 65g** tidak pernah cocok otomatis (ambigu).
- `"1.000"` → `QUANTITY_INVALID` (bukan 1000).
- Kode issues §3C: `NO_MATCH`, `AMBIGUOUS_MATCH`, `QUANTITY_INVALID`, `UNIT_MISMATCH`, `PRODUCT_INACTIVE`.

## Sidik isi & duplikat isi
- `content_fingerprint` = nomor+pemasok+tanggal bila terbaca; kalau tidak tanggal+daftar barang&jumlah; dibandingkan dalam `RECEIPT_DUPLICATE_LOOKBACK_DAYS`.
- Cocok dengan struk `confirmed` → ditahan (`needs_review`, `duplicate_of`). Penjaga menyetujui → **403**; pemilik perlu `acknowledge_duplicate:true` → lolos.

## Keputusan & aksi
- Auto: semua baris matched + tidak diduga ganda + foto tak buram/terpotong + `RECEIPT_AUTO_APPLY=true` → `confirmed`, stok bertambah.
- Selain itu `needs_review`, stok **tidak** berubah sampai confirm.
- PATCH item (product_id/quantity/verified/skip), rematch, confirm (aman diulang `meta.replayed`; `422 SCAN_NOT_READY` + `details.open_items`; `422 SCAN_EMPTY`), reject.
- **Alias belajar**: nama struk yang dipetakan saat confirm disimpan ke `product_aliases`; pindai berikutnya langsung `match_method='alias'` (diuji dua kali pindai).

## Unggahan
`400 IMAGE_REQUIRED`, `413 IMAGE_TOO_LARGE` (>8 MB), `415 UNSUPPORTED_IMAGE`. `GET /receipts/:id/image` tanpa Authorization → 401.

## Jalur http — SESUAI KONTRAK-AI.md §Request (5a-1)
`POST {AI_SERVICE_URL}` dengan `Content-Type: multipart/form-data`:
- field **`image`** = berkas foto struk (JPEG/PNG/WebP);
- field **`catalog`** = string JSON `[{ id, code, name, unit, aliases }]` dari **barang aktif** (aliases dari `product_aliases`);
- header **`X-API-Key`** dikirim **hanya** bila `AI_SERVICE_API_KEY` terisi (bukan `Authorization: Bearer`).

Diuji terhadap server HTTP tiruan yang **meng-assert isi permintaan** (bukan sekadar 200→201):
- `content-type` multipart;
- field `image` berisi byte gambar (PNG signature `89504e47`);
- field `catalog` bisa `JSON.parse`, memuat **17 barang**, tiap entri ber-kunci `id/code/name/unit/aliases`, dan alias (`Gula Kiloan`) ikut terkirim;
- `X-API-Key` ada saat env diisi, **tidak ada** saat kosong.
- Server tiruan HTTP 500 → `502 AI_UNAVAILABLE`.

## Quality flags (5a-2)
`quality: { is_blurry, is_cropped }` dari AI. **`is_blurry:true` atau `is_cropped:true` → `needs_review` + `auto_applied:false` meski semua baris matched & tidak diduga ganda**; flag muncul di `quality_flags` pada respons. Diuji untuk kedua flag.

## Issue tambahan (5a-3)
- **`NAME_UNREADABLE` / `QUANTITY_UNREADABLE`**: AI mengirim `raw_name`/`raw_quantity` `null` (kontrak "jangan ditebak") → baris **ditandai**, tidak ditebak backend (produk/quantity dibiarkan kosong), scan `needs_review`. `raw_name:null` dianggap sah (bukan `AI_INVALID_RESPONSE`); tipe salah (mis. angka) tetap invalid.
- **`UNIT_MISMATCH`**: struk menulis satuan beda (mis. "DUS" untuk Le Minerale bersatuan "botol") → produk terpetakan tapi `UNIT_MISMATCH`, **quantity tidak dikonversi otomatis** (penjaga mengisi jumlah dalam satuan barang). Diuji.

## DoD
`c-receipts.test.js` & `matcher.test.js` hijau; berkas ditutup cek saldo = buku besar (`v_stock_mismatch` kosong). Total suite: **110 lulus**.
