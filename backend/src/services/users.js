import bcrypt from 'bcrypt';
import { query, withTransaction } from '../db.js';
import { Errors } from '../lib/errors.js';

const PUBLIC_COLS = 'id, full_name, username, email, role, is_active, created_at, updated_at';

export async function listUsers() {
  const { rows } = await query(`SELECT ${PUBLIC_COLS} FROM users ORDER BY created_at`);
  return rows;
}

export async function createUser({ full_name, username, email, password, role }) {
  if (!full_name || !username || !password) {
    throw Errors.validation('full_name, username, password wajib diisi.');
  }
  if (!['owner', 'keeper'].includes(role)) {
    throw Errors.validation('role harus owner atau keeper.', { field: 'role' });
  }
  if (String(password).length < 8) {
    throw Errors.validation('Kata sandi minimal 8 karakter.', { field: 'password' });
  }
  const hash = await bcrypt.hash(String(password), 10);
  try {
    const { rows } = await query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${PUBLIC_COLS}`,
      [full_name, username, email || null, hash, role]
    );
    return rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw Errors.conflict('USERNAME_TAKEN', 'Username atau email sudah dipakai.');
    }
    throw err;
  }
}

/**
 * Hitung jumlah pemilik aktif LAIN (selain userId).
 */
async function otherActiveOwners(client, userId) {
  const { rows } = await client.query(
    `SELECT count(*)::int AS n FROM users
      WHERE role = 'owner' AND is_active = true AND id <> $1`,
    [userId]
  );
  return rows[0].n;
}

export async function updateUser(id, patch) {
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (rows.length === 0) throw Errors.notFound('Pengguna');
    const current = rows[0];

    const nextRole = patch.role ?? current.role;
    const nextActive = patch.is_active ?? current.is_active;

    // Penjaga LAST_OWNER: jangan sampai tidak ada pemilik aktif tersisa.
    const demoting = current.role === 'owner' && (nextRole !== 'owner' || nextActive === false);
    if (demoting) {
      const others = await otherActiveOwners(client, id);
      if (others === 0) throw Errors.lastOwner();
    }

    const fields = [];
    const params = [];
    let i = 1;
    const setField = (col, val) => {
      fields.push(`${col} = $${i++}`);
      params.push(val);
    };
    if (patch.full_name !== undefined) setField('full_name', patch.full_name);
    if (patch.email !== undefined) setField('email', patch.email || null);
    if (patch.role !== undefined) setField('role', patch.role);
    if (patch.is_active !== undefined) setField('is_active', patch.is_active);
    if (patch.password !== undefined) {
      if (String(patch.password).length < 8) {
        throw Errors.validation('Kata sandi minimal 8 karakter.', { field: 'password' });
      }
      setField('password_hash', await bcrypt.hash(String(patch.password), 10));
    }

    if (fields.length === 0) return sanitize(current);

    params.push(id);
    const { rows: updated } = await client.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${i} RETURNING ${PUBLIC_COLS}`,
      params
    );
    return updated[0];
  });
}

export async function deactivateUser(id) {
  return updateUser(id, { is_active: false });
}

function sanitize(u) {
  const { password_hash, ...rest } = u;
  void password_hash;
  return rest;
}
