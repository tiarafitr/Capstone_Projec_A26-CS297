import { describe, it, expect } from 'vitest';
import {
  matchItem,
  parseQuantity,
  nameSimilarity,
  ISSUES,
  AUTO_MATCH_THRESHOLD,
} from '../src/lib/matcher.js';

// Produk uji sintetis (LAPORAN-DATASET §6: varian angka dibuat sintetis).
const PRODUCTS = [
  { id: 'p-indomie', name: 'Indomie Goreng Original', unit: 'pcs', is_active: true },
  { id: 'p-gula', name: 'Gula Pasir Putih', unit: 'kg', is_active: true },
  { id: 'p-surya12', name: 'Rokok Surya 12', unit: 'bungkus', is_active: true },
  { id: 'p-surya16', name: 'Rokok Surya 16', unit: 'bungkus', is_active: true },
  { id: 'p-kopi25', name: 'Kopi Kapal Api 25g', unit: 'saset', is_active: true },
  { id: 'p-kopi65', name: 'Kopi Kapal Api 65g', unit: 'saset', is_active: true },
  { id: 'p-nonaktif', name: 'Barang Lama', unit: 'pcs', is_active: false },
];

const ALIASES = new Map([['mie instan goreng', 'p-indomie']]);

describe('matcher.js', () => {
  it('nama persis -> cocok exact skor 1', () => {
    const r = matchItem({ raw_name: 'Gula Pasir Putih', raw_quantity: '5', raw_unit: 'kg' }, PRODUCTS);
    expect(r.product_id).toBe('p-gula');
    expect(r.match_method).toBe('exact');
    expect(r.issues).toEqual([]);
  });

  it('alias -> cocok (prioritas setelah nama persis)', () => {
    const r = matchItem({ raw_name: 'MIE INSTAN GORENG', raw_quantity: '3' }, PRODUCTS, ALIASES);
    expect(r.product_id).toBe('p-indomie');
    expect(r.match_method).toBe('alias');
  });

  it('petunjuk product_id AI hanya dipakai bila confidence >= 0.86', () => {
    const low = matchItem(
      { raw_name: 'Sesuatu tidak jelas', raw_quantity: '1', aiProductId: 'p-gula', aiConfidence: 0.5 },
      PRODUCTS
    );
    expect(low.product_id).not.toBe('p-gula');

    const high = matchItem(
      { raw_name: 'Sesuatu tidak jelas', raw_quantity: '1', aiProductId: 'p-gula', aiConfidence: 0.9 },
      PRODUCTS
    );
    expect(high.product_id).toBe('p-gula');
    expect(high.match_method).toBe('ai_hint');
  });

  it('Surya 12 vs Surya 16 TIDAK pernah cocok otomatis (ambigu)', () => {
    for (const raw of ['Surya 12', 'Rokok Surya 12', 'Surya 16']) {
      const r = matchItem({ raw_name: raw, raw_quantity: '1' }, PRODUCTS);
      // Tidak boleh auto-match ke salah satunya.
      const autoMatched = r.match_method === 'similarity' && r.match_score >= AUTO_MATCH_THRESHOLD && !r.issues.includes(ISSUES.AMBIGUOUS_MATCH);
      expect(autoMatched).toBe(false);
    }
  });

  it('25g vs 65g TIDAK pernah cocok otomatis', () => {
    for (const raw of ['Kopi Kapal Api 25g', 'Kopi Kapal Api 65g']) {
      const r = matchItem({ raw_name: raw, raw_quantity: '1' }, PRODUCTS);
      const autoMatched =
        r.match_method === 'similarity' &&
        r.match_score >= AUTO_MATCH_THRESHOLD &&
        !r.issues.includes(ISSUES.AMBIGUOUS_MATCH);
      expect(autoMatched).toBe(false);
    }
  });

  it('cocok otomatis hanya bila skor >= 0.86 DAN unggul jelas dari kandidat kedua', () => {
    // "Gula Pasir Putih" exact sudah. Uji kemiripan dengan typo ringan.
    const r = matchItem({ raw_name: 'Gula Pasir Putihh', raw_quantity: '1', raw_unit: 'kg' }, PRODUCTS);
    if (r.match_method === 'similarity') {
      expect(r.match_score >= AUTO_MATCH_THRESHOLD).toBe(true);
    }
    // Tidak ada produk pembanding dekat untuk Gula -> seharusnya bisa.
    expect(r.product_id).toBe('p-gula');
  });

  it('"1.000" BUKAN jumlah sah -> QUANTITY_INVALID', () => {
    const pq = parseQuantity('1.000');
    expect(pq.ok).toBe(false);
    const r = matchItem({ raw_name: 'Gula Pasir Putih', raw_quantity: '1.000', raw_unit: 'kg' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.QUANTITY_INVALID);
  });

  it('jumlah "0", "-2", "1.5" tidak sah', () => {
    for (const q of ['0', '-2', '1.5', '', 'abc']) {
      expect(parseQuantity(q).ok).toBe(false);
    }
    expect(parseQuantity('10')).toEqual({ ok: true, value: 10 });
  });

  it('barang tak dikenal -> NO_MATCH', () => {
    const r = matchItem({ raw_name: 'Zat Kimia Qwerty', raw_quantity: '1' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.NO_MATCH);
    expect(r.product_id).toBe(null);
  });

  it('barang nonaktif -> PRODUCT_INACTIVE', () => {
    const r = matchItem({ raw_name: 'Barang Lama', raw_quantity: '1' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.PRODUCT_INACTIVE);
  });

  it('satuan beda -> UNIT_MISMATCH', () => {
    const r = matchItem({ raw_name: 'Gula Pasir Putih', raw_quantity: '2', raw_unit: 'pcs' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.UNIT_MISMATCH);
  });

  it('raw_name null -> NAME_UNREADABLE (tidak ditebak)', () => {
    const r = matchItem({ raw_name: null, raw_quantity: '2', raw_unit: 'kg' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.NAME_UNREADABLE);
    expect(r.product_id).toBe(null);
  });

  it('raw_quantity null -> QUANTITY_UNREADABLE (tidak ditebak)', () => {
    const r = matchItem({ raw_name: 'Gula Pasir Putih', raw_quantity: null, raw_unit: 'kg' }, PRODUCTS);
    expect(r.issues).toContain(ISSUES.QUANTITY_UNREADABLE);
    expect(r.quantity).toBe(null);
  });

  it('nameSimilarity: identik=1, beda jauh rendah', () => {
    expect(nameSimilarity('Indomie Goreng Original', 'indomie goreng original')).toBe(1);
    expect(nameSimilarity('Gula Pasir Putih', 'Zat Kimia')).toBeLessThan(0.5);
  });
});
