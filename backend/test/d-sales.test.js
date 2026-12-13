import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { q, closeDb, truncateAll } from './helpers/db.js';
import { createTestUser } from './helpers/users.js';
import { businessDate } from '../src/lib/time.js';
import { MULTI_ITEM_CART } from './helpers/fixtures.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-khusus-uji';

const app = createApp();

let ownerToken;
let keeperToken;
let ownerId;
let keeperId;

function asOwner(req) {
  return req.set('Authorization', `Bearer ${ownerToken}`);
}
function asKeeper(req) {
  return req.set('Authorization', `Bearer ${keeperToken}`);
}

async function createProduct(body) {
  const res = await asOwner(request(app).post('/api/v1/products')).send(body);
  return res.body.data;
}

async function stock() {
  return (await asOwner(request(app).get('/api/v1/stock'))).body.data;
}

beforeAll(async () => {
  await q('SELECT 1');
  await truncateAll();
  await createTestUser({ username: 'saleowner', password: 'rahasia123', role: 'owner' });
  await createTestUser({ username: 'salekeeper', password: 'rahasia123', role: 'keeper' });
  ownerToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'saleowner', password: 'rahasia123' })).body.data.token;
  keeperToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'salekeeper', password: 'rahasia123' })).body.data.token;
  ownerId = (await q("SELECT id FROM users WHERE username='saleowner'")).rows[0].id;
  keeperId = (await q("SELECT id FROM users WHERE username='salekeeper'")).rows[0].id;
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

describe('Fase 4 · Penjualan & stok keluar', () => {
  it('POST /sales/preview: total tanpa menyimpan, available/sufficient/problem/max_quantity per baris + can_proceed', async () => {
    const p = await createProduct({ name: 'Prev A', unit: 'pcs', sell_price: 2000, buy_price: 1500, initial_stock: 10 });
    const res = await asOwner(request(app).post('/api/v1/sales/preview')).send({
      items: [{ product_id: p.id, quantity: 3 }],
    });
    expect(res.status).toBe(200);
    const line = res.body.data.items[0];
    expect(line).toMatchObject({ available: 10, sufficient: true, problem: null, max_quantity: 10 });
    expect(line.subtotal).toBe(6000);
    expect(res.body.data.total_amount).toBe(6000);
    expect(res.body.data.can_proceed).toBe(true);

    // Tidak menyimpan.
    expect((await q('SELECT count(*)::int n FROM sales')).rows[0].n).toBe(0);
  });

  it('preview: stok kurang → can_proceed false, problem INSUFFICIENT_STOCK', async () => {
    const p = await createProduct({ name: 'Prev Kurang', unit: 'pcs', sell_price: 1000, initial_stock: 1 });
    const res = await asOwner(request(app).post('/api/v1/sales/preview')).send({
      items: [{ product_id: p.id, quantity: 5 }],
    });
    expect(res.body.data.items[0].sufficient).toBe(false);
    expect(res.body.data.items[0].problem).toBe('INSUFFICIENT_STOCK');
    expect(res.body.data.can_proceed).toBe(false);
  });

  it('Keranjang: baris kembar DIGABUNG jadi satu sale_item; jumlah non-integer ditolak', async () => {
    const p = await createProduct({ name: 'Gabung', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const res = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [
        { product_id: p.id, quantity: 2 },
        { product_id: p.id, quantity: 3 },
      ],
      payment_method: 'qris',
      confirm_payment: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].quantity).toBe(5);

    const bad = await asOwner(request(app).post('/api/v1/sales/preview')).send({
      items: [{ product_id: p.id, quantity: 1.5 }],
    });
    expect(bad.status).toBe(400);
  });

  it('barang nonaktif → 422 PRODUCT_INACTIVE', async () => {
    const p = await createProduct({ name: 'Nonaktif', unit: 'pcs', sell_price: 1000, initial_stock: 5 });
    await asOwner(request(app).delete(`/api/v1/products/${p.id}`));
    const res = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }],
      payment_method: 'qris',
      confirm_payment: true,
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PRODUCT_INACTIVE');
  });

  it('Total dihitung server & snapshot harga: ubah harga setelah transaksi, laporan lama tidak berubah', async () => {
    const p = await createProduct({ name: 'Snapshot', unit: 'pcs', sell_price: 3000, buy_price: 2000, initial_stock: 10 });
    const sale = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 2 }],
      payment_method: 'qris',
      confirm_payment: true,
    });
    expect(sale.body.data.total_amount).toBe(6000);
    expect(sale.body.data.items[0].unit_price).toBe(3000);
    expect(sale.body.data.items[0].unit_cost).toBe(2000);

    // Ubah harga produk.
    await asOwner(request(app).patch(`/api/v1/products/${p.id}`)).send({ sell_price: 9999, buy_price: 8888 });

    const again = await asOwner(request(app).get(`/api/v1/sales/${sale.body.data.id}`));
    expect(again.body.data.total_amount).toBe(6000);
    expect(again.body.data.items[0].unit_price).toBe(3000);
    expect(again.body.data.items[0].unit_cost).toBe(2000);
  });

  it('Satu langkah (confirm_payment:true) → completed & stok berkurang; meta.stock_updates lengkap', async () => {
    const p = await createProduct({ name: 'Satu Langkah', unit: 'pcs', sell_price: 2000, buy_price: 1500, initial_stock: 10, min_stock: 2 });
    const res = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 3 }],
      payment_method: 'cash',
      amount_paid: 10000,
      confirm_payment: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('completed');
    expect(res.body.data.change_amount).toBe(4000); // 10000-6000
    const upd = res.body.meta.stock_updates[0];
    expect(upd).toMatchObject({ quantity: 3, stock_before: 10, stock_after: 7 });
    expect(upd.stock_status).toBeTruthy();
    expect(upd.stock_status_label).toBeTruthy();
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(7);
  });

  it('Dua langkah: pending (stok belum berubah) → confirm-payment (stok berkurang)', async () => {
    const p = await createProduct({ name: 'Dua Langkah', unit: 'pcs', sell_price: 2000, buy_price: 1500, initial_stock: 10 });
    const created = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 4 }],
      payment_method: 'cash',
      confirm_payment: false,
    });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('pending');
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(10); // belum berubah

    const confirmed = await asOwner(request(app).post(`/api/v1/sales/${created.body.data.id}/confirm-payment`)).send({
      amount_paid: 8000,
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe('completed');
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(6);
  });

  it('Tunai: kosong = uang pas; kurang → 422 PAYMENT_INSUFFICIENT details.shortfall', async () => {
    const p = await createProduct({ name: 'Tunai', unit: 'pcs', sell_price: 5000, initial_stock: 10 });
    const pas = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 2 }],
      payment_method: 'cash',
      confirm_payment: true,
    });
    expect(pas.body.data.amount_paid).toBe(10000);
    expect(pas.body.data.change_amount).toBe(0);

    const kurang = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 2 }],
      payment_method: 'cash',
      amount_paid: 5000,
      confirm_payment: true,
    });
    expect(kurang.status).toBe(422);
    expect(kurang.body.error.code).toBe('PAYMENT_INSUFFICIENT');
    expect(kurang.body.error.details.shortfall).toBe(5000);
  });

  it('QRIS/DANA dicatat sebesar total; amount_paid beda → 422 PAYMENT_AMOUNT_MISMATCH', async () => {
    const p = await createProduct({ name: 'Qris', unit: 'pcs', sell_price: 5000, initial_stock: 10 });
    const ok = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }],
      payment_method: 'qris',
      confirm_payment: true,
    });
    expect(ok.body.data.amount_paid).toBe(5000);
    expect(ok.body.data.change_amount).toBe(0);

    const mismatch = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }],
      payment_method: 'dana',
      amount_paid: 4000,
      confirm_payment: true,
    });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('PAYMENT_AMOUNT_MISMATCH');
  });

  it('sale_number TRX-YYYYMMDD-NNNN via sale_counters; business_date = hari ini Asia/Jakarta', async () => {
    const p = await createProduct({ name: 'Nomor', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const s1 = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }], payment_method: 'qris', confirm_payment: true,
    });
    const s2 = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }], payment_method: 'qris', confirm_payment: true,
    });
    const today = businessDate();
    const ymd = today.replace(/-/g, '');
    expect(s1.body.data.sale_number).toMatch(new RegExp(`^TRX-${ymd}-\\d{4}$`));
    expect(s1.body.data.business_date).toBe(today);
    // Urutan seq naik.
    const n1 = Number(s1.body.data.sale_number.split('-')[2]);
    const n2 = Number(s2.body.data.sale_number.split('-')[2]);
    expect(n2).toBe(n1 + 1);
  });

  it('businessDate: pukul 01.30 WIB tetap tanggal hari itu (bukan kemarin)', () => {
    // 2026-11-15T01:30:00+07:00 = 2026-11-14T18:30:00Z
    const instant = new Date('2026-11-14T18:30:00Z');
    expect(businessDate(instant)).toBe('2026-11-15');
    // 2026-11-14T23:30:00+07:00 = 2026-11-14T16:30:00Z -> tetap 14
    expect(businessDate(new Date('2026-11-14T16:30:00Z'))).toBe('2026-11-14');
  });

  it('gross_profit HANYA untuk pemilik: penjaga tidak memuat kunci sama sekali (POST, GET, GET :id)', async () => {
    const p = await createProduct({ name: 'Profit', unit: 'pcs', sell_price: 5000, buy_price: 3000, initial_stock: 10 });
    const created = await asKeeper(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 2 }],
      payment_method: 'qris',
      confirm_payment: true,
    });
    expect(created.status).toBe(201);
    expect('gross_profit' in created.body.data).toBe(false);

    const list = await asKeeper(request(app).get('/api/v1/sales'));
    expect('gross_profit' in list.body.data[0]).toBe(false);

    const detail = await asKeeper(request(app).get(`/api/v1/sales/${created.body.data.id}`));
    expect('gross_profit' in detail.body.data).toBe(false);

    // Pemilik: ada gross_profit.
    const ownerDetail = await asOwner(request(app).get(`/api/v1/sales/${created.body.data.id}`));
    expect(ownerDetail.body.data.gross_profit).toBe(4000); // (5000-3000)*2
  });

  it('Idempotency-Key: kirim dua kali → satu transaksi, replayed true, stok dipotong sekali', async () => {
    const p = await createProduct({ name: 'Idem', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const payload = { items: [{ product_id: p.id, quantity: 2 }], payment_method: 'qris', confirm_payment: true };
    const a = await asOwner(request(app).post('/api/v1/sales')).set('Idempotency-Key', 'sale-key-1').send(payload);
    const b = await asOwner(request(app).post('/api/v1/sales')).set('Idempotency-Key', 'sale-key-1').send(payload);
    expect(a.status).toBe(201);
    expect(a.body.meta.replayed).toBe(false);
    expect(b.body.meta.replayed).toBe(true);
    expect(b.body.data.id).toBe(a.body.data.id);
    expect((await q('SELECT count(*)::int n FROM sales')).rows[0].n).toBe(1);
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(8); // dipotong sekali
  });

  it('confirm-payment dipanggil ulang → replayed, stok tidak dipotong lagi; cancel setelah completed → 409 SALE_ALREADY_COMPLETED', async () => {
    const p = await createProduct({ name: 'Konfirm Ulang', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const created = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 3 }], payment_method: 'cash', confirm_payment: false,
    });
    const id = created.body.data.id;
    const c1 = await asOwner(request(app).post(`/api/v1/sales/${id}/confirm-payment`)).send({});
    expect(c1.status).toBe(200);
    const c2 = await asOwner(request(app).post(`/api/v1/sales/${id}/confirm-payment`)).send({});
    expect(c2.status).toBe(200);
    expect(c2.body.meta.replayed).toBe(true);
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(7); // hanya sekali potong

    const cancel = await asOwner(request(app).post(`/api/v1/sales/${id}/cancel`)).send({});
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.code).toBe('SALE_ALREADY_COMPLETED');
  });

  it('cancel: hanya pending; transaksi dianggap batal → confirm → 409 SALE_CANCELLED', async () => {
    const p = await createProduct({ name: 'Batal', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const created = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }], payment_method: 'cash', confirm_payment: false,
    });
    const id = created.body.data.id;
    const cancel = await asOwner(request(app).post(`/api/v1/sales/${id}/cancel`)).send({ reason: 'salah input' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('cancelled');

    const confirm = await asOwner(request(app).post(`/api/v1/sales/${id}/confirm-payment`)).send({});
    expect(confirm.status).toBe(409);
    expect(confirm.body.error.code).toBe('SALE_CANCELLED');
    expect((await stock()).find((x) => x.id === p.id).stock).toBe(10); // tidak pernah dipotong
  });

  it('Penjaga: GET /sales hanya miliknya; tidak bisa buka milik orang lain lewat id (404)', async () => {
    const p = await createProduct({ name: 'Kepemilikan', unit: 'pcs', sell_price: 1000, initial_stock: 20 });
    const ownerSale = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }], payment_method: 'qris', confirm_payment: true,
    });
    const keeperSale = await asKeeper(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p.id, quantity: 1 }], payment_method: 'qris', confirm_payment: true,
    });
    expect(keeperSale.status).toBe(201);

    const keeperList = await asKeeper(request(app).get('/api/v1/sales'));
    expect(keeperList.body.data.every((s) => s.cashier_id === keeperId)).toBe(true);
    expect(keeperList.body.data.find((s) => s.id === ownerSale.body.data.id)).toBeUndefined();

    const openOther = await asKeeper(request(app).get(`/api/v1/sales/${ownerSale.body.data.id}`));
    expect(openOther.status).toBe(404);

    // Pemilik melihat semua.
    const ownerList = await asOwner(request(app).get('/api/v1/sales'));
    expect(ownerList.body.data.length).toBe(2);
  });

  it('MULTI_ITEM_CART: keranjang banyak barang (4 baris) → total & item benar', async () => {
    // Buat barang nyata untuk fixture (kode berbeda, harga dari fixture).
    const products = [];
    for (const f of MULTI_ITEM_CART) {
      const p = await createProduct({
        name: `Multi ${f.productCode}`,
        unit: 'pcs',
        sell_price: f.unitPrice,
        buy_price: f.unitCost,
        initial_stock: 100,
      });
      products.push({ ...f, id: p.id });
    }
    const items = products.map((p) => ({ product_id: p.id, quantity: p.quantity }));
    const preview = await asOwner(request(app).post('/api/v1/sales/preview')).send({ items });
    const expectedTotal = MULTI_ITEM_CART.reduce((acc, f) => acc + f.quantity * f.unitPrice, 0);
    expect(preview.body.data.total_amount).toBe(expectedTotal);

    const sale = await asOwner(request(app).post('/api/v1/sales')).send({
      items, payment_method: 'qris', confirm_payment: true,
    });
    expect(sale.status).toBe(201);
    expect(sale.body.data.items).toHaveLength(4);
    expect(sale.body.data.total_amount).toBe(expectedTotal);
  });

  it('KONKURENSI: dua penjualan bersamaan, stok cuma cukup satu → satu 201, satu 422 INSUFFICIENT_STOCK, stok tak negatif', async () => {
    const p = await createProduct({ name: 'Balapan Jual', unit: 'pcs', sell_price: 1000, initial_stock: 1 });
    const payload = { items: [{ product_id: p.id, quantity: 1 }], payment_method: 'qris', confirm_payment: true };

    const [a, b] = await Promise.all([
      asOwner(request(app).post('/api/v1/sales')).send(payload),
      asOwner(request(app).post('/api/v1/sales')).send(payload),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 422]);
    const failed = a.status === 422 ? a : b;
    expect(failed.body.error.code).toBe('INSUFFICIENT_STOCK');

    const s = (await stock()).find((x) => x.id === p.id);
    expect(s.stock).toBe(0);
    const neg = await q('SELECT count(*)::int n FROM products WHERE stock < 0');
    expect(neg.rows[0].n).toBe(0);
  });

  // ---------------------------------------------------------------- DoD
  it('DoD: saldo stok semua barang = buku besar (v_stock_mismatch kosong)', async () => {
    const p1 = await createProduct({ name: 'DoD1', unit: 'pcs', sell_price: 1000, initial_stock: 10 });
    const p2 = await createProduct({ name: 'DoD2', unit: 'pcs', sell_price: 2000, initial_stock: 5 });
    await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p1.id, quantity: 3 }, { product_id: p2.id, quantity: 2 }],
      payment_method: 'cash', confirm_payment: true,
    });
    const pending = await asOwner(request(app).post('/api/v1/sales')).send({
      items: [{ product_id: p1.id, quantity: 1 }], payment_method: 'cash', confirm_payment: false,
    });
    await asOwner(request(app).post(`/api/v1/sales/${pending.body.data.id}/confirm-payment`)).send({});

    const mismatch = await q('SELECT * FROM v_stock_mismatch');
    expect(mismatch.rows).toEqual([]);
    const bad = await q(
      `SELECT count(*)::int n FROM products p
        WHERE p.stock <> COALESCE((SELECT SUM(CASE m.direction WHEN 'in' THEN m.quantity ELSE -m.quantity END)
          FROM stock_movements m WHERE m.product_id = p.id), 0)`
    );
    expect(bad.rows[0].n).toBe(0);
  });
});
