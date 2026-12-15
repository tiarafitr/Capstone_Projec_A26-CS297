# Serah Terima Backend → Tim Frontend

Backend POS Warung Bang Jack (Express + PostgreSQL) sudah siap dipakai frontend.
Dokumen ini menangkap semua yang tim frontend butuhkan untuk integrasi.

- **Base URL (dev):** `http://localhost:4000/api/v1`
- **Base URL (produksi):** `https://<domain-backend>/api/v1` (isi sesuai deploy)
- Koleksi request siap-jalan: **`docs/api-collection.http`** (VS Code REST Client), urut A→F.

---

## 1. Autentikasi

- `POST /auth/login` body `{ identifier, password }` → `{ data: { token, user } }`.
  `identifier` = username **atau** email (case-insensitive).
- Semua endpoint selain `/auth/login` & `/health` butuh header:
  `Authorization: Bearer <token>`.
- `user` memuat `{ id, full_name, username, email, role, permissions[], home }`.
  Gunakan `home` untuk redirect setelah login (`/dashboard` untuk pemilik, `/sales/new` untuk penjaga)
  dan `permissions` untuk menyembunyikan menu.

Akun seed (jika `npm run db:seed`):
| peran | username | password |
|---|---|---|
| pemilik | `pemilik` | `owner12345` |
| penjaga | `penjaga` | `keeper12345` |

---

## 2. Bentuk respons

**Sukses**
```json
{ "data": <objek|array>, "meta": { } }
```
`meta` opsional (mis. `{ "warnings": [...] }` saat `SELL_BELOW_BUY`, `{ "replayed": true }` saat konfirmasi ulang, `{ "has_data": false }`).

**Gagal**
```json
{ "error": { "code": "INSUFFICIENT_STOCK", "message": "...", "details": { } } }
```
`details` opsional dan bentuknya bergantung kode (lihat tabel).

---

## 3. Tabel kode error → arti → tindakan frontend

| Status | code | Arti | Tindakan frontend |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Body/query tidak valid (`details[]` berisi `{in, field, message}`) | Tandai field terkait, tampilkan pesan |
| 400 | `INVALID_PERIOD` | Tanggal format salah / `from > to` / periode > 366 hari | Perbaiki filter tanggal |
| 400 | `IMAGE_REQUIRED` | Tidak ada berkas `image` | Minta unggah foto |
| 401 | `UNAUTHENTICATED` | Tidak ada header `Authorization` sama sekali | Arahkan ke halaman login |
| 401 | `TOKEN_EXPIRED` | Token kedaluwarsa | Hapus token, arahkan ke login |
| 401 | `INVALID_TOKEN` | Token rusak/tanda tangan salah | Hapus token, arahkan ke login |
| 401 | `ACCOUNT_INACTIVE` | Token valid tapi akun dinonaktifkan | Arahkan ke login + pesan "akun nonaktif" |
| 401 | `INVALID_CREDENTIALS` | Login salah | Tampilkan pesan, jangan bocorkan apakah user ada |
| 403 | `ACCOUNT_INACTIVE` | (saat login) akun nonaktif tapi sandi benar | Pesan akun nonaktif |
| 403 | `FORBIDDEN` | Peran tidak berhak (penjaga↔pemilik) | Sembunyikan/disable aksi, arahkan |
| 404 | `NOT_FOUND` | Sumber daya tidak ada / bukan milik penjaga | Muat ulang daftar |
| 409 | `DUPLICATE_RECEIPT` | Foto struk sudah pernah dipindai (SHA-256 / sidik isi) | Tawarkan buka scan lama; `details.existing_scan_id` |
| 409 | `DUPLICATE_PRODUCT` / `DUPLICATE_CATEGORY` / `DUPLICATE_CODE` / `USERNAME_TAKEN` | Nama/kode/username sudah ada | Tandai field duplikat |
| 409 | `LAST_OWNER` | Tidak boleh menonaktifkan pemilik terakhir | Jelaskan aturan |
| 409 | `SALE_ALREADY_COMPLETED` / `SALE_CANCELLED` | Penjualan sudah final | Muat ulang detail |
| 409 | `SCAN_FINALIZED` / `SCAN_REJECTED` / `SCAN_ALREADY_CONFIRMED` | Scan sudah final | Muat ulang |
| 413 | `IMAGE_TOO_LARGE` | Gambar > 8 MB | Kompres/unggah ulang |
| 415 | `UNSUPPORTED_IMAGE` | Bukan JPEG/PNG/WebP | Unggah format benar |
| 422 | `INSUFFICIENT_STOCK` | Stok tidak cukup (`details` memuat produk kurang) | Tampilkan stok tersedia, jumlah disesuaikan |
| 422 | `PAYMENT_INSUFFICIENT` | Tunai < total (`details.shortfall`) | Tampilkan kekurangan |
| 422 | `PAYMENT_AMOUNT_MISMATCH` | Nominal bayar non-tunai tidak cocok | Sinkronkan nominal |
| 422 | `PRODUCT_INACTIVE` | Barang dinonaktifkan | Hapus dari keranjang |
| 422 | `PRODUCT_NOT_FOUND` | Produk tidak ada | Muat ulang katalog |
| 422 | `SCAN_NOT_READY` | Masih ada item belum diputuskan (`details.open_items[]` = id item) | Minta tinjau item tersebut |
| 422 | `SCAN_EMPTY` | Scan tanpa item | Tolak/ulang foto |
| 422 | `AI_EXTRACTION_FAILED` / `NO_ITEMS_DETECTED` | AI gagal membaca / tak ada barang | `details.fallback = "manual_stock_in"` → arahkan ke stok masuk manual |
| 429 | `ACCOUNT_LOCKED` | Terlalu banyak login gagal (`details.retry_after_seconds`) | Tampilkan hitung mundur |
| 502 | `AI_UNAVAILABLE` / `AI_INVALID_RESPONSE` | Layanan AI down / respons tak sesuai skema | `details.fallback = "manual_stock_in"` |
| 504 | `AI_TIMEOUT` | AI melewati batas waktu | `details.fallback = "manual_stock_in"` (coba lagi / manual) |

> Kegagalan AI selalu menyertakan `error.details.{ fallback: "manual_stock_in", scan_id }` dan
> scan tersimpan berstatus `failed`. Stok **tidak** berubah.

---

## 4. Yang TIDAK dikirim ke penjaga

- `buy_price` **tidak muncul** di `GET /products` / `GET /products/:id` untuk peran penjaga.
  Gunakan pemilik untuk menyunting harga beli.
- `gross_profit` **tidak muncul** di `GET /dashboard` untuk penjaga, dan dashboard penjaga
  **tidak** memuat data kasir lain (hanya `my_sales_today`, `my_pending_sales`).
- `GET /reports/sales` khusus pemilik → penjaga menerima `403 FORBIDDEN`.

---

## 5. Yang WAJIB dikirim frontend

| Kapan | Header/field | Alasan |
|---|---|---|
| `POST /sales` | header **`Idempotency-Key`** (unik per transaksi) | Mencegah penjualan ganda saat jaringan ulang |
| `POST /stock/in` dan `POST /stock/adjustments` | field body **`request_id`** (unik) | Idempoten, aman diulang |
| `POST /receipts/:id/confirm` saat struk diduga duplikat | body **`acknowledge_duplicate: true`** | **Hanya pemilik**; penjaga ditolak 403 |
| `POST /receipts` | `multipart/form-data` field **`image`** | Berkas foto struk (JPEG/PNG/WebP ≤ 8 MB) |
| `GET /receipts/:id/image` | header `Authorization` | Gambar tidak publik; ambil via `fetch` + header, jangan `<img src>` langsung |

---

## 6. Endpoint ringkas

| Method | Path | Peran | Catatan |
|---|---|---|---|
| POST | `/auth/login` | publik | |
| GET | `/auth/me` | semua | |
| POST | `/auth/change-password` | semua | |
| GET/POST | `/categories` | pemilik buat; lihat semua | |
| PATCH/DELETE | `/categories/:id` | pemilik | DELETE = nonaktif |
| GET | `/products` | semua | penjaga tanpa `buy_price` |
| GET | `/products/:id` | semua | |
| POST/PATCH/DELETE | `/products[/:id]` | pemilik | DELETE = nonaktif |
| GET | `/stock` | pemilik | |
| POST | `/stock/in` | pemilik | butuh `request_id` |
| POST | `/stock/adjustments` | pemilik | butuh `request_id` |
| GET | `/stock/movements` | pemilik | |
| POST | `/receipts` | semua | multipart `image` |
| GET | `/receipts`, `/receipts/:id`, `/receipts/:id/image` | semua | image butuh auth |
| PATCH | `/receipts/:id/items/:itemId` | semua | `{ product_id?, quantity?, verified?, skip? }` |
| POST | `/receipts/:id/rematch` | semua | |
| POST | `/receipts/:id/confirm` | semua | aman diulang |
| POST | `/receipts/:id/reject` | semua | |
| POST | `/sales/preview` | penjaga | tanpa simpan |
| POST | `/sales` | penjaga | **Idempotency-Key** |
| GET | `/sales`, `/sales/:id` | penjaga (miliknya) | |
| POST | `/sales/:id/confirm-payment` | penjaga | |
| POST | `/sales/:id/cancel` | penjaga | |
| GET | `/dashboard` | semua | bentuk per peran |
| GET | `/reports/sales` | **pemilik** | |
| GET/POST | `/users` | pemilik | |
| PATCH/DELETE | `/users/:id` | pemilik | |

---

## 7. Contoh penting

### Pindai struk (multipart)
```
POST /receipts
Authorization: Bearer <token>
Content-Type: multipart/form-data

image = <berkas foto>
```
Respons `201`:
```json
{ "data": { "id": "...", "status": "needs_review", "auto_applied": false,
  "quality_flags": [],
  "items": [ { "id": "...", "raw_name": "Indomie Goreng Original", "status": "matched",
               "quantity": 10, "product_id": "...", "issues": [] } ] },
  "meta": { "replayed": false } }
```
Struk bersih → `status: "confirmed"`, `auto_applied: true` (stok langsung bertambah).

### Penjualan (Idempotency-Key)
```
POST /sales
Authorization: Bearer <token>
Idempotency-Key: 7f2c...-uuid
Content-Type: application/json
```
```json
{ "items": [{ "product_id": "...", "quantity": 2 }],
  "payment_method": "cash", "amount_paid": 10000, "confirm_payment": true }
```
