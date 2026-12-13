import { query, withTransaction } from '../db.js';
import { Errors } from '../lib/errors.js';
import { normalizeName } from '../lib/normalize.js';
import { resolveCategoryForProduct } from './categories.js';
import { businessDate } from '../lib/time.js';

// Bentuk produk untuk respons. `includeBuyPrice=false` untuk penjaga (tanpa buy_price).
export function mapProduct(row, { includeBuyPrice }) {
  const out = {
    id: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    category_id: row.category_id,
    category_name: row.category_name ?? null,
    sell_price: row.sell_price,
    min_stock: row.min_stock,
    stock: row.stock,
    stock_status: row.stock_status,
    stock_status_label: row.stock_status_label,
    is_active: row.is_active,
  };
  if (includeBuyPrice) out.buy_price = row.buy_price;
  return out;
}

const SELECT_PRODUCT = `
  SELECT v.id, v.code, v.name, v.unit, v.category_id, c.name AS category_name,
         v.buy_price, v.sell_price, v.min_stock, v.stock, v.is_active,
         v.stock_status, v.stock_status_label
    FROM v_product_stock v
    LEFT JOIN categories c ON c.id = v.category_id
`;

/**
 * Daftar produk. `includeInactive` hanya untuk pemilik.
 * Pencarian opsional via `search` (nama/kode), filter `category_id`, `status`.
 */
export async function listProducts({ includeBuyPrice, includeInactive, search, category_id, status }) {
  const where = [];
  const params = [];
  let i = 1;
  if (!includeInactive) where.push('v.is_active = true');
  if (search) {
    // Pencarian nama (prefix, via name_key) ATAU kode (contains, case-insensitive).
    where.push(
      `(v.name_key LIKE $${i} || '%' OR v.code ILIKE '%' || $${i} || '%')`
    );
    params.push(normalizeName(search));
    i++;
  }
  if (category_id) {
    where.push(`v.category_id = $${i++}`);
    params.push(category_id);
  }
  if (status) {
    where.push(`v.stock_status = $${i++}`);
    params.push(status);
  }
  const sql = `${SELECT_PRODUCT}
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY v.name_key`;
  const { rows } = await query(sql, params);
  return rows.map((r) => mapProduct(r, { includeBuyPrice }));
}

export async function getProduct(id, { includeBuyPrice }) {
  const { rows } = await query(`${SELECT_PRODUCT} WHERE v.id = $1`, [id]);
  if (rows.length === 0) throw Errors.notFound('Barang');
  return mapProduct(rows[0], { includeBuyPrice });
}

function validateProductInput(body) {
  const name = String(body.name || '').trim();
  const unit = String(body.unit || '').trim();
  if (!name) throw Errors.validation('Nama barang wajib diisi.', { field: 'name' });
  if (!unit) throw Errors.validation('Satuan barang wajib diisi.', { field: 'unit' });
  const sell_price = Number(body.sell_price);
  if (!Number.isInteger(sell_price) || sell_price <= 0) {
    throw Errors.validation('sell_price harus bilangan bulat > 0.', { field: 'sell_price' });
  }
  const buy_price = body.buy_price === undefined ? 0 : Number(body.buy_price);
  if (!Number.isInteger(buy_price) || buy_price < 0) {
    throw Errors.validation('buy_price harus bilangan bulat >= 0.', { field: 'buy_price' });
  }
  const min_stock = body.min_stock === undefined ? 0 : Number(body.min_stock);
  if (!Number.isInteger(min_stock) || min_stock < 0) {
    throw Errors.validation('min_stock harus bilangan bulat >= 0.', { field: 'min_stock' });
  }
  const initial_stock = body.initial_stock === undefined ? 0 : Number(body.initial_stock);
  if (!Number.isInteger(initial_stock) || initial_stock < 0) {
    throw Errors.validation('initial_stock harus bilangan bulat >= 0.', {
      field: 'initial_stock',
    });
  }
  return { name, unit, sell_price, buy_price, min_stock, initial_stock };
}

/**
 * Buat barang dalam SATU transaksi:
 *  1) simpan barang dengan stock 0,
 *  2) bila initial_stock > 0, catat sebagai movement reason 'initial_stock'.
 * Code dibuat otomatis bila tidak diberikan (next_product_code → BRG-0020...).
 */
export async function createProduct(body, actorId) {
  const input = validateProductInput(body);
  const warnings = [];
  if (input.sell_price < input.buy_price) warnings.push('SELL_BELOW_BUY');

  return withTransaction(async (client) => {
    const categoryId = await resolveCategoryForProduct(client, body);

    // Kode: pakai yang dikirim, atau hasilkan baru.
    let code = String(body.code || '').trim();
    if (!code) {
      const { rows } = await client.query('SELECT next_product_code() AS code');
      code = rows[0].code;
    }

    // Semua penulisan (produk + movement initial_stock) tetap di transaksi yang
    // SAMA → atomik. Unique violation ditangani SAVEPOINT agar transaksi tidak
    // ditinggalkan/di-abort. Deteksi duplikat bersandar pada UNIQUE INDEX
    // (products_active_name_unit_uq / products_code_key), BUKAN pre-check SELECT,
    // sehingga dua request bersamaan tetap ditolak DB (salah satu).
    let productId;
    await client.query('SAVEPOINT before_insert_product');
    try {
      const { rows } = await client.query(
        `INSERT INTO products (code, name, unit, category_id, buy_price, sell_price, min_stock, stock)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0)
         RETURNING id`,
        [code, input.name, input.unit, categoryId, input.buy_price, input.sell_price, input.min_stock]
      );
      productId = rows[0].id;
      await client.query('RELEASE SAVEPOINT before_insert_product');
    } catch (err) {
      if (err.code !== '23505') throw err;
      // Kembalikan transaksi ke keadaan valid lalu batalkan insert (tanpa
      // meninggalkan transaksi).
      await client.query('ROLLBACK TO SAVEPOINT before_insert_product');
      await client.query('RELEASE SAVEPOINT before_insert_product');

      // HANYA pembacaan data existing untuk details yang memakai pool (read-only).
      // Penulisan tidak pernah keluar dari transaksi.
      if (err.constraint === 'products_active_name_unit_uq') {
        const existing = await query(
          `SELECT id, code, name, unit FROM products
            WHERE is_active AND name_key = normalize_name_key($1::text)
              AND unit_key = normalize_name_key($2::text) LIMIT 1`,
          [input.name, input.unit]
        );
        throw Errors.conflict(
          'DUPLICATE_PRODUCT',
          'Barang dengan nama dan satuan yang sama sudah ada.',
          { existing: existing.rows[0] || null }
        );
      }
      throw Errors.conflict('DUPLICATE_CODE', 'Kode barang sudah dipakai.', { code });
    }

    // Stok awal sebagai pergerakan (bukan menulis products.stock).
    let initialMovement = null;
    if (input.initial_stock > 0) {
      const { rows } = await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            created_by, business_date)
         VALUES ($1, 'in', 'initial_stock', $2, 0, $2, $3, $4)
         RETURNING id, product_id, quantity, stock_before, stock_after, created_at`,
        [productId, input.initial_stock, actorId, businessDate()]
      );
      initialMovement = rows[0];
    }

    const product = await getProductTx(client, productId);
    return { product: mapProduct(product, { includeBuyPrice: true }), warnings, initialMovement };
  });
}

async function getProductTx(client, id) {
  const { rows } = await client.query(`${SELECT_PRODUCT} WHERE v.id = $1`, [id]);
  if (rows.length === 0) throw Errors.notFound('Barang');
  return rows[0];
}

/**
 * Ubah barang. Menolak `stock` (400 STOCK_EDIT_FORBIDDEN) — stok lewat buku besar.
 * Perubahan nama+satuan yang menabrak barang aktif lain -> DUPLICATE_PRODUCT.
 */
export async function updateProduct(id, body) {
  // API.md: "Mengirim stock ditolak (400)" — satu-satunya kode 400 di kontrak
  // adalah VALIDATION_ERROR dengan details = [{ in, field, message }].
  // Frontend menampilkan error 400 di bawah field memakai details[].field.
  if (Object.prototype.hasOwnProperty.call(body, 'stock')) {
    throw Errors.validation('Permintaan tidak valid.', [
      {
        in: 'body',
        field: 'stock',
        message: 'Stok tidak bisa diubah dari sini. Gunakan stok masuk atau koreksi stok.',
      },
    ]);
  }

  return withTransaction(async (client) => {
    const existing = await client.query('SELECT * FROM products WHERE id = $1', [id]);
    if (existing.rows.length === 0) throw Errors.notFound('Barang');
    const current = existing.rows[0];

    const fields = [];
    const params = [];
    let i = 1;
    const set = (col, val) => {
      fields.push(`${col} = $${i++}`);
      params.push(val);
    };

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw Errors.validation('Nama barang tidak boleh kosong.', { field: 'name' });
      set('name', name);
    }
    if (body.unit !== undefined) {
      const unit = String(body.unit).trim();
      if (!unit) throw Errors.validation('Satuan tidak boleh kosong.', { field: 'unit' });
      set('unit', unit);
    }
    if (body.sell_price !== undefined) {
      const v = Number(body.sell_price);
      if (!Number.isInteger(v) || v <= 0) throw Errors.validation('sell_price harus > 0.', { field: 'sell_price' });
      set('sell_price', v);
    }
    if (body.buy_price !== undefined) {
      const v = Number(body.buy_price);
      if (!Number.isInteger(v) || v < 0) throw Errors.validation('buy_price harus >= 0.', { field: 'buy_price' });
      set('buy_price', v);
    }
    if (body.min_stock !== undefined) {
      const v = Number(body.min_stock);
      if (!Number.isInteger(v) || v < 0) throw Errors.validation('min_stock harus >= 0.', { field: 'min_stock' });
      set('min_stock', v);
    }
    if (body.category_id !== undefined || body.category_name !== undefined) {
      const catId = await resolveCategoryForProduct(client, body);
      set('category_id', catId);
    }

    if (fields.length === 0) {
      const row = await getProductTx(client, id);
      return { product: mapProduct(row, { includeBuyPrice: true }), warnings: [] };
    }

    params.push(id);
    await client.query('SAVEPOINT before_update_product');
    try {
      await client.query(`UPDATE products SET ${fields.join(', ')} WHERE id = $${i}`, params);
      await client.query('RELEASE SAVEPOINT before_update_product');
    } catch (err) {
      if (err.code === '23505' && err.constraint === 'products_active_name_unit_uq') {
        await client.query('ROLLBACK TO SAVEPOINT before_update_product');
        await client.query('RELEASE SAVEPOINT before_update_product');
        const nameKey = normalizeName(body.name ?? current.name);
        const unitKey = normalizeName(body.unit ?? current.unit);
        // Pembacaan lookup via pool (read-only); transaksi dikembalikan via savepoint.
        const dup = await query(
          `SELECT id, code, name, unit FROM products
            WHERE is_active AND name_key = $1::text AND unit_key = $2::text AND id <> $3 LIMIT 1`,
          [nameKey, unitKey, id]
        );
        throw Errors.conflict('DUPLICATE_PRODUCT', 'Barang lain dengan nama & satuan sama sudah ada.', {
          existing: dup.rows[0] || null,
        });
      }
      throw err;
    }

    const row = await getProductTx(client, id);
    const warnings = [];
    if (row.sell_price < row.buy_price) warnings.push('SELL_BELOW_BUY');
    return { product: mapProduct(row, { includeBuyPrice: true }), warnings };
  });
}

/**
 * Nonaktifkan barang (bukan hapus). Riwayat tetap utuh; barang hilang dari
 * daftar aktif kasir & pencocokan struk (yang memakai is_active = true).
 */
export async function deactivateProduct(id) {
  const { rows } = await query(
    `UPDATE products SET is_active = false
      WHERE id = $1 AND is_active
      RETURNING id`,
    [id]
  );
  if (rows.length === 0) {
    const exists = await query('SELECT 1 FROM products WHERE id = $1', [id]);
    if (exists.rows.length === 0) throw Errors.notFound('Barang');
    // Sudah nonaktif: idempoten.
    return { ok: true, already_inactive: true };
  }
  return { ok: true, already_inactive: false };
}


