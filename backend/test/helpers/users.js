import bcrypt from 'bcrypt';
import { q } from './db.js';

/** Buat user uji langsung di DB (untuk test mandiri, tidak bergantung seed). */
export async function createTestUser({ username, password, role = 'keeper', isActive = true, email = null }) {
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await q(
    `INSERT INTO users (full_name, username, email, password_hash, role, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, username, role, is_active`,
    [`Test ${username}`, username, email, hash, role, isActive]
  );
  return rows[0];
}

export async function deleteUser(id) {
  await q('DELETE FROM users WHERE id = $1', [id]);
}
