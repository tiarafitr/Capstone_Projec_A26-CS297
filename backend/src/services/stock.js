import { query, withTransaction } from '../db.js';
import { Errors } from '../lib/errors.js';
import { businessDate } from '../lib/time.js';
import { randomUUID } from 'node:crypto';

// Urutan prioritas status untuk GET /stock: Habis -> Menipis -> Tersedia.
const STATUS_ORDER = `CASE v.stock_status
  WHEN 'out_of_stock' THEN 1
  WHEN 'low_stock' THEN 2
  ELSE 3 END`;

/**
 * Daftar stok untuk pemilik. Terurut Habis -> Menipis -> Tersedia,
 * lalu nama. meta.summary berisi jumlah per status.
 */
export async function listStock() {
  const { rows } = await query(
    `SELECT v.id, v.code, v.name, v.unit, v.min_stock, v.stock,
            v.stock_status, v.stock_status_label
       FROM v_product_stock v
      WHERE v.is_active
      ORDER BY ${STATUS_ORDER}, v.name_key`
  );

  const summary = { out_of_stock: 0, low_stock: 0, available: 0, total: rows.length };
  for (const r of rows) summary[r.stock_status] += 1;

  return {
    items: rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      min_stock: r.min_stock,
      stock: r.stock,
      stock_status: r.stock_status,
      stock_status_label: r.stock_status_label,
    })),
    summary,
  };
}

function validateInLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw Errors.validation('items wajib berisi minimal satu baris.', { field: 'items' });
  }
  const clean = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const l = lines[idx] || {};
    const product_id = l.product_id;
    const quantity = Number(l.quantity);
    if (!product_id) {
      throw Errors.validation(`Baris ${idx + 1}: product_id wajib.`, { field: 'items', index: idx });
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw Errors.validation(`Baris ${idx + 1}: quantity harus bilangan bulat > 0.`, {
        field: 'items',
        index: idx,
      });
    }
    clean.push({ product_id, quantity, note: l.note || null });
  }
  return clean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isUuid(v) {
  return typeof v === 'string' && UUID_RE.test(v);
}

/**
 * POST /stock/in — beberapa baris, SEMUA-ATAU-TIDAK-SAMA-SEKALI (satu transaksi).
 * request_id membuat submit ganda terhitung sekali:
 *   - bila sudah ada batch dengan request_id itu → kembalikan gerakan lama (replayed: true), tanpa menambah stok.
 *   - dua baris produk sama dalam satu request → disatukan/diaggabung (unique batch+product).
 */
export async function stockIn({ items, request_id, actorId }) {
  const lines = validateInLines(items);
  const batchId = randomUUID();
  const requestId = request_id ? String(request_id) : null;

  return withTransaction(async (client) => {
    // Idempotensi: sudah pernah diproses?
    if (requestId) {
      const prev = await client.query(
        `SELECT batch_id FROM stock_movements WHERE request_id = $1 LIMIT 1`,
        [requestId]
      );
      if (prev.rows.length > 0) {
        const prevBatch = prev.rows[0].batch_id;
        const { rows } = await client.query(
          `SELECT m.id, m.product_id, m.quantity, m.stock_before, m.stock_after, m.created_at,
                  p.code, p.name
             FROM stock_movements m JOIN products p ON p.id = m.product_id
            WHERE m.batch_id = $1 ORDER BY m.id`,
          [prevBatch]
        );
        return { movements: rows, replayed: true, batch_id: prevBatch };
      }
    }

    // Kunci produk dengan urutan ID konsisten (hindari deadlock), pastikan semua ada & aktif.
    const ids = [...new Set(lines.map((l) => l.product_id))].sort();
    for (const id of ids) {
      if (!isUuid(id)) {
        throw Errors.validation('product_id tidak valid.', { field: 'items', product_id: id });
      }
    }
    // Gabungkan kuantitas per produk (satu movement per produk per batch).
    const qtyByProduct = new Map();
    for (const l of lines) {
      qtyByProduct.set(l.product_id, (qtyByProduct.get(l.product_id) || 0) + l.quantity);
    }
    const orderedIds = [...qtyByProduct.keys()].sort();
    const { rows: prods } = await client.query(
      `SELECT id FROM products WHERE id = ANY($1::uuid[]) AND is_active FOR UPDATE`,
      [orderedIds]
    );
    if (prods.length !== orderedIds.length) {
      throw Errors.unprocessable('PRODUCT_NOT_FOUND', 'Ada barang yang tidak ditemukan/nonaktif.', {
        products: orderedIds,
      });
    }

    const bdate = businessDate();
    const inserted = [];
    for (const productId of orderedIds) {
      const qty = qtyByProduct.get(productId);
      const note = lines.find((l) => l.product_id === productId)?.note || null;
      const { rows } = await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            batch_id, request_id, note, created_by, business_date)
         VALUES ($1, 'in', 'purchase_manual', $2, 0, 0, $3, $4, $5, $6, $7)
         RETURNING id, product_id, quantity, stock_before, stock_after, created_at`,
        [productId, qty, batchId, requestId, note, actorId, bdate]
      );
      inserted.push(rows[0]);
    }

    // Lengkapi nama/kode untuk respons.
    const { rows: enriched } = await client.query(
      `SELECT m.id, m.product_id, m.quantity, m.stock_before, m.stock_after, m.created_at,
              p.code, p.name
         FROM stock_movements m JOIN products p ON p.id = m.product_id
        WHERE m.batch_id = $1 ORDER BY m.id`,
      [batchId]
    );

    return { movements: enriched, replayed: false, batch_id: batchId };
  });
}

/**
 * POST /stock/adjustments — koreksi (+/-). note WAJIB.
 * Pengurangan melebihi stok -> 422 INSUFFICIENT_STOCK (ditangkap dari trigger).
 */
export async function adjustStock({ product_id, quantity, direction, note, actorId }) {
  if (!product_id) throw Errors.validation('product_id wajib.', { field: 'product_id' });
  if (!isUuid(product_id)) throw Errors.validation('product_id tidak valid.', { field: 'product_id' });
  if (!note || !String(note).trim()) {
    throw Errors.validation('note wajib diisi untuk adjustment.', { field: 'note' });
  }
  if (!['in', 'out'].includes(direction)) {
    throw Errors.validation('direction harus in atau out.', { field: 'direction' });
  }
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw Errors.validation('quantity harus bilangan bulat > 0.', { field: 'quantity' });
  }

  return withTransaction(async (client) => {
    const { rows: prod } = await client.query(
      'SELECT id, is_active FROM products WHERE id = $1 FOR UPDATE',
      [product_id]
    );
    if (prod.length === 0) throw Errors.notFound('Barang');
    if (!prod[0].is_active) throw Errors.unprocessable('PRODUCT_INACTIVE', 'Barang nonaktif.');

    try {
      const { rows } = await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            note, created_by, business_date)
         VALUES ($1, $2, $3, $4, 0, 0, $5, $6, $7)
         RETURNING id, product_id, direction, reason, quantity, stock_before, stock_after, note, created_at`,
        [
          product_id,
          direction,
          direction === 'in' ? 'adjustment_in' : 'adjustment_out',
          qty,
          String(note).trim(),
          actorId,
          businessDate(),
        ]
      );
      return { movement: rows[0] };
    } catch (err) {
      if (/INSUFFICIENT_STOCK/.test(err.message)) {
        throw Errors.unprocessable('INSUFFICIENT_STOCK', 'Stok tidak cukup untuk pengurangan ini.');
      }
      throw err;
    }
  });
}

/**
 * GET /stock/movements — riwayat pergerakan stok dengan label & nama pencatat.
 */
export async function listMovements({ product_id, reason, limit = 100, offset = 0 }) {
  const where = [];
  const params = [];
  let i = 1;
  if (product_id) {
    where.push(`m.product_id = $${i++}`);
    params.push(product_id);
  }
  if (reason) {
    where.push(`m.reason = $${i++}`);
    params.push(reason);
  }
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const off = Math.max(Number(offset) || 0, 0);

  const { rows } = await query(
    `SELECT m.id, m.product_id, p.code AS product_code, p.name AS product_name,
            m.direction, m.reason, rm.label AS reason_label,
            m.quantity, m.stock_before, m.stock_after, m.note,
            m.business_date, m.created_at,
            u.id AS created_by, u.full_name AS created_by_name
       FROM stock_movements m
       JOIN products p ON p.id = m.product_id
       LEFT JOIN LATERAL (SELECT
             CASE m.reason
               WHEN 'initial_stock' THEN 'Stok awal'
               WHEN 'purchase_scan' THEN 'Pembelian (struk)'
               WHEN 'purchase_manual' THEN 'Stok masuk'
               WHEN 'sale' THEN 'Penjualan'
               WHEN 'adjustment_in' THEN 'Koreksi masuk'
               WHEN 'adjustment_out' THEN 'Koreksi keluar'
             END AS label) rm ON true
       LEFT JOIN users u ON u.id = m.created_by
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY m.id DESC
      LIMIT ${lim} OFFSET ${off}`,
    params
  );

  return rows.map((r) => ({
    id: r.id,
    product_id: r.product_id,
    product_code: r.product_code,
    product_name: r.product_name,
    direction: r.direction,
    reason: r.reason,
    reason_label: r.reason_label,
    quantity: r.quantity,
    stock_before: r.stock_before,
    stock_after: r.stock_after,
    note: r.note,
    business_date: r.business_date instanceof Date
      ? `${r.business_date.getFullYear()}-${String(r.business_date.getMonth() + 1).padStart(2, '0')}-${String(r.business_date.getDate()).padStart(2, '0')}`
      : (r.business_date === null ? null : String(r.business_date).slice(0, 10)),
    created_at: r.created_at,
    created_by: r.created_by,
    created_by_name: r.created_by_name,
  }));
}
