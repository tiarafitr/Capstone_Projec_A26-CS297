import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { q, closeDb, truncateAll } from './helpers/db.js';
import { createTestUser } from './helpers/users.js';
import { businessDate } from '../src/lib/time.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-khusus-uji';

const app = createApp();
let ownerToken;
let keeperToken;
let keeperId;

const asOwner = (r) => r.set('Authorization', `Bearer ${ownerToken}`);
const asKeeper = (r) => r.set('Authorization', `Bearer ${keeperToken}`);

// Telusuri rekursif: apakah `key` muncul sebagai PROPERTI di objek mana pun.
function hasKeyDeep(value, key) {
  if (Array.isArray(value)) return value.some((v) => hasKeyDeep(v, key));
  if (value && typeof value === 'object') {
    if (Object.prototype.hasOwnProperty.call(value, key)) return true;
    return Object.values(value).some((v) => hasKeyDeep(v, key));
  }
  return false;
}

async function createProduct(body) {
  return (await asOwner(request(app).post('/api/v1/products')).send(body)).body.data;
}
async function sell(items, { token = ownerToken, confirm = true, method = 'cash', paid } = {}) {
  return request(app)
    .post('/api/v1/sales')
    .set('Authorization', `Bearer ${token}`)
    .send({ items, payment_method: method, amount_paid: paid, confirm_payment: confirm });
}

beforeAll(async () => {
  await q('SELECT 1');
  await truncateAll();
  await createTestUser({ username: 'dbowner', password: 'rahasia123', role: 'owner' });
  await createTestUser({ username: 'dbkeeper', password: 'rahasia123', role: 'keeper' });
  ownerToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'dbowner', password: 'rahasia123' })).body.data.token;
  keeperToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'dbkeeper', password: 'rahasia123' })).body.data.token;
  keeperId = (await q("SELECT id FROM users WHERE username='dbkeeper'")).rows[0].id;
});

beforeEach(async () => {
  await q(`TRUNCATE stock_movements, receipt_scan_items, receipt_scans,
                  sale_items, sales, sale_counters, product_aliases,
                  products, categories RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await truncateAll();
  await closeDb();
});

describe('Fase 6 · Dashboard & laporan', () => {
  it('GET /dashboard pemilik: bentuk §E lengkap, ketiga metode selalu muncul, has_data false tanpa penjualan', async () => {
    const res = await asOwner(request(app).get('/api/v1/dashboard'));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.role).toBe('owner');
    expect(d.date).toBe(businessDate());
    expect(d.timezone).toBe('Asia/Jakarta');
    expect(d.sales_today).toEqual({
      total_sales: 0, transaction_count: 0, items_sold: 0, gross_profit: 0, average_per_transaction: 0,
    });
    expect(d.payment_methods.map((p) => p.payment_method)).toEqual(['cash', 'qris', 'dana']);
    expect(d.stock).toHaveProperty('total_products');
    expect(d.stock).toHaveProperty('low_stock_items');
    expect(d.stock).toHaveProperty('out_of_stock_items');
    expect(d.top_products.has_data).toBe(false);
    expect(Array.isArray(d.sales_by_hour)).toBe(true);
    expect(d).toHaveProperty('receipt_scans_needing_review');
  });

  it('GET /dashboard penjaga: hanya miliknya, TANPA gross_profit & data kasir lain', async () => {
    const p = await createProduct({ name: 'Dash K', unit: 'pcs', sell_price: 2000, buy_price: 1000, initial_stock: 100 });
    await sell([{ product_id: p.id, quantity: 2 }], { token: keeperToken });
    // Penjualan pemilik tidak boleh terlihat oleh penjaga.
    await sell([{ product_id: p.id, quantity: 5 }], { token: ownerToken });

    const res = await asKeeper(request(app).get('/api/v1/dashboard'));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.role).toBe('keeper');
    expect(d.my_sales_today.total_sales).toBe(4000); // 2×2000, hanya milik penjaga
    expect(d.my_sales_today.transaction_count).toBe(1);
    expect(d.my_pending_sales).toBe(0);
    // Pemeriksaan STRUKTURAL: kunci gross_profit TIDAK ADA di objek mana pun.
    expect(hasKeyDeep(res.body, 'gross_profit')).toBe(false);
    // Tidak ada data kasir lain: field yang mungkin menunjuk kasir lain tidak ada.
    expect(hasKeyDeep(res.body, 'cashier_id')).toBe(false);
  });

  it('STRUKTURAL: penjaga GET /products tanpa kunci buy_price di objek mana pun', async () => {
    await createProduct({ name: 'BuyPrice Guard', unit: 'pcs', sell_price: 5000, buy_price: 3000, initial_stock: 5 });
    const res = await asKeeper(request(app).get('/api/v1/products'));
    expect(res.status).toBe(200);
    expect(hasKeyDeep(res.body, 'buy_price')).toBe(false);
    // Pemilik HARUS menerima buy_price (kontrol).
    const ownerRes = await asOwner(request(app).get('/api/v1/products'));
    expect(hasKeyDeep(ownerRes.body, 'buy_price')).toBe(true);
  });

  it('KECOCOKAN: dashboard vs laporan untuk tanggal sama IDENTIK (total_sales, transaction_count, items_sold, gross_profit)', async () => {
    const a = await createProduct({ name: 'Cocok A', unit: 'pcs', sell_price: 5000, buy_price: 3000, initial_stock: 100 });
    const b = await createProduct({ name: 'Cocok B', unit: 'pcs', sell_price: 2000, buy_price: 1500, initial_stock: 100 });
    await sell([{ product_id: a.id, quantity: 3 }, { product_id: b.id, quantity: 4 }], { method: 'qris' });
    await sell([{ product_id: a.id, quantity: 1 }], { method: 'cash', paid: 5000 });

    const dash = (await asOwner(request(app).get('/api/v1/dashboard'))).body.data.sales_today;
    const rep = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data.summary;

    expect(dash.total_sales).toBe(rep.total_sales);
    expect(dash.transaction_count).toBe(rep.transaction_count);
    expect(dash.items_sold).toBe(rep.items_sold);
    expect(dash.gross_profit).toBe(rep.gross_profit);
    // Nilai konkret.
    expect(rep.transaction_count).toBe(2);
    expect(rep.items_sold).toBe(8);
    // gross_profit: (3*2000 + 4*500) + (1*2000) = 6000+2000+2000 = 10000? hitung:
    // A: 3*(5000-3000)=6000, B: 4*(2000-1500)=2000, plus A:1*2000=2000 => 10000
    expect(rep.gross_profit).toBe(10000);
  });

  it('gross_profit dari SNAPSHOT: ubah harga produk setelah transaksi, laporan lama tidak bergerak', async () => {
    const p = await createProduct({ name: 'Snap Rep', unit: 'pcs', sell_price: 5000, buy_price: 3000, initial_stock: 100 });
    await sell([{ product_id: p.id, quantity: 2 }]);
    const before = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data.summary;
    expect(before.gross_profit).toBe(4000); // 2*(5000-3000)

    await asOwner(request(app).patch(`/api/v1/products/${p.id}`)).send({ sell_price: 9999, buy_price: 1 });
    const after = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data.summary;
    expect(after.gross_profit).toBe(4000);
    expect(after.total_sales).toBe(10000);
  });

  it('pending & cancelled tidak dihitung, tapi muncul di not_counted; transaksi cancellled tidak mengurangi stok', async () => {
    const p = await createProduct({ name: 'NotCounted', unit: 'pcs', sell_price: 1000, buy_price: 500, initial_stock: 100 });
    await sell([{ product_id: p.id, quantity: 2 }]); // completed
    const pending = await sell([{ product_id: p.id, quantity: 3 }], { confirm: false });
    const cancelTarget = await sell([{ product_id: p.id, quantity: 4 }], { confirm: false });
    await asOwner(request(app).post(`/api/v1/sales/${cancelTarget.body.data.id}/cancel`)).send({ reason: 'x' });

    const rep = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data;
    expect(rep.summary.transaction_count).toBe(1); // hanya yang completed
    expect(rep.not_counted.pending_count).toBe(1);
    expect(rep.not_counted.cancelled_count).toBe(1);

    // Stok: hanya completed (2) terpotong; pending & cancelled tidak.
    const stock = (await q('SELECT stock FROM products WHERE id = $1', [p.id])).rows[0].stock;
    expect(stock).toBe(98);
    expect(pending.body.data.status).toBe('pending');
  });

  it('per segmen: by_payment_method ketiganya muncul, by_product, by_date', async () => {
    const p = await createProduct({ name: 'Segmen', unit: 'pcs', sell_price: 2000, buy_price: 1000, initial_stock: 100 });
    await sell([{ product_id: p.id, quantity: 2 }], { method: 'cash', paid: 4000 });
    await sell([{ product_id: p.id, quantity: 1 }], { method: 'dana' });

    const rep = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data;
    expect(rep.by_payment_method.map((x) => x.payment_method)).toEqual(['cash', 'qris', 'dana']);
    const cash = rep.by_payment_method.find((x) => x.payment_method === 'cash');
    const qris = rep.by_payment_method.find((x) => x.payment_method === 'qris');
    expect(cash.total_sales).toBe(4000);
    expect(qris.total_sales).toBe(0); // muncul walau 0
    expect(rep.by_product[0].quantity_sold).toBe(3);
    expect(rep.by_date.length).toBe(1);
    expect(rep.by_date[0].date).toBe(businessDate());
  });

  it('tanpa parameter = hari ini; date eksplisit; from+to', async () => {
    const today = businessDate();
    const noParam = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data;
    expect(noParam.period).toEqual({ from: today, to: today });

    const withDate = (await asOwner(request(app).get(`/api/v1/reports/sales?date=${today}`))).body.data;
    expect(withDate.period).toEqual({ from: today, to: today });

    const range = (await asOwner(request(app).get(`/api/v1/reports/sales?from=${today}&to=${today}`))).body.data;
    expect(range.period).toEqual({ from: today, to: today });
  });

  it('INVALID_PERIOD: format salah, from>to, periode terlalu panjang — SEMUA 400 INVALID_PERIOD', async () => {
    // 1) format tanggal salah
    const badFmt = await asOwner(request(app).get('/api/v1/reports/sales?date=15-11-2026'));
    expect(badFmt.status).toBe(400);
    expect(badFmt.body.error.code).toBe('INVALID_PERIOD');

    // 2) from > to
    const badRange = await asOwner(request(app).get('/api/v1/reports/sales?from=2026-11-15&to=2026-11-01'));
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('INVALID_PERIOD');

    // 3) periode > 366 hari
    const tooLong = await asOwner(request(app).get('/api/v1/reports/sales?from=2025-01-01&to=2026-01-05'));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe('INVALID_PERIOD');
  });

  it('batas: tepat 366 hari LOLOS, 367 hari 422 INVALID_PERIOD', async () => {
    // 2025-01-01 .. 2026-01-01 inklusif = 366 hari.
    const exact = await asOwner(request(app).get('/api/v1/reports/sales?from=2025-01-01&to=2026-01-01'));
    expect(exact.status).toBe(200);
    expect(exact.body.data.period).toEqual({ from: '2025-01-01', to: '2026-01-01' });

    // 2025-01-01 .. 2026-01-02 inklusif = 367 hari.
    const over = await asOwner(request(app).get('/api/v1/reports/sales?from=2025-01-01&to=2026-01-02'));
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('INVALID_PERIOD');
  });

  it('hari tanpa transaksi: angka 0, has_data false, bukan error', async () => {
    const res = await asOwner(request(app).get('/api/v1/reports/sales?date=2026-03-03'));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.summary.total_sales).toBe(0);
    expect(d.summary.transaction_count).toBe(0);
    expect(d.has_data).toBe(false);
    expect(d.by_payment_method.map((p) => p.total_sales)).toEqual([0, 0, 0]);
  });

  it('penjaga 403 di /reports/sales', async () => {
    const res = await asKeeper(request(app).get('/api/v1/reports/sales'));
    expect(res.status).toBe(403);
  });

  it('ALUR A→F: login → daftar barang → stok masuk → pindai struk → koreksi → confirm → penjualan → dashboard → laporan; dashboard = laporan', async () => {
    // A. login (pakai token owner yang ada).
    // B. daftar barang.
    const p = await createProduct({ name: 'Alur Indomie', unit: 'pcs', sell_price: 3500, buy_price: 2500, initial_stock: 0 });
    const gula = await createProduct({ name: 'Alur Gula', unit: 'kg', sell_price: 15000, buy_price: 12000, initial_stock: 0 });

    // C. stok masuk manual (request_id idempotent).
    const sin = await asOwner(request(app).post('/api/v1/stock/in')).send({
      items: [{ product_id: p.id, quantity: 20 }],
      request_id: 'alur-stok-1',
      note: 'kulakan',
    });
    expect([200, 201]).toContain(sin.status);

    // D. pindai struk (clean) -> auto apply gula/telur? clean mock butuh 3 barang yang cocok.
    //    Untuk alur A→F sederhana, pakai skenario 'review' lalu koreksi satu item.
    const PNG = Buffer.from(
      '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000A49444154789C6360000002000100FFFF03000006000557BFABD40000000049454E44AE426082',
      'hex'
    );
    // seed produk yang cocok dengan mock review (3 barang + 1 tak terdaftar).
    const indomie = await createProduct({ name: 'Indomie Goreng Original', unit: 'pcs', sell_price: 3500, buy_price: 2500, initial_stock: 5 });
    const gulaP = await createProduct({ name: 'Gula Pasir Putih', unit: 'kg', sell_price: 15000, buy_price: 12000, initial_stock: 5 });
    const telur = await createProduct({ name: 'Telur Ayam Negeri', unit: 'kg', sell_price: 30000, buy_price: 27000, initial_stock: 5 });

    const scan = await asOwner(request(app).post('/api/v1/receipts?scenario=review'))
      .attach('image', PNG, { filename: 'struk.png', contentType: 'image/png' });
    expect(scan.status).toBe(201);
    expect(scan.body.data.status).toBe('needs_review');

    // E. koreksi item tak terdaftar -> gula, lalu confirm.
    const openItem = scan.body.data.items.find((i) => i.status !== 'matched');
    await asOwner(request(app).patch(`/api/v1/receipts/${scan.body.data.id}/items/${openItem.id}`)).send({ product_id: gulaP.id });
    const confirm = await asOwner(request(app).post(`/api/v1/receipts/${scan.body.data.id}/confirm`)).send({});
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.status).toBe('confirmed');

    // F. penjualan.
    const sale = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: indomie.id, quantity: 2 }, { product_id: gulaP.id, quantity: 1 }],
      payment_method: 'cash',
      amount_paid: 50000,
      confirm_payment: true,
    });
    expect(sale.status).toBe(201);
    expect(sale.body.data.status).toBe('completed');

    // dashboard vs laporan IDENTIK.
    const dash = (await asOwner(request(app).get('/api/v1/dashboard'))).body.data.sales_today;
    const rep = (await asOwner(request(app).get('/api/v1/reports/sales'))).body.data.summary;
    expect(dash.total_sales).toBe(rep.total_sales);
    expect(dash.transaction_count).toBe(rep.transaction_count);
    expect(dash.items_sold).toBe(rep.items_sold);
    expect(dash.gross_profit).toBe(rep.gross_profit);

    // total: indomie 2*3500=7000 + gula 1*15000=15000 = 22000.
    expect(rep.total_sales).toBe(22000);
    expect(rep.items_sold).toBe(3);
    expect(rep.gross_profit).toBe(2 * 1000 + 1 * 3000); // 5000

    // Saldo = buku besar (DoD).
    const mismatch = await q('SELECT * FROM v_stock_mismatch');
    expect(mismatch.rows).toEqual([]);
    void gula;
    void p;
    void telur;
  });
});
