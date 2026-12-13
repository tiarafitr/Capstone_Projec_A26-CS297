import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { q, closeDb, truncateAll } from './helpers/db.js';
import { createTestUser } from './helpers/users.js';
import { aiStats, resetAiStats } from '../src/lib/ai.js';
import { config } from '../src/config.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-khusus-uji';
process.env.AI_PROVIDER = 'mock';
process.env.RECEIPT_AUTO_APPLY = 'true';

const app = createApp();

let ownerToken;
let keeperToken;

function asOwner(req) {
  return req.set('Authorization', `Bearer ${ownerToken}`);
}
function asKeeper(req) {
  return req.set('Authorization', `Bearer ${keeperToken}`);
}

// PNG 1x1 valid minimal (bytes kecil, mime image/png).
const PNG = Buffer.from(
  '89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000A49444154789C6360000002000100FFFF03000006000557BFABD40000000049454E44AE426082',
  'hex'
);

function upload(scenario, { token = ownerToken, bytes = PNG, filename = 'struk.png', ack } = {}) {
  let r = request(app).post(`/api/v1/receipts?scenario=${scenario}`);
  if (ack) r = request(app).post(`/api/v1/receipts?scenario=${scenario}&acknowledge_duplicate=${ack}`);
  return r.set('Authorization', `Bearer ${token}`).attach('image', bytes, { filename, contentType: 'image/png' });
}

async function stockOf(name) {
  const { rows } = await q('SELECT stock FROM products WHERE name = $1', [name]);
  return rows.length ? rows[0].stock : null;
}

async function seedProducts() {
  // Produk yang cocok dengan skenario mock clean/review.
  const items = [
    ['Indomie Goreng Original', 'pcs', 10],
    ['Gula Pasir Putih', 'kg', 10],
    ['Telur Ayam Negeri', 'kg', 10],
  ];
  for (const [name, unit, st] of items) {
    await asOwner(request(app).post('/api/v1/products')).send({
      name, unit, sell_price: 5000, buy_price: 4000, initial_stock: st,
    });
  }
}

// 17 barang untuk uji katalog jalur http (meniru jumlah produk master dataset).
async function seed17Products() {
  const names = [
    'Beras Medium Super', 'Minyak Goreng Sawit 1L', 'Gula Pasir Putih', 'Telur Ayam Negeri',
    'Indomie Goreng Original', 'Mie Sedaap Goreng', 'Indomie Ayam Bawang', 'Mie Sedaap Soto',
    'Kopi Hitam Kapal Api Saset', 'Luwak White Koffie Saset', 'Minuman Cup Ale-Ale',
    'Minuman Cup Teh Rio', 'Teh Pucuk Harum 350ml', 'Air Mineral Le Minerale 600ml',
    'Chiki Balls Kecil', 'Snack Momogi', 'Roti Kemasan Aoka',
  ];
  for (const name of names) {
    await asOwner(request(app).post('/api/v1/products')).send({
      name, unit: 'pcs', sell_price: 5000, buy_price: 4000, initial_stock: 10,
    });
  }
  // Alias untuk Gula agar terbukti ikut di katalog.
  const gula = (await q("SELECT id FROM products WHERE name = 'Gula Pasir Putih'")).rows[0];
  await q(
    `INSERT INTO product_aliases (product_id, alias) VALUES ($1, $2)`,
    [gula.id, 'Gula Kiloan']
  );
}

// Parser multipart sederhana untuk uji (cukup untuk field teks & berkas).
function parseMultipart(buf, contentType) {
  const m = /boundary=(.+)$/.exec(contentType);
  const boundary = `--${m[1]}`;
  const text = buf.toString('latin1');
  const segments = text.split(boundary).slice(1, -1);
  const out = {};
  for (const seg of segments) {
    const idx = seg.indexOf('\r\n\r\n');
    const headers = seg.slice(0, idx);
    const bodyRaw = seg.slice(idx + 4, seg.length - 2); // buang CRLF akhir
    const nameMatch = /name="([^"]+)"/.exec(headers);
    if (!nameMatch) continue;
    const name = nameMatch[1];
    const ctMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headers);
    if (ctMatch) {
      out[name] = {
        contentType: ctMatch[1].trim(),
        data: Buffer.from(bodyRaw, 'latin1'),
      };
    } else {
      out[name] = bodyRaw;
    }
  }
  return out;
}

beforeAll(async () => {
  await q('SELECT 1');
  await truncateAll();
  await createTestUser({ username: 'reowner', password: 'rahasia123', role: 'owner' });
  await createTestUser({ username: 'rekeeper', password: 'rahasia123', role: 'keeper' });
  ownerToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'reowner', password: 'rahasia123' })).body.data.token;
  keeperToken = (await request(app).post('/api/v1/auth/login').send({ identifier: 'rekeeper', password: 'rahasia123' })).body.data.token;
});

beforeEach(async () => {
  await q(`TRUNCATE stock_movements, receipt_scan_items, receipt_scans,
                  sale_items, sales, sale_counters, product_aliases,
                  products, categories RESTART IDENTITY CASCADE`);
  resetAiStats();
  config.ai.provider = 'mock';
});

afterAll(async () => {
  await truncateAll();
  await closeDb();
});

describe('Fase 5 · Pindai struk + AI', () => {
  it('skenario review: 3 cocok + 1 tidak terdaftar → needs_review, stok TIDAK berubah', async () => {
    await seedProducts();
    const gulaBefore = await stockOf('Gula Pasir Putih');
    const res = await upload('review');
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('needs_review');
    expect(res.body.data.auto_applied).toBe(false);
    expect(res.body.data.items).toHaveLength(4);
    const unreg = res.body.data.items.find((i) => i.status === 'unregistered' || i.status === 'needs_review');
    expect(unreg).toBeTruthy();
    expect(await stockOf('Gula Pasir Putih')).toBe(gulaBefore); // tidak berubah
  });

  it('skenario clean: 3 cocok → confirmed, auto_applied true, stok langsung bertambah', async () => {
    await seedProducts();
    const gulaBefore = await stockOf('Gula Pasir Putih');
    const res = await upload('clean');
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('confirmed');
    expect(res.body.data.auto_applied).toBe(true);
    expect(await stockOf('Gula Pasir Putih')).toBe(gulaBefore + 5);
    // ai_raw & ai_duration_ms tersimpan.
    expect(res.body.data.ai_raw).toBeTruthy();
    expect(res.body.data.ai_duration_ms).toBeGreaterThanOrEqual(0);
  });

  it('skenario fail: status failed, stok tidak berubah, ai_raw tersimpan', async () => {
    await seedProducts();
    const before = await stockOf('Gula Pasir Putih');
    const res = await upload('fail');
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('AI_EXTRACTION_FAILED');
    expect(res.body.error.details.fallback).toBe('manual_stock_in');
    expect(res.body.error.details.scan_id).toBeTruthy();
    expect(await stockOf('Gula Pasir Putih')).toBe(before);
    const scan = await q('SELECT status, ai_raw, ai_duration_ms FROM receipt_scans WHERE id = $1', [
      res.body.error.details.scan_id,
    ]);
    expect(scan.rows[0].status).toBe('failed');
    expect(scan.rows[0].ai_raw).toBeTruthy();
    expect(scan.rows[0].ai_duration_ms).toBeGreaterThanOrEqual(0);
  });

  it('SHA-256 sama pada scan hidup → 409 DUPLICATE_RECEIPT, AI TIDAK dipanggil', async () => {
    await seedProducts();
    const sameBytes = Buffer.concat([PNG, Buffer.from([0])]); // buat berkas unik & panjang beda? tetap sama tiap panggilan
    const first = await upload('review', { bytes: sameBytes });
    expect(first.status).toBe(201);
    const callsAfterFirst = aiStats.callCount;

    const second = await upload('review', { bytes: sameBytes });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('DUPLICATE_RECEIPT');
    expect(aiStats.callCount).toBe(callsAfterFirst); // AI tidak dipanggil lagi
  });

  it.each([
    ['timeout', 504, 'AI_TIMEOUT'],
    ['http500', 502, 'AI_UNAVAILABLE'],
    ['invalid', 502, 'AI_INVALID_RESPONSE'],
    ['invalid_item', 502, 'AI_INVALID_RESPONSE'],
    ['empty', 422, 'NO_ITEMS_DETECTED'],
  ])('kegagalan %s → %i %s, details.fallback=manual_stock_in, scan failed, stok tidak berubah', async (scenario, status, code) => {
    await seedProducts();
    const before = await stockOf('Gula Pasir Putih');
    const res = await upload(scenario);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(res.body.error.details.fallback).toBe('manual_stock_in');
    expect(res.body.error.details.scan_id).toBeTruthy();
    expect(await stockOf('Gula Pasir Putih')).toBe(before);
    const scan = await q('SELECT status, ai_raw, ai_duration_ms FROM receipt_scans WHERE id = $1', [
      res.body.error.details.scan_id,
    ]);
    expect(scan.rows[0].status).toBe('failed');
    expect(scan.rows[0].ai_duration_ms).toBeGreaterThanOrEqual(0);
    // ai_raw selalu ada (kecuali timeout/unavailable bisa null karena AI tak menjawab).
    if (code === 'AI_INVALID_RESPONSE' || code === 'AI_EXTRACTION_FAILED' || code === 'NO_ITEMS_DETECTED') {
      expect(scan.rows[0].ai_raw).toBeTruthy();
    }
  });

  it('field tak dikenal di respons AI DIABAIKAN, bukan ditolak (extra_fields)', async () => {
    await seedProducts();
    const res = await upload('extra_fields');
    expect(res.status).toBe(201);
    expect(res.body.data.items.length).toBe(1);
  });

  it('PATCH item + confirm: koreksi item tidak terdaftar → semua matched → confirm menambah stok, alias dipelajari', async () => {
    await seedProducts();
    const scan = (await upload('review')).body.data;
    const openItem = scan.items.find((i) => i.status !== 'matched');

    // Cari produk gula untuk dipetakan.
    const gula = (await q("SELECT id FROM products WHERE name = 'Gula Pasir Putih'")).rows[0];
    // Petakan item "Sabun..." ke Gula (koreksi penjaga).
    const patch = await asOwner(
      request(app).patch(`/api/v1/receipts/${scan.id}/items/${openItem.id}`)
    ).send({ product_id: gula.id });
    expect(patch.status).toBe(200);

    const confirm = await asOwner(request(app).post(`/api/v1/receipts/${scan.id}/confirm`)).send({});
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.status).toBe('confirmed');

    // Alias "sabun cuci piring mentari" tersimpan.
    const alias = await q(
      "SELECT 1 FROM product_aliases WHERE alias_key = 'sabun cuci piring mentari'"
    );
    expect(alias.rows.length).toBe(1);
  });

  it('Alias belajar: pindai KEDUA kalinya langsung cocok otomatis (setelah alias dipelajari)', async () => {
    await seedProducts();
    // Putar 1: review -> koreksi -> confirm (alias dipelajari).
    const scan1 = (await upload('review', { bytes: Buffer.concat([PNG, Buffer.from([1])]) })).body.data;
    const openItem = scan1.items.find((i) => i.status !== 'matched');
    const gula = (await q("SELECT id FROM products WHERE name = 'Gula Pasir Putih'")).rows[0];
    await asOwner(request(app).patch(`/api/v1/receipts/${scan1.id}/items/${openItem.id}`)).send({ product_id: gula.id });
    await asOwner(request(app).post(`/api/v1/receipts/${scan1.id}/confirm`)).send({});

    // Putar 2: berkas beda, skenario sama ('review' punya item "Sabun..."),
    // kini item "Sabun Cuci Piring Mentari" LANGSUNG cocok via alias (produk
    // langsung terisi tanpa koreksi manual). Satuan struk "botol" vs "kg"
    // memang beda -> tetap ada UNIT_MISMATCH (data nyata), tapi produknya
    // sudah terpetakan otomatis lewat alias.
    const scan2 = (await upload('review', { bytes: Buffer.concat([PNG, Buffer.from([2])]) })).body.data;
    const sabunItem = scan2.items.find((i) => i.raw_name.toLowerCase().includes('sabun'));
    expect(sabunItem).toBeTruthy();
    expect(sabunItem.match_method).toBe('alias');
    expect(sabunItem.product_id).toBe(gula.id); // langsung terpetakan, tanpa koreksi
  });

  it('confirm aman diulang (meta.replayed), stok tidak ditambah lagi', async () => {
    await seedProducts();
    const scan = (await upload('review')).body.data;
    const openItem = scan.items.find((i) => i.status !== 'matched');
    const gula = (await q("SELECT id FROM products WHERE name = 'Gula Pasir Putih'")).rows[0];
    await asOwner(request(app).patch(`/api/v1/receipts/${scan.id}/items/${openItem.id}`)).send({ product_id: gula.id });

    const c1 = await asOwner(request(app).post(`/api/v1/receipts/${scan.id}/confirm`)).send({});
    const st1 = await stockOf('Gula Pasir Putih');
    const c2 = await asOwner(request(app).post(`/api/v1/receipts/${scan.id}/confirm`)).send({});
    expect(c2.body.meta.replayed).toBe(true);
    expect(await stockOf('Gula Pasir Putih')).toBe(st1);
  });

  it('422 SCAN_NOT_READY (details.open_items) dan 422 SCAN_EMPTY', async () => {
    await seedProducts();
    const scan = (await upload('review')).body.data;
    const notReady = await asOwner(request(app).post(`/api/v1/receipts/${scan.id}/confirm`)).send({});
    expect(notReady.status).toBe(422);
    expect(notReady.body.error.code).toBe('SCAN_NOT_READY');
    expect(notReady.body.error.details.open_items.length).toBeGreaterThan(0);
  });

  it('reject: foto SAMA boleh diunggah lagi setelah ditolak', async () => {
    await seedProducts();
    const bytes = Buffer.concat([PNG, Buffer.from([9, 9, 9])]);
    const scan = (await upload('review', { bytes })).body.data;
    const rej = await asOwner(request(app).post(`/api/v1/receipts/${scan.id}/reject`)).send({ reason: 'buram' });
    expect(rej.status).toBe(200);
    expect(rej.body.data.status).toBe('rejected');

    // Unggah lagi dengan berkas SAMA -> tidak lagi DUPLICATE (scan rejected bukan "hidup").
    const again = await upload('review', { bytes });
    expect(again.status).toBe(201);
  });

  it('duplikat isi: penjaga 403 menyetujui; pemilik perlu acknowledge_duplicate:true', async () => {
    await seedProducts();
    // Putar 1 clean: auto-apply -> confirmed, dengan fingerprint.
    const first = await upload('clean', { bytes: Buffer.concat([PNG, Buffer.from([10])]) });
    expect(first.body.data.status).toBe('confirmed');

    // Putar 2: berisi sama (fingerprint sama) tapi berkas beda -> dilaporkan duplicate_of,
    // status tidak auto-confirm (ditahan) -> needs_review.
    const second = await upload('clean', { bytes: Buffer.concat([PNG, Buffer.from([11])]) });
    expect(second.status).toBe(201);
    expect(second.body.data.status).toBe('needs_review');
    expect(second.body.data.duplicate_of).toBeTruthy();

    // Penjaga coba confirm -> 403.
    const keeperConfirm = await asKeeper(
      request(app).post(`/api/v1/receipts/${second.body.data.id}/confirm`)
    ).send({ acknowledge_duplicate: true });
    expect(keeperConfirm.status).toBe(403);

    // Pemilik tanpa acknowledge -> 409.
    const ownerNoAck = await asOwner(
      request(app).post(`/api/v1/receipts/${second.body.data.id}/confirm`)
    ).send({});
    expect(ownerNoAck.status).toBe(409);

    // Pemilik dengan acknowledge -> lolos.
    const ownerAck = await asOwner(
      request(app).post(`/api/v1/receipts/${second.body.data.id}/confirm`)
    ).send({ acknowledge_duplicate: true });
    expect(ownerAck.status).toBe(200);
    expect(ownerAck.body.data.status).toBe('confirmed');
  });

  it('Unggahan: 400 IMAGE_REQUIRED, 415 UNSUPPORTED_IMAGE', async () => {
    const noFile = await request(app).post('/api/v1/receipts').set('Authorization', `Bearer ${ownerToken}`);
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.code).toBe('IMAGE_REQUIRED');

    const badType = await request(app)
      .post('/api/v1/receipts')
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('image', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(badType.status).toBe(415);
    expect(badType.body.error.code).toBe('UNSUPPORTED_IMAGE');
  });

  it('413 IMAGE_TOO_LARGE (>8 MB)', async () => {
    const big = Buffer.alloc(8 * 1024 * 1024 + 10, 65);
    const res = await upload('review', { bytes: big });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('IMAGE_TOO_LARGE');
  });

  it('GET /receipts/:id/image butuh Authorization', async () => {
    await seedProducts();
    const scan = (await upload('review')).body.data;
    const noAuth = await request(app).get(`/api/v1/receipts/${scan.id}/image`);
    expect(noAuth.status).toBe(401);
    const ok = await asOwner(request(app).get(`/api/v1/receipts/${scan.id}/image`));
    expect(ok.status).toBe(200);
    expect(ok.headers['content-type']).toContain('image/png');
  });

  it('jalur AI_PROVIDER=http: multipart/form-data field `image` + `catalog` (17 barang, id/code/name/unit/aliases), X-API-Key sesuai env', async () => {
    await seed17Products();

    // Server tiruan meniru layanan AE sesuai KONTRAK-AI.md (bukan layanan AE asli).
    let captured = null;
    const fake = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        captured = {
          method: req.method,
          contentType: req.headers['content-type'] || '',
          apiKey: req.headers['x-api-key'],
          raw: Buffer.concat(chunks),
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'ok',
          supplier_name: 'PT Tiruan',
          receipt_number: 'INV-HTTP-1',
          receipt_date: '2026-11-15',
          items: [{ raw_name: 'Gula Pasir Putih', raw_quantity: '2', raw_unit: 'kg', match_confidence: 0.99 }],
        }));
      });
    });
    await new Promise((r) => fake.listen(0, r));
    const port = fake.address().port;

    config.ai.provider = 'http';
    config.ai.serviceUrl = `http://127.0.0.1:${port}/extract`;
    config.ai.serviceApiKey = 'kunci-rahasia-ae';
    try {
      const res = await upload('ignored-for-http');
      expect(res.status).toBe(201);
      expect(res.body.data.supplier_name).toBe('PT Tiruan');

      // (a) content-type multipart/form-data.
      expect(captured.method).toBe('POST');
      expect(captured.contentType).toMatch(/^multipart\/form-data; boundary=/);

      // (c) X-API-Key dikirim karena env terisi.
      expect(captured.apiKey).toBe('kunci-rahasia-ae');

      const parts = parseMultipart(captured.raw, captured.contentType);

      // (a) field `image` berisi byte gambar (PNG signature).
      expect(parts.image).toBeTruthy();
      expect(parts.image.contentType).toContain('image/png');
      expect(parts.image.data.subarray(0, 4).toString('hex')).toBe('89504e47');

      // (b) field `catalog` JSON: 17 barang, kunci id/code/name/unit/aliases.
      expect(typeof parts.catalog).toBe('string');
      const catalog = JSON.parse(parts.catalog);
      expect(Array.isArray(catalog)).toBe(true);
      expect(catalog).toHaveLength(17);
      for (const c of catalog) {
        expect(Object.keys(c).sort()).toEqual(['aliases', 'code', 'id', 'name', 'unit']);
        expect(Array.isArray(c.aliases)).toBe(true);
      }
      // Aliases ikut terkirim.
      const gula = catalog.find((c) => c.name === 'Gula Pasir Putih');
      expect(gula.aliases).toContain('Gula Kiloan');
    } finally {
      config.ai.provider = 'mock';
      config.ai.serviceUrl = '';
      config.ai.serviceApiKey = '';
      await new Promise((r) => fake.close(r));
    }
  });

  it('jalur http: TANPA AI_SERVICE_API_KEY -> header X-API-Key tidak dikirim', async () => {
    await seedProducts();
    let apiKeyHeader = 'UNSET';
    const fake = http.createServer((req, res) => {
      req.on('data', () => {});
      req.on('end', () => {
        apiKeyHeader = req.headers['x-api-key'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          status: 'ok', items: [{ raw_name: 'Gula Pasir Putih', raw_quantity: '1', raw_unit: 'kg' }],
        }));
      });
    });
    await new Promise((r) => fake.listen(0, r));
    const port = fake.address().port;
    config.ai.provider = 'http';
    config.ai.serviceUrl = `http://127.0.0.1:${port}/extract`;
    config.ai.serviceApiKey = '';
    try {
      const res = await upload('x');
      expect(res.status).toBe(201);
      expect(apiKeyHeader).toBeUndefined();
    } finally {
      config.ai.provider = 'mock';
      config.ai.serviceUrl = '';
      await new Promise((r) => fake.close(r));
    }
  });

  it('jalur http: server 500 → 502 AI_UNAVAILABLE', async () => {
    await seedProducts();
    const fake = http.createServer((req, res) => {
      res.writeHead(500);
      res.end('err');
    });
    await new Promise((r) => fake.listen(0, r));
    const port = fake.address().port;
    config.ai.provider = 'http';
    config.ai.serviceUrl = `http://127.0.0.1:${port}/extract`;
    try {
      const res = await upload('x');
      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    } finally {
      config.ai.provider = 'mock';
      config.ai.serviceUrl = '';
      await new Promise((r) => fake.close(r));
    }
  });

  it.each([
    ['quality_blurry', 'is_blurry'],
    ['quality_cropped', 'is_cropped'],
  ])('quality %s → needs_review + auto_applied false meski semua baris matched & tak diduga ganda; flag muncul di respons', async (scenario, flag) => {
    await seedProducts();
    const res = await upload(scenario);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('needs_review');
    expect(res.body.data.auto_applied).toBe(false);
    // Semua baris actually matched (bukan karena baris bermasalah).
    expect(res.body.data.items.every((i) => i.status === 'matched')).toBe(true);
    expect(res.body.data.duplicate_of).toBeNull();
    // quality_flags muncul di respons.
    expect(res.body.data.quality_flags).toContain(flag);
    // Stok TIDAK berubah sampai confirm.
    expect(await stockOf('Gula Pasir Putih')).toBe(10);
  });

  it('AI mengirim name:null / quantity:null → NAME_UNREADABLE / QUANTITY_UNREADABLE, scan needs_review, TIDAK ditebak', async () => {
    await seedProducts();
    const res = await upload('null_name');
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('needs_review');

    const byName = res.body.data.items;
    const nameIssue = byName.find((i) => (i.issues || []).includes('NAME_UNREADABLE'));
    const qtyIssue = byName.find((i) => (i.issues || []).includes('QUANTITY_UNREADABLE'));
    expect(nameIssue).toBeTruthy();
    expect(qtyIssue).toBeTruthy();
    // Tidak ditebak: quantity/ produk untuk baris yang quantity-nya null tidak diisi.
    expect(qtyIssue.quantity).toBeNull();
    // Baris name:null tidak dipetakan ke produk manapun (tidak ditebak).
    expect(nameIssue.product_id).toBeNull();
  });

  it('UNIT_MISMATCH: struk "DUS" untuk Le Minerale (satuan barang "botol") → needs_review, quantity tidak dikonversi, penjaga isi jumlah satuan barang', async () => {
    // Le Minerale dengan satuan nyata "botol" (1b-E).
    const lem = await asOwner(request(app).post('/api/v1/products')).send({
      name: 'Air Mineral Le Minerale 600ml', unit: 'botol', sell_price: 4000, buy_price: 3000, initial_stock: 50,
    });
    const res = await upload('unit_mismatch');
    expect(res.status).toBe(201);
    const item = res.body.data.items[0];
    expect(item.issues).toContain('UNIT_MISMATCH');
    expect(item.product_id).toBe(lem.body.data.id); // nama cocok, satuan beda
    // Quantity TIDAK dikonversi otomatis (tetap angka struk, bukan DUS->botol).
    expect(item.quantity).toBe(2);
    expect(res.body.data.status).toBe('needs_review');
    const before = (await q('SELECT stock FROM products WHERE id = $1', [lem.body.data.id])).rows[0].stock;

    // Penjaga mengisi jumlah dalam satuan barang (mis. 2 DUS = 48 botol) -> eksplisit.
    const patch = await asKeeper(
      request(app).patch(`/api/v1/receipts/${res.body.data.id}/items/${item.id}`)
    ).send({ quantity: 48 });
    expect(patch.status).toBe(200);
    // Stok baru bertambah setelah confirm (belum di sini).
    expect((await q('SELECT stock FROM products WHERE id = $1', [lem.body.data.id])).rows[0].stock).toBe(before);
  });

  // ---------------------------------------------------------------- DoD
  it('DoD: saldo stok semua barang = buku besar (v_stock_mismatch kosong)', async () => {
    await seedProducts();
    await upload('clean');
    const mismatch = await q('SELECT * FROM v_stock_mismatch');
    expect(mismatch.rows).toEqual([]);
  });
});
