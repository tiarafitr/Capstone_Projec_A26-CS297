# Fase 2 — Auth & hak akses: bukti DoD

Verifikasi pada PostgreSQL asli (`warung_test`, hanya migrate — tanpa data demo). JWT secret uji di env.

## Endpoint
| Metode | Path | Akses | Keterangan |
|---|---|---|---|
| POST | `/api/v1/auth/login` | publik | `identifier` = username **atau** email, case-insensitive; mengembalikan `token`, `user.permissions`, `user.home`. |
| GET | `/api/v1/auth/me` | login | Profil. Status akun dibaca **segar** dari DB tiap request. |
| POST | `/api/v1/auth/change-password` | login | Butuh sandi lama; sandi baru ≥ 8 karakter. |
| GET/POST/PATCH/DELETE | `/api/v1/users[/:id]` | **pemilik** | Kelola akun; penjaga 403. |

## Aturan yang dipenuhi
- **Case-insensitive**: kolom `citext` (username & email); login `PEMILIK` → berhasil.
- **Pesan seragam**: akun tak dikenal & sandi salah → `INVALID_CREDENTIALS` dengan pesan identik (+ hash dummy agar waktu serupa).
- **Lock 5×/15 menit**: percobaan gagal ke-5 memasang `locked_until`; login berikutnya (sandi benar pun) → **`429 ACCOUNT_LOCKED`** + `details.retry_after_seconds` (2a-1: sesuai API.md; tidak ada 423 di kontrak).
- **Status akun segar**: token akun yang dinonaktifkan di tengah sesi → **`401 ACCOUNT_INACTIVE`** (2a-2: "sesi habis → ke /login"). `403 ACCOUNT_INACTIVE` hanya dipakai SAAT LOGIN.
- **Middleware peran**: `requireRole('owner')` menolak penjaga `403 FORBIDDEN`; pemilik lolos.
- **LAST_OWNER**: pemilik aktif terakhir tidak bisa dinonaktifkan/diturunkan (`409`); bila ada pemilik lain, boleh.
- **Ganti sandi**: sandi lama salah `401`; berhasil → login ulang dengan sandi baru berhasil.
- **Token**: JWT `HS256`, `sub` + `role`, kedaluwarsa dari `JWT_EXPIRES_IN`.

## Koreksi bug nyata (ditemukan saat uji)
Percobaan gagal semula dibungkus `withTransaction` sehingga `UPDATE failed_login_count` ikut **ROLLBACK** saat throw — account lock tidak pernah tersimpan (uji gagal: status 200). Diperbaiki: pencatatan kegagalan di luar transaksi (autocommit) agar tetap COMMIT walau respons error.

## Uji kunci yang diwajibkan (2a)
- `4 gagal → gagal ke-5 MENGUNCI (429) → login benar saat terkunci tetap 429 → setelah kunci lewat login benar berhasil & failed_login_count kembali 0`. Assert **status code eksplisit** (429/401/403), bukan hanya `error.code`.

## Output uji (terpasang)
```
✓ test/a-auth.test.js (12 tests)
✓ test/a-schema.test.js (10 tests)
✓ test/1b-validation.test.js (9 tests)
✓ test/1b-seed.test.js (6 tests)
Test Files  4 passed (4)
     Tests  37 passed (37)
```

## Smoke nyata (server boot)
`GET /health` → `{"status":"ok","database":"ok"}`; login dengan akun seed pemilik (username case-insensitive) → token + `permissions[]` + `home=/dashboard`.

## Catatan
- `JWT_SECRET` wajib; tanpa itu `signToken` gagal jelas (`JWT_SECRET_MISSING`).
- Endpoint `/users` memakai `FOR UPDATE` + hitung pemilik aktif lain untuk LAST_OWNER. Penjaga tidak punya izin `users.manage`.
- Frontend (Fase 7) akan membangun menu dari `permissions`/`home` ini; **belum ditulis** (menunggu ekspor Figma, 1b-D).
