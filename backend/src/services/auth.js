import bcrypt from 'bcrypt';
import { query, withTransaction } from '../db.js';
import { signToken } from '../lib/jwt.js';
import { Errors } from '../lib/errors.js';
import { permissionsFor, homeFor } from '../lib/permissions.js';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

function publicUser(u) {
  return {
    id: u.id,
    full_name: u.full_name,
    username: u.username,
    email: u.email,
    role: u.role,
    permissions: permissionsFor(u.role),
    home: homeFor(u.role),
  };
}

/**
 * Login. Username ATAU email, case-insensitive (kolom citext).
 * - Akun tak dikenal & sandi salah → pesan yang SAMA (anti-enumerasi).
 * - 5 kali gagal beruntun → kunci 15 menit (ACCOUNT_LOCKED + retry_after_seconds).
 * - Akun nonaktif → ACCOUNT_INACTIVE (hanya setelah kredensial benar? lihat catatan).
 */
export async function login({ identifier, password }) {
  const id = String(identifier || '').trim();
  const pw = String(password || '');

  // Catatan penting: pencatatan percobaan gagal harus COMMIT walaupun responsnya
  // error. Karena itu tidak dibungkus withTransaction (yang akan ROLLBACK saat
  // throw). Setiap UPDATE di bawah autocommit.
  const { rows } = await query(
    `SELECT * FROM users WHERE username = $1 OR email = $1 LIMIT 1`,
    [id]
  );

  // Akun tidak dikenal: perbandingan hash dummy agar waktu respons serupa.
  if (rows.length === 0) {
    await bcrypt.compare(pw, '$2b$10$CwTycUXWue0Thq9StjUM0uJ8Dk2QkQq9j0mL0mL0mL0mL0mL0mL0m');
    throw Errors.invalidCredentials();
  }

  const user = rows[0];
  const now = new Date();

  // Terkunci?
  if (user.locked_until && new Date(user.locked_until) > now) {
    const retry = Math.ceil((new Date(user.locked_until) - now) / 1000);
    throw Errors.accountLocked(retry);
  }

    const ok = await bcrypt.compare(pw, user.password_hash);

  if (!ok) {
    const failed = user.failed_login_count + 1;
    if (failed >= MAX_FAILED) {
      const lockUntil = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000);
      await query(
        'UPDATE users SET failed_login_count = 0, locked_until = $1 WHERE id = $2',
        [lockUntil, user.id]
      );
      throw Errors.accountLocked(LOCK_MINUTES * 60);
    }
    await query('UPDATE users SET failed_login_count = $1 WHERE id = $2', [failed, user.id]);
    throw Errors.invalidCredentials();
  }

  // Kredensial benar. Akun nonaktif ditolak.
  if (!user.is_active) {
    throw Errors.accountInactive();
  }

  // Reset counter & kunci.
  await query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = $1', [
    user.id,
  ]);

  const token = signToken({ sub: user.id, role: user.role });
  return { token, user: publicUser(user) };
}

export async function me(userId) {
  const { rows } = await query(
    'SELECT id, full_name, username, email, role, is_active FROM users WHERE id = $1',
    [userId]
  );
  if (rows.length === 0) throw Errors.unauthenticated();
  if (!rows[0].is_active) throw Errors.accountInactive();
  return publicUser(rows[0]);
}

/**
 * Ganti sandi sendiri: butuh sandi lama.
 */
export async function changePassword(userId, { currentPassword, newPassword }) {
  if (!newPassword || String(newPassword).length < 8) {
    throw Errors.validation('Kata sandi baru minimal 8 karakter.', { field: 'newPassword' });
  }
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT id, password_hash FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (rows.length === 0) throw Errors.unauthenticated();
    const ok = await bcrypt.compare(String(currentPassword || ''), rows[0].password_hash);
    if (!ok) throw Errors.invalidCredentials();
    const hash = await bcrypt.hash(String(newPassword), 10);
    await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, userId]);
    return { ok: true };
  });
}
