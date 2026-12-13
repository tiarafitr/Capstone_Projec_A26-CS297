// ai.js — penyedia pembacaan struk.
//  - mock: skenario deterministik (review/clean/fail/timeout/http500/invalid/empty).
//  - http: panggil layanan AI eksternal (AI_SERVICE_URL) dengan timeout.
//
// Panggilan AI SELALU di luar transaksi DB (lihat receipts service).
// `callCount` diekspos agar uji dapat memastikan AI tidak dipanggil saat duplikat.
import { config } from '../config.js';

export const aiStats = { callCount: 0 };

export function resetAiStats() {
  aiStats.callCount = 0;
}

function normalMock(scenario) {
  switch (scenario) {
    case 'clean':
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-CLEAN-001',
        receipt_date: '2026-11-15',
        items: [
          { raw_name: 'Indomie Goreng Original', raw_quantity: '10', raw_unit: 'pcs', match_confidence: 0.99 },
          { raw_name: 'Gula Pasir Putih', raw_quantity: '5', raw_unit: 'kg', match_confidence: 0.98 },
          { raw_name: 'Telur Ayam Negeri', raw_quantity: '3', raw_unit: 'kg', match_confidence: 0.97 },
        ],
      };
    case 'review':
    default:
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-REVIEW-001',
        receipt_date: '2026-11-15',
        items: [
          { raw_name: 'Indomie Goreng Original', raw_quantity: '10', raw_unit: 'pcs', match_confidence: 0.99 },
          { raw_name: 'Gula Pasir Putih', raw_quantity: '5', raw_unit: 'kg', match_confidence: 0.98 },
          { raw_name: 'Telur Ayam Negeri', raw_quantity: '3', raw_unit: 'kg', match_confidence: 0.97 },
          // Barang tidak terdaftar -> needs_review.
          { raw_name: 'Sabun Cuci Piring Mentari', raw_quantity: '2', raw_unit: 'botol', match_confidence: 0.2 },
        ],
      };
    case 'fail':
      return { status: 'failed', error_code: 'AI_UNREADABLE', items: [] };
    case 'empty':
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-EMPTY-001',
        receipt_date: '2026-11-15',
        items: [],
      };
    case 'invalid':
      // Melanggar skema: items bukan array (dan status item salah tipe).
      return { status: 'ok', items: { nope: true } };
    case 'invalid_item':
      // Melanggar skema: raw_name bertipe salah (angka, bukan string/null).
      return { status: 'ok', items: [{ raw_name: 12345, raw_quantity: '1' }] };
    case 'extra_fields':
      // Field tak dikenal: HARUS diabaikan, bukan ditolak.
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-EXTRA-001',
        receipt_date: '2026-11-15',
        some_unknown_field: { foo: 'bar' },
        items: [
          { raw_name: 'Gula Pasir Putih', raw_quantity: '5', raw_unit: 'kg', match_confidence: 0.99, extra: 1 },
        ],
      };
  }
}

function timeout(ms, signal) {
  return new Promise((_, reject) => {
    const t = setTimeout(() => {
      const err = new Error('AI timeout');
      err.code = 'AI_TIMEOUT';
      reject(err);
    }, ms);
    signal?.addEventListener?.('abort', () => {
      clearTimeout(t);
      const err = new Error('AI timeout');
      err.code = 'AI_TIMEOUT';
      reject(err);
    });
  });
}

/**
 * Panggil penyedia AI. Mengembalikan objek respons MENTAH (belum divalidasi).
 * Melempar error ber-kode:
 *   AI_TIMEOUT      bila melewati AI_TIMEOUT_MS
 *   AI_UNAVAILABLE  bila layanan tak terjangkau / HTTP non-2xx
 *
 * @param {object} p
 * @param {Buffer} p.imageBuffer
 * @param {string} p.imageMime
 * @param {string} [p.scenario]  (mock saja)
 * @param {Array}  [p.catalog]   barang aktif untuk jalur http
 */
export async function callAi({ imageBuffer, imageMime, scenario, catalog = [] }) {
  aiStats.callCount += 1;
  const provider = config.ai.provider;

  if (provider === 'mock') {
    const sc = scenario || config.ai.mockScenario;
    if (sc === 'timeout') {
      const err = new Error('AI timeout');
      err.code = 'AI_TIMEOUT';
      throw err;
    }
    if (sc === 'http500') {
      const err = new Error('AI unavailable');
      err.code = 'AI_UNAVAILABLE';
      throw err;
    }
    if (sc === 'invalid') return normalMock('invalid');
    if (sc === 'invalid_item') return normalMock('invalid_item');
    if (sc === 'extra_fields') return normalMock('extra_fields');
    if (sc === 'quality_blurry') return { ...normalMock('clean'), quality: { is_blurry: true, is_cropped: false } };
    if (sc === 'quality_cropped') return { ...normalMock('clean'), quality: { is_blurry: false, is_cropped: true } };
    if (sc === 'null_name') {
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-NULL-001',
        receipt_date: '2026-11-15',
        items: [
          { raw_name: null, raw_quantity: '5', raw_unit: 'kg', match_confidence: 0.99 },
          { raw_name: 'Gula Pasir Putih', raw_quantity: null, raw_unit: 'kg', match_confidence: 0.99 },
        ],
      };
    }
    if (sc === 'unit_mismatch') {
      return {
        status: 'ok',
        supplier_name: 'PT Sumber Rejeki',
        receipt_number: 'INV-UNIT-001',
        receipt_date: '2026-11-15',
        items: [
          // Struk menulis "DUS" untuk Le Minerale (satuan barang: botol).
          { raw_name: 'Le Minerale 600ml', raw_quantity: '2', raw_unit: 'DUS', match_confidence: 0.99 },
        ],
      };
    }
    return normalMock(sc);
  }

  if (provider === 'http') {
    if (!config.ai.serviceUrl) {
      const err = new Error('AI_SERVICE_URL belum diisi');
      err.code = 'AI_UNAVAILABLE';
      throw err;
    }
    // KONTRAK-AI.md §Request: multipart/form-data; field `image` = berkas foto,
    // field `catalog` = string JSON barang aktif. Header X-API-Key hanya bila diisi.
    const form = new FormData();
    const filename = imageMime === 'image/png' ? 'struk.png' : imageMime === 'image/webp' ? 'struk.webp' : 'struk.jpg';
    form.append('image', new Blob([imageBuffer], { type: imageMime }), filename);
    form.append('catalog', JSON.stringify(catalog));

    const headers = {};
    if (config.ai.serviceApiKey) headers['X-API-Key'] = config.ai.serviceApiKey;

    const controller = new AbortController();
    const fetchPromise = fetch(config.ai.serviceUrl, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    }).then(async (res) => {
      if (!res.ok) {
        const err = new Error(`AI HTTP ${res.status}`);
        err.code = 'AI_UNAVAILABLE';
        throw err;
      }
      return res.json();
    });

    try {
      return await Promise.race([
        fetchPromise,
        timeout(config.ai.timeoutMs, controller.signal),
      ]);
    } catch (err) {
      if (err.code === 'AI_TIMEOUT') controller.abort();
      if (err.code === 'AI_TIMEOUT' || err.code === 'AI_UNAVAILABLE') throw err;
      const e = new Error(`AI gagal: ${err.message}`);
      e.code = 'AI_UNAVAILABLE';
      throw e;
    }
  }

  const err = new Error(`AI_PROVIDER tidak dikenal: ${provider}`);
  err.code = 'AI_UNAVAILABLE';
  throw err;
}

/**
 * Bangun katalog untuk jalur http: barang AKTIF dengan id, code, name, unit,
 * dan aliases (dari product_aliases). Ini yang memungkinkan AI memberi petunjuk
 * product_id yang berguna.
 */
export async function buildCatalog(client) {
  const { rows } = await client.query(
    `SELECT p.id, p.code, p.name, p.unit,
            COALESCE(array_agg(a.alias) FILTER (WHERE a.alias IS NOT NULL), '{}') AS aliases
       FROM products p
       LEFT JOIN product_aliases a ON a.product_id = p.id
      WHERE p.is_active
      GROUP BY p.id, p.code, p.name, p.unit
      ORDER BY p.name`
  );
  return rows.map((r) => ({ id: r.id, code: r.code, name: r.name, unit: r.unit, aliases: r.aliases }));
}
