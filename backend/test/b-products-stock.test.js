import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { q, closeDb, truncateAll } from './helpers/db.js';
import { createTestUser } from './helpers/users.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-khusus-uji';
process.env.BUSINESS_TZ = process.env.BUSINESS_TZ || 'Asia/Jakarta';

const app = createApp();

let ownerToken;
let keeperToken;
let ownerId;

async function login(username, password) {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ identifier: username, password });
  return res.body.data.token;
}

beforeAll(async () => {
  await q('SELECT 1');
  await truncateAll();
  await createTestUser({ username: 'stockowner', password: 'rahasia123', role: 'owner' });
  await createTestUser({ username: 'stockkeeper', password: 'rahasia123', role: 'keeper' });
  ownerToken = await login('stockowner', 'rahasia123');
  keeperToken = await login('stockkeeper', 'rahasia123');
  const { rows } = await q("SELECT id FROM users WHERE username = 'stockowner'");
  ownerId = rows[0].id;
});

beforeEach(async () => {
  // Reset hanya data di luar user (pertahankan token valid).
  await q(`TRUNCATE stock_movements, receipt_scan_items, receipt_scans,
                  sale_items, sales, sale_counters, product_aliases,
                  products, categories RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await truncateAll();
  await closeDb();
});

function asOwner(req) {
  return req.set('Authorization', `Bearer ${ownerToken}`);
}
function asKeeper(req) {
  return req.set('Authorization', `Bearer ${keeperToken}`);
}

async function createProduct(body) {
  const res = await asOwner(request(app).post('/api/v1/products')).send(body);
  return res;
}

describe('Fase 3 · Barang, kategori, stok', () => {
  // ---------------------------------------------------------------- Barang
  it('POST /products: normalisasi nama → 409 DUPLICATE_PRODUCT dengan details.existing ("KOPI  kapal-api 25G" == "Kopi Kapal Api 25g")', async () => {
    const first = await createProduct({
      name: 'Kopi Kapal Api 25g',
      unit: 'sachet',
      sell_price: 3000,
      buy_price: 2500,
      initial_stock: 10,
    });
    expect(first.status).toBe(201);

    const dup = await createProduct({
      name: 'KOPI  kapal-api 25G',
      unit: 'sachet',
      sell_price: 3000,
      buy_price: 2500,
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_PRODUCT');
    expect(dup.body.error.details.existing).toBeTruthy();
    expect(dup.body.error.details.existing.code).toBe(first.body.data.code);
  });

  it('nama sama dengan SATUAN BERBEDA diterima (rokok bungkus vs batang)', async () => {
    const bungkus = await createProduct({
      name: 'Rokok Gudang Garam',
      unit: 'bungkus',
      sell_price: 25000,
      buy_price: 22000,
    });
    const batang = await createProduct({
      name: 'Rokok Gudang Garam',
      unit: 'batang',
      sell_price: 2500,
      buy_price: 2000,
    });
    expect(bungkus.status).toBe(201);
    expect(batang.status).toBe(201);
    expect(bungkus.body.data.id).not.toBe(batang.body.data.id);
  });

  it('POST /products satu transaksi: stok 0 lalu initial_stock jadi movement; meta.initial_stock_movement terisi', async () => {
    const res = await createProduct({
      name: 'Beras Premium',
      unit: 'kg',
      sell_price: 15000,
      buy_price: 12000,
      initial_stock: 25,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.stock).toBe(25);
    expect(res.body.meta.initial_stock_movement).toBeTruthy();
    expect(res.body.meta.initial_stock_movement.quantity).toBe(25);
    expect(res.body.meta.initial_stock_movement.stock_after).toBe(25);

    const mv = await q(
      `SELECT reason, direction, quantity FROM stock_movements WHERE product_id = $1`,
      [res.body.data.id]
    );
    expect(mv.rows).toHaveLength(1);
    expect(mv.rows[0]).toMatchObject({ reason: 'initial_stock', direction: 'in', quantity: 25 });
  });

  it('initial_stock 0 → tidak ada movement, stock 0', async () => {
    const res = await createProduct({ name: 'Tanpa Stok', unit: 'pcs', sell_price: 1000 });
    expect(res.status).toBe(201);
    expect(res.body.data.stock).toBe(0);
    expect(res.body.meta.initial_stock_movement).toBeNull();
    const mv = await q('SELECT count(*)::int n FROM stock_movements WHERE product_id = $1', [
      res.body.data.id,
    ]);
    expect(mv.rows[0].n).toBe(0);
  });

  it('harga jual < harga beli tetap tersimpan + meta.warnings memuat SELL_BELOW_BUY', async () => {
    const res = await createProduct({
      name: 'Rugi Jual',
      unit: 'pcs',
      sell_price: 800,
      buy_price: 1000,
    });
    expect(res.status).toBe(201);
    expect(res.body.meta.warnings).toContain('SELL_BELOW_BUY');
    expect(res.body.data.sell_price).toBe(800); // tersimpan
  });

  it('PATCH /products/:id yang mengirim stock ditolak 400 VALIDATION_ERROR (details[{in,field,message}])', async () => {
    const created = await createProduct({ name: 'Barang A', unit: 'pcs', sell_price: 1000 });
    const res = await asOwner(request(app).patch(`/api/v1/products/${created.body.data.id}`)).send({
      stock: 999,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details[0]).toMatchObject({ in: 'body', field: 'stock' });
    expect(res.body.error.details[0].message).toBeTruthy();
    const after = await q('SELECT stock FROM products WHERE id = $1', [created.body.data.id]);
    expect(after.rows[0].stock).toBe(0);
  });

  it('POST /products KONKUREN (nama+satuan sama, dua request bersamaan) → tepat satu 201, satu 409 DUPLICATE_PRODUCT, tidak ada 500', async () => {
    const body = { name: 'Barang Balapan', unit: 'pcs', sell_price: 1000, initial_stock: 5 };
    const [a, b] = await Promise.all([
      asOwner(request(app).post('/api/v1/products')).send(body),
      asOwner(request(app).post('/api/v1/products')).send(body),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect([a.status, b.status]).not.toContain(500);

    const dupRes = a.status === 409 ? a : b;
    expect(dupRes.body.error.code).toBe('DUPLICATE_PRODUCT');

    // Tepat satu baris tersimpan, dan ledger konsisten (initial_stock sekali).
    const { rows } = await q(
      "SELECT count(*)::int n FROM products WHERE name_key = 'barang balapan'"
    );
    expect(rows[0].n).toBe(1);
    const mismatch = await q('SELECT * FROM v_stock_mismatch');
    expect(mismatch.rows).toEqual([]);
  });

  it('DELETE = nonaktifkan: riwayat utuh, hilang dari kasir & pencocokan struk', async () => {
    const created = await createProduct({
      name: 'Barang Dihapus',
      unit: 'pcs',
      sell_price: 1000,
      initial_stock: 5,
    });
    const id = created.body.data.id;
    const del = await asOwner(request(app).delete(`/api/v1/products/${id}`));
    expect(del.status).toBe(200);

    const row = await q('SELECT is_active FROM products WHERE id = $1', [id]);
    expect(row.rows[0].is_active).toBe(false);
    // Riwayat (stock_movements) tetap ada.
    const mv = await q('SELECT count(*)::int n FROM stock_movements WHERE product_id = $1', [id]);
    expect(mv.rows[0].n).toBe(1);

    // Hilang dari daftar aktif (yang dipakai layar kasir / pencocokan struk).
    const list = await asOwner(request(app).get('/api/v1/products'));
    expect(list.body.data.find((p) => p.id === id)).toBeUndefined();
  });

  it('Penjaga: GET /products TANPA buy_price; pemilik DENGAN buy_price', async () => {
    await createProduct({ name: 'Rahasia Modal', unit: 'pcs', sell_price: 5000, buy_price: 4000 });
    const keeperList = await asKeeper(request(app).get('/api/v1/products'));
    expect(keeperList.status).toBe(200);
    expect(keeperList.body.data).toHaveLength(1);
    expect(keeperList.body.data[0]).not.toHaveProperty('buy_price');

    const ownerList = await asOwner(request(app).get('/api/v1/products'));
    expect(ownerList.body.data[0]).toHaveProperty('buy_price');
  });

  it('Penjaga: 403 di seluruh endpoint stok', async () => {
    const endpoints = [
      asKeeper(request(app).get('/api/v1/stock')),
      asKeeper(request(app).post('/api/v1/stock/in')).send({ items: [] }),
      asKeeper(request(app).post('/api/v1/stock/adjustments')).send({}),
      asKeeper(request(app).get('/api/v1/stock/movements')),
    ];
    const results = await Promise.all(endpoints);
    for (const r of results) expect(r.status).toBe(403);
  });

  it('Penjaga tidak boleh membuat barang (403)', async () => {
    const res = await asKeeper(request(app).post('/api/v1/products')).send({
      name: 'X',
      unit: 'pcs',
      sell_price: 1000,
    });
    expect(res.status).toBe(403);
  });

  // -------------------------------------------------------------- Kategori
  it('Kategori: category_name dibuat otomatis bila belum ada; category_id dipakai', async () => {
    const withName = await createProduct({
      name: 'Item Kategori',
      unit: 'pcs',
      sell_price: 1000,
      category_name: 'Sembako',
    });
    expect(withName.status).toBe(201);
    expect(withName.body.data.category_name).toBe('Sembako');

    const cats = await asOwner(request(app).get('/api/v1/categories'));
    const sembako = cats.body.data.find((c) => c.name === 'Sembako');
    expect(sembako).toBeTruthy();

    const withId = await createProduct({
      name: 'Item Kategori 2',
      unit: 'pcs',
      sell_price: 1000,
      category_id: sembako.id,
    });
    expect(withId.body.data.category_id).toBe(sembako.id);
  });

  it('Kategori boleh kosong', async () => {
    const res = await createProduct({ name: 'Tanpa Kategori', unit: 'pcs', sell_price: 1000 });
    expect(res.status).toBe(201);
    expect(res.body.data.category_id).toBeNull();
  });

  it('Kategori: 409 DUPLICATE_CATEGORY, 422 CATEGORY_NOT_FOUND, 409 CATEGORY_IN_USE', async () => {
    const c = await asOwner(request(app).post('/api/v1/categories')).send({ name: 'Minuman' });
    expect(c.status).toBe(201);

    const dup = await asOwner(request(app).post('/api/v1/categories')).send({ name: 'minuman' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_CATEGORY');

    const notFound = await createProduct({
      name: 'Produk Cat Salah',
      unit: 'pcs',
      sell_price: 1000,
      category_id: '00000000-0000-4000-8000-000000000000',
    });
    expect(notFound.status).toBe(422);
    expect(notFound.body.error.code).toBe('CATEGORY_NOT_FOUND');

    // Pakai kategori, lalu coba hapus -> CATEGORY_IN_USE
    await createProduct({
      name: 'Dipakai',
      unit: 'pcs',
      sell_price: 1000,
      category_id: c.body.data.id,
    });
    const del = await asOwner(request(app).delete(`/api/v1/categories/${c.body.data.id}`));
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('CATEGORY_IN_USE');
  });

  // ------------------------------------------------------------------ Stok
  it('GET /stock terurut Habis → Menipis → Tersedia dengan meta.summary', async () => {
    // Tersedia: stock 100 > min 10
    await createProduct({ name: 'A Tersedia', unit: 'pcs', sell_price: 1000, min_stock: 10, initial_stock: 100 });
    // Menipis: stock 5 <= min 10 (dan > 0)
    await createProduct({ name: 'B Menipis', unit: 'pcs', sell_price: 1000, min_stock: 10, initial_stock: 5 });
    // Habis: stock 0
    await createProduct({ name: 'C Habis', unit: 'pcs', sell_price: 1000, min_stock: 10, initial_stock: 0 });

    const res = await asOwner(request(app).get('/api/v1/stock'));
    expect(res.status).toBe(200);
    expect(res.body.data.map((p) => p.stock_status)).toEqual([
      'out_of_stock',
      'low_stock',
      'available',
    ]);
    expect(res.body.meta.summary).toMatchObject({ out_of_stock: 1, low_stock: 1, available: 1, total: 3 });
  });

  it('POST /stock/in: semua-atau-tidak-sama-sekali + request_id membuat submit ganda terhitung sekali', async () => {
    const p1 = (await createProduct({ name: 'In Satu', unit: 'pcs', sell_price: 1000 })).body.data;
    const p2 = (await createProduct({ name: 'In Dua', unit: 'pcs', sell_price: 1000 })).body.data;

    const payload = {
      request_id: 'req-fixed-1',
      items: [
        { product_id: p1.id, quantity: 5 },
        { product_id: p2.id, quantity: 7 },
      ],
    };

    const first = await asOwner(request(app).post('/api/v1/stock/in')).send(payload);
    expect(first.status).toBe(200);
    expect(first.body.meta.replayed).toBe(false);
    expect(first.body.data).toHaveLength(2);

    // Kirim lagi dengan request_id sama → replayed:true, stok hanya bertambah sekali.
    const second = await asOwner(request(app).post('/api/v1/stock/in')).send(payload);
    expect(second.status).toBe(200);
    expect(second.body.meta.replayed).toBe(true);

    const s1 = await q('SELECT stock FROM products WHERE id = $1', [p1.id]);
    const s2 = await q('SELECT stock FROM products WHERE id = $1', [p2.id]);
    expect(s1.rows[0].stock).toBe(5);
    expect(s2.rows[0].stock).toBe(7);
  });

  it('POST /stock/in: bila satu baris gagal, TIDAK ADA yang tersimpan (atomik)', async () => {
    const p1 = (await createProduct({ name: 'Atomik Satu', unit: 'pcs', sell_price: 1000 })).body.data;
    const res = await asOwner(request(app).post('/api/v1/stock/in')).send({
      request_id: 'req-atomic-fail',
      items: [
        { product_id: p1.id, quantity: 5 },
        { product_id: '00000000-0000-4000-8000-000000000000', quantity: 3 },
      ],
    });
    expect(res.status).toBe(422);
    const s1 = await q('SELECT stock FROM products WHERE id = $1', [p1.id]);
    expect(s1.rows[0].stock).toBe(0);
    const mv = await q('SELECT count(*)::int n FROM stock_movements WHERE request_id = $1', [
      'req-atomic-fail',
    ]);
    expect(mv.rows[0].n).toBe(0);
  });

  it('POST /stock/adjustments: note wajib (400), 422 INSUFFICIENT_STOCK bila pengurangan melebihi stok', async () => {
    const p = (await createProduct({ name: 'Adj Produk', unit: 'pcs', sell_price: 1000, initial_stock: 3 })).body.data;

    const noNote = await asOwner(request(app).post('/api/v1/stock/adjustments')).send({
      product_id: p.id,
      quantity: 1,
      direction: 'out',
    });
    expect(noNote.status).toBe(400);

    const tooMuch = await asOwner(request(app).post('/api/v1/stock/adjustments')).send({
      product_id: p.id,
      quantity: 100,
      direction: 'out',
      note: 'rusak',
    });
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.error.code).toBe('INSUFFICIENT_STOCK');

    const ok = await asOwner(request(app).post('/api/v1/stock/adjustments')).send({
      product_id: p.id,
      quantity: 1,
      direction: 'out',
      note: 'rusak 1',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.reason).toBe('adjustment_out');
  });

  it('GET /stock/movements memuat reason_label, stock_before/after, created_by_name', async () => {
    const p = (await createProduct({
      name: 'Riwayat Produk',
      unit: 'pcs',
      sell_price: 1000,
      initial_stock: 4,
    })).body.data;

    const res = await asOwner(request(app).get('/api/v1/stock/movements'));
    expect(res.status).toBe(200);
    const row = res.body.data.find((m) => m.product_id === p.id && m.reason === 'initial_stock');
    expect(row).toBeTruthy();
    expect(row.reason_label).toBe('Stok awal');
    expect(row.stock_before).toBe(0);
    expect(row.stock_after).toBe(4);
    expect(row.created_by_name).toBeTruthy();
  });

  // ------------------------------------------------------------------ DoD
  it('DoD: saldo stok semua barang = buku besar (v_stock_mismatch kosong)', async () => {
    // Buat beberapa gerakan campuran.
    const a = (await createProduct({ name: 'DoD A', unit: 'pcs', sell_price: 1000, initial_stock: 10 })).body.data;
    const b = (await createProduct({ name: 'DoD B', unit: 'pcs', sell_price: 1000, initial_stock: 0 })).body.data;
    await asOwner(request(app).post('/api/v1/stock/in')).send({
      request_id: 'dod-in',
      items: [{ product_id: b.id, quantity: 20 }],
    });
    await asOwner(request(app).post('/api/v1/stock/adjustments')).send({
      product_id: a.id,
      quantity: 3,
      direction: 'out',
      note: 'susut',
    });

    const mismatch = await q('SELECT * FROM v_stock_mismatch');
    expect(mismatch.rows).toEqual([]);

    // Verifikasi langsung juga: untuk SEMUA produk, saldo = jumlah ledger.
    const bad = await q(
      `SELECT count(*)::int n FROM products p
        WHERE p.stock <> COALESCE(
          (SELECT SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END)
             FROM stock_movements m WHERE m.product_id = p.id), 0)`
    );
    expect(bad.rows[0].n).toBe(0);
  });
});
