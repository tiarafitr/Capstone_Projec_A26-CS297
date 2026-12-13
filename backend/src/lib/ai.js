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
      // Melanggar skema: item tanpa raw_name.
      return { status: 'ok', items: [{ raw_quantity: '1' }] };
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
 */
export async function callAi({ imageBuffer, imageMime, scenario }) {
  aiStats.callCount += 1;
  const provider = config.ai.provider;

  if (provider === 'mock') {
    // Skenario mock dipilih dari param eksplisit (query) atau config.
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
    return normalMock(sc);
  }

  if (provider === 'http') {
    if (!config.ai.serviceUrl) {
      const err = new Error('AI_SERVICE_URL belum diisi');
      err.code = 'AI_UNAVAILABLE';
      throw err;
    }
    const controller = new AbortController();
    const body = JSON.stringify({
      image_base64: Buffer.from(imageBuffer).toString('base64'),
      image_mime: imageMime,
    });
    const fetchPromise = fetch(config.ai.serviceUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.ai.serviceApiKey ? { Authorization: `Bearer ${config.ai.serviceApiKey}` } : {}),
      },
      body,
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
      // fetch error jaringan / JSON rusak -> unavailable.
      const e = new Error(`AI gagal: ${err.message}`);
      e.code = 'AI_UNAVAILABLE';
      throw e;
    }
  }

  const err = new Error(`AI_PROVIDER tidak dikenal: ${provider}`);
  err.code = 'AI_UNAVAILABLE';
  throw err;
}
