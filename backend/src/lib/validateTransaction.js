// Validasi baris transaksi (dipakai Fase 3/4 dan jadi dasar respons error API).
// Sumber ujinya: db/datasets/test_scenario_error.csv (1b-I).
//
// Kode error:
//   INVALID_QUANTITY      — Quantity bukan integer positif (mis. -3, 0, 1.5)
//   DUPLICATE_TRANSACTION_ID — Transaction_ID muncul lebih dari sekali
//   INVALID_PRICE         — Unit_Price kosong, float, atau bukan integer >= 0
//   INVALID_PAYMENT_METHOD — bukan cash/qris/dana (Tunai/QRIS/DANA dipetakan lebih dulu)
//   UNKNOWN_PRODUCT       — Product_Code tidak ada di katalog

const PAYMENT_MAP = { tunai: 'cash', cash: 'cash', qris: 'qris', dana: 'dana' };

export function isStrictIntegerString(value) {
  // Menerima "17500", menolak "17500.0", "", null, "abc".
  if (value === null || value === undefined) return false;
  const s = String(value).trim();
  return /^-?\d+$/.test(s);
}

export function mapPaymentMethod(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return PAYMENT_MAP[key] || null;
}

/**
 * Validasi satu baris transaksi.
 * @param {object} row  baris mentah (string dari CSV)
 * @param {object} ctx  { knownProductCodes: Set<string>, seenTransactionIds: Set<string> }
 * @returns {{ ok: boolean, error?: {code:string,message:string,field?:string}, value?: object }}
 */
export function validateTransactionRow(row, ctx = {}) {
  const truncatedId = String(row.Transaction_ID || '').trim();

  // 1) Duplikasi Transaction_ID (cek sebelum yang lain agar terdeteksi dini)
  if (truncatedId) {
    if (ctx.seenTransactionIds && ctx.seenTransactionIds.has(truncatedId)) {
      return fail('DUPLICATE_TRANSACTION_ID', 'Transaction_ID sudah dipakai.', 'Transaction_ID');
    }
  }

  // 2) Quantity: harus integer > 0
  if (!isStrictIntegerString(row.Quantity)) {
    return fail('INVALID_QUANTITY', 'Quantity harus bilangan bulat.', 'Quantity');
  }
  const quantity = parseInt(row.Quantity, 10);
  if (quantity <= 0) {
    return fail('INVALID_QUANTITY', 'Quantity harus lebih dari 0.', 'Quantity');
  }

  // 3) Unit_Price: harga integer >= 0 yang ketat. Menolak "17500.0" dan kosong.
  if (!isStrictIntegerString(row.Unit_Price)) {
    return fail('INVALID_PRICE', 'Harga harus bilangan bulat (bukan desimal/kosong).', 'Unit_Price');
  }
  const unitPrice = parseInt(row.Unit_Price, 10);
  if (unitPrice < 0) {
    return fail('INVALID_PRICE', 'Harga tidak boleh negatif.', 'Unit_Price');
  }

  // 4) Metode pembayaran
  const paymentMethod = mapPaymentMethod(row.Payment_Method);
  if (!paymentMethod) {
    return fail(
      'INVALID_PAYMENT_METHOD',
      'Metode pembayaran harus cash, qris, atau dana.',
      'Payment_Method'
    );
  }

  // 5) Produk dikenal
  if (ctx.knownProductCodes && !ctx.knownProductCodes.has(String(row.Product_Code || '').trim())) {
    return fail('UNKNOWN_PRODUCT', 'Kode produk tidak dikenal.', 'Product_Code');
  }

  return {
    ok: true,
    value: {
      transactionId: truncatedId,
      productCode: String(row.Product_Code || '').trim(),
      quantity,
      unitPrice,
      paymentMethod,
    },
  };
}

function fail(code, message, field) {
  return { ok: false, error: { code, message, field } };
}
