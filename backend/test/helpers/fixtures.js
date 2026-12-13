import fs from 'node:fs';

export { validateTransactionRow } from '../../src/lib/validateTransaction.js';

/** Baca CSV (baris > 1) menjadi objek per header. Dipakai untuk file error/normal dataset. */
export function readErrorCsv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n').filter((l) => l.length > 0);
  const header = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = {};
    header.forEach((h, i) => {
      // Pertahankan kosong sebagai '' agar Unit_Price kosong terdeteksi.
      row[h] = cells[i] === undefined ? '' : cells[i].trim();
    });
    return row;
  });
}

/**
 * Fixture keranjang multi-barang buatan sendiri (1b-H). Dataset HANYA punya
 * 1 transaksi = 1 produk; ini bukan dari dataset. Dipakai uji Fase 4.
 */
export const MULTI_ITEM_CART = [
  { productCode: 'BRG-009', quantity: 3, unitPrice: 3000, unitCost: 2500 },
  { productCode: 'BRG-011', quantity: 2, unitPrice: 1500, unitCost: 1100 },
  { productCode: 'BRG-017', quantity: 4, unitPrice: 1000, unitCost: 750 },
  { productCode: 'BRG-016', quantity: 1, unitPrice: 3500, unitCost: 2800 },
];
