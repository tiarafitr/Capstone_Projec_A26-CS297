// aiResponseSchema — validasi respons AI pembaca struk.
// Prinsip: field TAK DIKENAL diabaikan (bukan ditolak); field WAJIB yang salah
// tipe/tiada -> AI_INVALID_RESPONSE.
//
// Bentuk yang diharapkan:
// {
//   status: 'ok' | 'failed',
//   supplier_name?: string|null,
//   receipt_number?: string|null,
//   receipt_date?: 'YYYY-MM-DD'|null,
//   error_code?: string|null,
//   items: [{
//     raw_name: string,
//     raw_quantity: string|number,
//     raw_unit?: string|null,
//     product_id?: string|null,        // petunjuk AI
//     match_confidence?: number,       // 0..1
//     ai_confidence?: number,
//   }]
// }

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * @returns {{ ok: true, value: object } | { ok: false, reason: string }}
 */
export function validateAiResponse(raw) {
  if (!isPlainObject(raw)) return { ok: false, reason: 'respons bukan objek' };

  const out = {};

  if (raw.status !== 'ok' && raw.status !== 'failed') {
    return { ok: false, reason: 'status harus "ok" atau "failed"' };
  }
  out.status = raw.status;

  // Field opsional: ambil hanya bila tipe benar, abaikan yang tak dikenal.
  out.supplier_name = typeof raw.supplier_name === 'string' ? raw.supplier_name : null;
  out.receipt_number = typeof raw.receipt_number === 'string' ? raw.receipt_number : null;
  if (typeof raw.receipt_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.receipt_date)) {
    out.receipt_date = raw.receipt_date;
  } else {
    out.receipt_date = null;
  }
  out.error_code = typeof raw.error_code === 'string' ? raw.error_code : null;

  if (raw.status === 'failed') {
    out.items = [];
    return { ok: true, value: out };
  }

  if (!Array.isArray(raw.items)) {
    return { ok: false, reason: 'items harus array' };
  }

  const items = [];
  for (let i = 0; i < raw.items.length; i++) {
    const it = raw.items[i];
    if (!isPlainObject(it)) return { ok: false, reason: `items[${i}] bukan objek` };
    if (typeof it.raw_name !== 'string') {
      return { ok: false, reason: `items[${i}].raw_name harus string` };
    }
    // Field dipakai matcher; tipe salah -> invalid response.
    const item = {
      raw_name: it.raw_name,
      raw_quantity: it.raw_quantity ?? null,
      raw_unit: typeof it.raw_unit === 'string' ? it.raw_unit : null,
      product_id: typeof it.product_id === 'string' ? it.product_id : null,
      match_confidence: Number.isFinite(Number(it.match_confidence)) ? Number(it.match_confidence) : null,
      ai_confidence: Number.isFinite(Number(it.ai_confidence)) ? Number(it.ai_confidence) : null,
    };
    items.push(item);
  }
  out.items = items;

  return { ok: true, value: out };
}
