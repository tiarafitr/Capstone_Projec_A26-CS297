import { query } from '../db.js';
import { Errors } from '../lib/errors.js';

export async function listCategories() {
  const { rows } = await query(
    `SELECT c.id, c.name, count(p.id)::int AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id AND p.is_active
      GROUP BY c.id, c.name
      ORDER BY c.name`
  );
  return rows;
}

export async function createCategory({ name }) {
  const n = String(name || '').trim();
  if (!n) throw Errors.validation('Nama kategori wajib diisi.', { field: 'name' });
  try {
    const { rows } = await query(
      `INSERT INTO categories (name) VALUES ($1) RETURNING id, name`,
      [n]
    );
    return rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw Errors.conflict('DUPLICATE_CATEGORY', 'Kategori dengan nama itu sudah ada.');
    }
    throw err;
  }
}

export async function updateCategory(id, { name }) {
  const n = String(name || '').trim();
  if (!n) throw Errors.validation('Nama kategori wajib diisi.', { field: 'name' });
  try {
    const { rows } = await query(
      `UPDATE categories SET name = $1 WHERE id = $2 RETURNING id, name`,
      [n, id]
    );
    if (rows.length === 0) throw Errors.notFound('Kategori');
    return rows[0];
  } catch (err) {
    if (err.code === '23505') {
      throw Errors.conflict('DUPLICATE_CATEGORY', 'Kategori dengan nama itu sudah ada.');
    }
    throw err;
  }
}

export async function deleteCategory(id) {
  // Masih dipakai barang (aktif)? tolak.
  const used = await query(
    `SELECT count(*)::int AS n FROM products WHERE category_id = $1 AND is_active`,
    [id]
  );
  if (used.rows[0].n > 0) {
    throw Errors.conflict('CATEGORY_IN_USE', 'Kategori masih dipakai barang aktif.');
  }
  const { rowCount } = await query('DELETE FROM categories WHERE id = $1', [id]);
  if (rowCount === 0) throw Errors.notFound('Kategori');
  return { ok: true };
}

/**
 * Selesaikan category_id dari body product:
 *   - category_id diberikan -> validasi ada (422 CATEGORY_NOT_FOUND)
 *   - category_name diberikan -> cari / buat
 *   - keduanya kosong -> null
 * category_id menang bila keduanya ada (K-04).
 */
export async function resolveCategoryForProduct(client, { category_id, category_name }) {
  if (category_id) {
    const { rows } = await client.query('SELECT id FROM categories WHERE id = $1', [category_id]);
    if (rows.length === 0) throw Errors.unprocessable('CATEGORY_NOT_FOUND', 'Kategori tidak ditemukan.');
    return category_id;
  }
  if (category_name && String(category_name).trim()) {
    const name = String(category_name).trim();
    // Cari dulu (case/format-insensitive via name_key), buat bila belum ada.
    const found = await client.query(
      `SELECT id FROM categories WHERE name_key = normalize_name_key($1::text)`,
      [name]
    );
    if (found.rows.length > 0) return found.rows[0].id;
    const created = await client.query(
      `INSERT INTO categories (name) VALUES ($1) RETURNING id`,
      [name]
    );
    return created.rows[0].id;
  }
  return null;
}
