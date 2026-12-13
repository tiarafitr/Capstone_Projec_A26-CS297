// matcher.js — mencocokkan nama item struk ke barang.
//
// Urutan: nama persis -> alias -> petunjuk product_id dari AI (hanya bila
// match_confidence >= 0.86) -> kemiripan nama.
// Cocok OTOMATIS hanya bila skor >= AUTO_MATCH_THRESHOLD (0.86) DAN unggul jelas
// dari kandidat kedua (selisih >= MARGIN). Selain itu -> needs_review.
//
// Kode issues (RANCANGAN §3C):
//   NO_MATCH         tidak ada kandidat yang mirip
//   AMBIGUOUS_MATCH  ada beberapa kandidat nyaris sama (mis. Surya 12 vs 16)
//   QUANTITY_INVALID jumlah tidak sah (mis. "1.000", kosong, <=0, bukan bulat)
//   UNIT_MISMATCH    satuan struk beda dengan satuan barang
//   PRODUCT_INACTIVE barang nonaktif
import { normalizeName } from './normalize.js';

export const AUTO_MATCH_THRESHOLD = 0.86;
export const MARGIN = 0.1; // selisih minimal dengan kandidat kedua agar otomatis

export const ISSUES = Object.freeze({
  NO_MATCH: 'NO_MATCH',
  AMBIGUOUS_MATCH: 'AMBIGUOUS_MATCH',
  QUANTITY_INVALID: 'QUANTITY_INVALID',
  UNIT_MISMATCH: 'UNIT_MISMATCH',
  PRODUCT_INACTIVE: 'PRODUCT_INACTIVE',
  // AI mengirim null (kontrak: "jangan ditebak") -> baris ditandai, bukan ditebak.
  NAME_UNREADABLE: 'NAME_UNREADABLE',
  QUANTITY_UNREADABLE: 'QUANTITY_UNREADABLE',
});

/**
 * Skor kemiripan nama 0..1 (Dice coefficient bigram + bonus awalan sama).
 * Cukup untuk fixture; tidak butuh library.
 */
export function nameSimilarity(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const bigrams = (s) => {
    const out = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      out.set(g, (out.get(g) || 0) + 1);
    }
    return out;
  };
  const ba = bigrams(na);
  const bb = bigrams(nb);
  let inter = 0;
  let total = 0;
  for (const [g, c] of ba) {
    const c2 = bb.get(g) || 0;
    inter += Math.min(c, c2);
    total += c;
  }
  for (const [, c] of bb) total += c;
  let score = total === 0 ? 0 : (2 * inter) / total;
  // Bonus bila kata pertama sama (mis. "surya ...").
  const fa = na.split(' ')[0];
  const fb = nb.split(' ')[0];
  if (fa && fa === fb) score = Math.min(1, score + 0.05);
  return score;
}

/**
 * Apakah skor pemenang unggul jelas dari kandidat kedua.
 */
function isClearlyBetter(best, second) {
  return best.score >= AUTO_MATCH_THRESHOLD && (second === null || best.score - second.score >= MARGIN);
}

/**
 * Validasi jumlah: harus bilangan bulat > 0. "1.000" (pemisah ribuan) BUKAN
 * jumlah sah untuk baris struk — kita anggap QUANTITY_INVALID, BUKAN 1000.
 */
export function parseQuantity(raw) {
  if (raw === null || raw === undefined) return { ok: false, value: null };
  const s = String(raw).trim();
  if (s === '') return { ok: false, value: null };
  // Hanya digit (boleh spasi di ujung). Titik/koma/desimal -> tidak sah.
  if (!/^\d+$/.test(s)) return { ok: false, value: null };
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) return { ok: false, value: null };
  return { ok: true, value: n };
}

/**
 * Cocokkan satu item struk.
 * @param {object} item { raw_name, raw_quantity, raw_unit, aiProductId?, aiConfidence? }
 * @param {object[]} products daftar produk { id, name, unit, is_active }
 * @param {Map<string,string>} aliases alias_key -> product_id
 * @returns {{ product_id, match_method, match_score, issues: string[], quantity }}
 */
export function matchItem(item, products, aliases = new Map()) {
  const issues = [];

  // Nama tak terbaca: AI mengirim null / kosong -> JANGAN ditebak.
  const nameUnreadable = item.raw_name === null || item.raw_name === undefined || String(item.raw_name).trim() === '';
  if (nameUnreadable) issues.push(ISSUES.NAME_UNREADABLE);

  // Jumlah tak terbaca: null -> JANGAN ditebak (beda dari "1.000" = invalid).
  const qtyNull = item.raw_quantity === null || item.raw_quantity === undefined || String(item.raw_quantity).trim() === '';
  let q = { ok: false, value: null };
  if (!qtyNull) {
    q = parseQuantity(item.raw_quantity);
    if (!q.ok) issues.push(ISSUES.QUANTITY_INVALID);
  } else {
    issues.push(ISSUES.QUANTITY_UNREADABLE);
  }

  const activeProducts = products;
  const byId = new Map(products.map((p) => [p.id, p]));
  const rawName = nameUnreadable ? '' : item.raw_name;

  // 1) Nama persis (setelah normalisasi).
  const key = normalizeName(rawName);
  const exact = activeProducts.filter((p) => normalizeName(p.name) === key);

  let product = null;
  let method = null;
  let score = 0;

  if (exact.length === 1) {
    product = exact[0];
    method = 'exact';
    score = 1;
  }

  // 2) Alias.
  if (!product && key && aliases.has(key)) {
    const pid = aliases.get(key);
    if (byId.has(pid)) {
      product = byId.get(pid);
      method = 'alias';
      score = 1;
    }
  }

  // 3) Petunjuk product_id dari AI (hanya bila confidence >= 0.86).
  if (!product && item.aiProductId && byId.has(item.aiProductId)) {
    const conf = Number(item.aiConfidence);
    if (Number.isFinite(conf) && conf >= AUTO_MATCH_THRESHOLD) {
      product = byId.get(item.aiProductId);
      method = 'ai_hint';
      score = conf;
    }
  }

  // 4) Kemiripan nama (hanya bila nama terbaca).
  if (!product && !nameUnreadable) {
    const scored = activeProducts
      .map((p) => ({ p, score: nameSimilarity(rawName, p.name) }))
      .sort((a, b) => b.score - a.score);
    const best = scored[0] || null;
    const second = scored[1] || null;
    if (best && isClearlyBetter(best, second)) {
      product = best.p;
      method = 'similarity';
      score = best.score;
    } else if (best && best.score >= AUTO_MATCH_THRESHOLD && second && second.score >= AUTO_MATCH_THRESHOLD) {
      // Dua kandidat sama-sama tinggi -> ambigu (Surya 12 vs Surya 16).
      issues.push(ISSUES.AMBIGUOUS_MATCH);
      method = 'similarity';
      score = best.score;
      product = null;
    } else if (best && best.score >= 0.5) {
      // Ada kemiripan tapi belum cukup yakin -> sarankan kandidat (needs_review).
      product = best.p;
      method = 'similarity';
      score = best.score;
    } else {
      issues.push(ISSUES.NO_MATCH);
    }
  }

  if (product && !product.is_active) {
    issues.push(ISSUES.PRODUCT_INACTIVE);
  }

  // UNIT_MISMATCH: bila satuan struk terbaca dan beda dengan satuan barang.
  if (product && item.raw_unit) {
    const ru = normalizeName(item.raw_unit);
    const pu = normalizeName(product.unit);
    if (ru && pu && ru !== pu) issues.push(ISSUES.UNIT_MISMATCH);
  }

  return {
    product_id: product ? product.id : null,
    match_method: method,
    match_score: Number(score.toFixed ? score.toFixed(3) : score),
    issues,
    quantity: q.ok ? q.value : null,
  };
}
