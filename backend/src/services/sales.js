import { query, withTransaction } from '../db.js';
import { Errors } from '../lib/errors.js';
import { businessDate } from '../lib/time.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function assertUuid(v, field) {
  if (typeof v !== 'string' || !UUID_RE.test(v)) {
    throw Errors.validation(`${field} tidak valid.`, [
      { in: 'body', field, message: `${field} tidak valid.` },
    ]);
  }
}

/** Validasi & gabungkan baris keranjang. Baris kembar (produk sama) DIGABUNG. */
function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw Errors.validation('items wajib berisi minimal satu baris.', [
      { in: 'body', field: 'items', message: 'items wajib berisi minimal satu baris.' },
    ]);
  }
  const merged = new Map(); // product_id -> quantity
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx] || {};
    assertUuid(it.product_id, 'product_id');
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw Errors.validation(`Baris ${idx + 1}: quantity harus bilangan bulat > 0.`, [
        { in: 'body', field: 'items', message: 'quantity harus bilangan bulat positif.' },
      ]);
    }
    merged.set(it.product_id, (merged.get(it.product_id) || 0) + qty);
  }
  return [...merged.entries()].map(([product_id, quantity]) => ({ product_id, quantity }));
}

/**
 * Ambil data produk terkini untuk baris keranjang. Tidak menyimpan apa pun.
 * Mengembalikan baris berisi harga, stok, dan status.
 */
async function loadProductLines(client, merged) {
  const ids = merged.map((m) => m.product_id);
  const { rows } = await client.query(
    `SELECT p.id, p.name, p.unit, p.buy_price, p.sell_price, p.stock, p.min_stock,
            p.is_active, v.stock_status, v.stock_status_label
       FROM products p JOIN v_product_stock v ON v.id = p.id
      WHERE p.id = ANY($1::uuid[])`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return merged.map((m) => {
    const p = byId.get(m.product_id);
    if (!p) {
      throw Errors.unprocessable('PRODUCT_NOT_FOUND', 'Ada barang yang tidak ditemukan.', {
        product_id: m.product_id,
      });
    }
    return { ...m, product: p };
  });
}

/**
 * POST /sales/preview — hitung total TANPA menyimpan.
 */
export async function previewSale({ items }) {
  const merged = normalizeItems(items);
  return withTransaction(async (client) => {
    const lines = await loadProductLines(client, merged);
    const result = [];
    let total = 0;
    let canProceed = true;

    for (const l of lines) {
      const p = l.product;
      const available = p.stock;
      const sufficient = available >= l.quantity;
      let problem = null;
      if (!p.is_active) problem = 'PRODUCT_INACTIVE';
      else if (!sufficient) problem = 'INSUFFICIENT_STOCK';
      if (problem) canProceed = false;

      const unit_price = p.sell_price;
      const unit_cost = p.buy_price;
      const subtotal = unit_price * l.quantity;
      if (!problem) total += subtotal;

      result.push({
        product_id: l.product_id,
        name: p.name,
        unit: p.unit,
        quantity: l.quantity,
        available,
        sufficient,
        problem,
        max_quantity: available,
        unit_price,
        subtotal,
      });
    }

    return {
      items: result,
      total_amount: total,
      can_proceed: canProceed,
    };
  });
}

function validatePayment({ payment_method, amount_paid, total }) {
  if (!['cash', 'qris', 'dana'].includes(payment_method)) {
    throw Errors.validation('payment_method harus cash, qris, atau dana.', [
      { in: 'body', field: 'payment_method', message: 'Metode tidak valid.' },
    ]);
  }
  if (payment_method === 'cash') {
    const paid = amount_paid === undefined || amount_paid === null ? total : Number(amount_paid);
    if (!Number.isInteger(paid) || paid < 0) {
      throw Errors.validation('amount_paid harus bilangan bulat >= 0.', [
        { in: 'body', field: 'amount_paid', message: 'Nominal bayar tidak valid.' },
      ]);
    }
    if (paid < total) {
      throw Errors.unprocessable('PAYMENT_INSUFFICIENT', 'Uang tunai kurang dari total.', {
        shortfall: total - paid,
      });
    }
    return { amount_paid: paid, change_amount: paid - total };
  }
  // QRIS / DANA: dicatat sebesar total. Bila amount_paid dikirim dan != total -> mismatch.
  if (amount_paid !== undefined && amount_paid !== null && Number(amount_paid) !== total) {
    throw Errors.unprocessable('PAYMENT_AMOUNT_MISMATCH', 'Nominal pembayaran harus sama dengan total.', {
      expected: total,
      received: Number(amount_paid),
    });
  }
  return { amount_paid: total, change_amount: 0 };
}

// Postgres DATE bisa datang sebagai objek Date. `toISOString()` keliru karena
// menggeser zona (mis. 2026-12-13 lokal → 2026-12-12T17:00Z). Ambil komponen
// tanggal LOKAL dari objek Date agar kontrak "YYYY-MM-DD" benar.
function toDateString(v) {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

function mapSale(row, items, { includeProfit }) {
  const sale = {
    id: row.id,
    sale_number: row.sale_number,
    status: row.status,
    payment_method: row.payment_method,
    total_amount: row.total_amount,
    total_cost: row.total_cost,
    amount_paid: row.amount_paid,
    change_amount: row.change_amount,
    cashier_id: row.cashier_id,
    business_date: toDateString(row.business_date),
    created_at: row.created_at,
    completed_at: row.completed_at,
    cancelled_at: row.cancelled_at,
    cancel_reason: row.cancel_reason,
  };
  if (includeProfit) sale.gross_profit = row.total_amount - row.total_cost;
  if (items) sale.items = items;
  return sale;
}

function mapItem(r) {
  return {
    id: r.id,
    product_id: r.product_id,
    product_name: r.product_name,
    unit: r.unit,
    quantity: r.quantity,
    unit_price: r.unit_price,
    unit_cost: r.unit_cost,
    subtotal: r.subtotal,
  };
}

async function fetchSale(client, saleId) {
  const { rows } = await client.query('SELECT * FROM sales WHERE id = $1', [saleId]);
  if (rows.length === 0) return null;
  const items = await client.query(
    'SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY id',
    [saleId]
  );
  return { row: rows[0], items: items.rows.map(mapItem) };
}

/**
 * POST /sales — buat transaksi.
 * - confirm_payment=true → langsung completed, stok langsung berkurang.
 * - confirm_payment=false → pending, stok BELUM berubah (potong saat confirm-payment).
 * - Idempotency-Key → satu transaksi; kirim ulang → replayed.
 * Atomik; kunci baris produk dengan urutan product_id tetap (anti-deadlock).
 */
export async function createSale({ items, payment_method, amount_paid, confirm_payment, actor, idempotencyKey }) {
  const merged = normalizeItems(items);
  const oneStep = confirm_payment === true;

  return withTransaction(async (client) => {
    // Idempotency: cek transaksi dengan kunci sama milik kasir ini.
    if (idempotencyKey) {
      const prev = await client.query(
        'SELECT id FROM sales WHERE cashier_id = $1 AND idempotency_key = $2',
        [actor.id, idempotencyKey]
      );
      if (prev.rows.length > 0) {
        const existing = await fetchSale(client, prev.rows[0].id);
        return {
          sale: mapSale(existing.row, existing.items, { includeProfit: actor.role === 'owner' }),
          replayed: true,
          stock_updates: [],
        };
      }
    }

    // Kunci produk dengan urutan stabil (cegah deadlock), lalu baca.
    const orderedIds = [...merged.map((m) => m.product_id)].sort();
    await client.query(
      'SELECT id FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [orderedIds]
    );

    const lines = await loadProductLines(client, merged);

    // Validasi: barang aktif saja; cukup stok (selalu, juga untuk pending,
    // agar pending tidak menjanjikan barang yang tak ada).
    for (const l of lines) {
      if (!l.product.is_active) {
        throw Errors.unprocessable('PRODUCT_INACTIVE', `Barang ${l.product.name} nonaktif.`, {
          product_id: l.product_id,
        });
      }
      if (l.product.stock < l.quantity) {
        throw Errors.unprocessable('INSUFFICIENT_STOCK', `Stok ${l.product.name} tidak cukup.`, {
          product_id: l.product_id,
          available: l.product.stock,
          requested: l.quantity,
        });
      }
    }

    // Hitung total di server dari harga saat ini; salin harga ke item.
    let total_amount = 0;
    let total_cost = 0;
    const itemRows = lines.map((l) => {
      const unit_price = l.product.sell_price;
      const unit_cost = l.product.buy_price;
      const subtotal = unit_price * l.quantity;
      total_amount += subtotal;
      total_cost += unit_cost * l.quantity;
      return {
        product_id: l.product_id,
        product_name: l.product.name,
        unit: l.product.unit,
        quantity: l.quantity,
        unit_price,
        unit_cost,
        subtotal,
      };
    });

    // Pembayaran hanya divalidasi bila langsung selesai.
    let payment = { amount_paid: null, change_amount: null };
    if (oneStep) {
      payment = validatePayment({ payment_method, amount_paid, total: total_amount });
    } else if (!['cash', 'qris', 'dana'].includes(payment_method)) {
      throw Errors.validation('payment_method harus cash, qris, atau dana.', [
        { in: 'body', field: 'payment_method', message: 'Metode tidak valid.' },
      ]);
    }

    // Nomor transaksi: TRX-YYYYMMDD-NNNN dari sale_counters (per business_date WIB).
    const bdate = businessDate();
    const counter = await client.query(
      `INSERT INTO sale_counters (business_date, last_seq) VALUES ($1, 1)
       ON CONFLICT (business_date)
       DO UPDATE SET last_seq = sale_counters.last_seq + 1
       RETURNING last_seq`,
      [bdate]
    );
    const seq = counter.rows[0].last_seq;
    const saleNumber = `TRX-${bdate.replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;

    // Insert sale.
    let saleId;
    try {
      const { rows } = await client.query(
        `INSERT INTO sales
           (sale_number, status, payment_method, total_amount, total_cost,
            amount_paid, change_amount, cashier_id, idempotency_key, business_date,
            completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          saleNumber,
          oneStep ? 'completed' : 'pending',
          payment_method,
          total_amount,
          total_cost,
          payment.amount_paid,
          payment.change_amount,
          actor.id,
          idempotencyKey || null,
          bdate,
          oneStep ? new Date() : null,
        ]
      );
      saleId = rows[0].id;
    } catch (err) {
      if (err.code === '23505' && err.constraint === 'sales_idempotency_uq') {
        // Balapan idempotency: transaksi lain menang. Ambil milik pemenang.
        const prev = await client.query(
          'SELECT id FROM sales WHERE cashier_id = $1 AND idempotency_key = $2',
          [actor.id, idempotencyKey]
        );
        const existing = await fetchSale(client, prev.rows[0].id);
        return {
          sale: mapSale(existing.row, existing.items, { includeProfit: actor.role === 'owner' }),
          replayed: true,
          stock_updates: [],
        };
      }
      throw err;
    }

    // Insert item (snapshot harga) & kurangi stok bila langsung selesai.
    const stockUpdates = [];
    for (const it of itemRows) {
      const itemIns = await client.query(
        `INSERT INTO sale_items
           (sale_id, product_id, product_name, unit, quantity, unit_price, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [saleId, it.product_id, it.product_name, it.unit, it.quantity, it.unit_price, it.unit_cost, it.subtotal]
      );
      if (oneStep) {
        const mv = await client.query(
          `INSERT INTO stock_movements
             (product_id, direction, reason, quantity, stock_before, stock_after,
              sale_item_id, created_by, business_date)
           VALUES ($1, 'out', 'sale', $2, 0, 0, $3, $4, $5)
           RETURNING stock_before, stock_after`,
          [it.product_id, it.quantity, itemIns.rows[0].id, actor.id, bdate]
        );
        stockUpdates.push({ product_id: it.product_id, quantity: it.quantity, ...mv.rows[0] });
      }
    }

    const full = await fetchSale(client, saleId);
    // Lampirkan status stok terkini untuk stock_updates.
    const enriched = await enrichStockUpdates(client, stockUpdates);
    return {
      sale: mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' }),
      replayed: false,
      stock_updates: enriched,
    };
  });
}

async function enrichStockUpdates(client, updates) {
  if (updates.length === 0) return [];
  const ids = updates.map((u) => u.product_id);
  const { rows } = await client.query(
    `SELECT id, stock, stock_status, stock_status_label FROM v_product_stock
      WHERE id = ANY($1::uuid[])`,
    [ids]
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  return updates.map((u) => {
    const s = byId.get(u.product_id) || {};
    return {
      product_id: u.product_id,
      quantity: u.quantity,
      stock_before: u.stock_before,
      stock_after: u.stock_after,
      stock_status: s.stock_status,
      stock_status_label: s.stock_status_label,
    };
  });
}

/**
 * POST /sales/:id/confirm-payment — selesaikan transaksi pending.
 * Mengurangi stok saat ini. Dipanggil ulang → replayed, stok tidak dipotong lagi.
 */
export async function confirmPayment(saleId, { amount_paid, actor }) {
  assertUuid(saleId, 'id');
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [saleId]);
    if (rows.length === 0) throw Errors.notFound('Transaksi');
    const sale = rows[0];

    if (sale.status === 'cancelled') {
      throw Errors.conflict('SALE_CANCELLED', 'Transaksi sudah dibatalkan.');
    }
    if (sale.status === 'completed') {
      // Idempoten: tidak memotong stok lagi.
      const full = await fetchSale(client, saleId);
      return {
        sale: mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' }),
        replayed: true,
        stock_updates: [],
      };
    }

    // Ambil item & kunci produk berurutan.
    const itemsRes = await client.query(
      'SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY product_id',
      [saleId]
    );
    const items = itemsRes.rows;
    const orderedIds = items.map((i) => i.product_id).sort();
    await client.query(
      'SELECT id FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [orderedIds]
    );

    // Validasi stok sekarang (bisa berubah sejak pending dibuat).
    const stockRes = await client.query(
      'SELECT id, stock FROM products WHERE id = ANY($1::uuid[])',
      [orderedIds]
    );
    const stockById = new Map(stockRes.rows.map((r) => [r.id, r.stock]));
    for (const it of items) {
      const avail = stockById.get(it.product_id);
      if (avail < it.quantity) {
        throw Errors.unprocessable('INSUFFICIENT_STOCK', 'Stok tidak cukup saat konfirmasi.', {
          product_id: it.product_id,
          available: avail,
          requested: it.quantity,
        });
      }
    }

    const payment = validatePayment({
      payment_method: sale.payment_method,
      amount_paid,
      total: sale.total_amount,
    });

    await client.query(
      `UPDATE sales SET status = 'completed', amount_paid = $1, change_amount = $2,
              completed_at = now()
        WHERE id = $3`,
      [payment.amount_paid, payment.change_amount, saleId]
    );

    const stockUpdates = [];
    for (const it of items) {
      const mv = await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            sale_item_id, created_by, business_date)
         VALUES ($1, 'out', 'sale', $2, 0, 0, $3, $4, $5)
         RETURNING stock_before, stock_after`,
        [it.product_id, it.quantity, it.id, actor.id, sale.business_date]
      );
      stockUpdates.push({ product_id: it.product_id, quantity: it.quantity, ...mv.rows[0] });
    }

    const full = await fetchSale(client, saleId);
    return {
      sale: mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' }),
      replayed: false,
      stock_updates: await enrichStockUpdates(client, stockUpdates),
    };
  });
}

export async function cancelSale(saleId, { reason, actor }) {
  assertUuid(saleId, 'id');
  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [saleId]);
    if (rows.length === 0) throw Errors.notFound('Transaksi');
    const sale = rows[0];
    if (sale.status === 'completed') {
      throw Errors.conflict('SALE_ALREADY_COMPLETED', 'Transaksi sudah selesai, tidak bisa dibatalkan.');
    }
    if (sale.status === 'cancelled') {
      const full = await fetchSale(client, saleId);
      return mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' });
    }
    await client.query(
      `UPDATE sales SET status = 'cancelled', cancelled_at = now(), cancel_reason = $1
        WHERE id = $2`,
      [reason || null, saleId]
    );
    const full = await fetchSale(client, saleId);
    return mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' });
  });
}

/** GET /sales — penjaga hanya transaksinya sendiri. */
export async function listSales({ actor, status, from, to, limit = 50, offset = 0 }) {
  const where = [];
  const params = [];
  let i = 1;
  if (actor.role !== 'owner') {
    where.push(`s.cashier_id = $${i++}`);
    params.push(actor.id);
  }
  if (status) {
    where.push(`s.status = $${i++}`);
    params.push(status);
  }
  if (from) {
    where.push(`s.business_date >= $${i++}`);
    params.push(from);
  }
  if (to) {
    where.push(`s.business_date <= $${i++}`);
    params.push(to);
  }
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const off = Math.max(Number(offset) || 0, 0);

  const { rows } = await query(
    `SELECT s.*, u.full_name AS cashier_name
       FROM sales s JOIN users u ON u.id = s.cashier_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY s.created_at DESC
      LIMIT ${lim} OFFSET ${off}`,
    params
  );
  return rows.map((r) => ({
    ...mapSale(r, undefined, { includeProfit: actor.role === 'owner' }),
    cashier_name: r.cashier_name,
  }));
}

export async function getSale(saleId, { actor }) {
  assertUuid(saleId, 'id');
  return withTransaction(async (client) => {
    const full = await fetchSale(client, saleId);
    if (!full) throw Errors.notFound('Transaksi');
    // Penjaga hanya boleh melihat miliknya sendiri; selain itu 404 (jangan bocorkan keberadaan).
    if (actor.role !== 'owner' && full.row.cashier_id !== actor.id) {
      throw Errors.notFound('Transaksi');
    }
    return mapSale(full.row, full.items, { includeProfit: actor.role === 'owner' });
  });
}
