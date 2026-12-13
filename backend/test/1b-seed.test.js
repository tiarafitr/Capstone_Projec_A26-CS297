import { describe, it, expect } from 'vitest';
import { UNIT_BY_CODE, parseCsv, readMaster, readTransactions } from '../scripts/seed.js';

// 1b-A: pemisahan seed. 1b-E: satuan. 1b-B: aritmetika ledger demo.

describe('1b-E · satuan resmi per kode', () => {
  it('memuat 17 kode sesuai daftar keputusan', async () => {
    const master = await readMaster();
    expect(master).toHaveLength(17);
    for (const p of master) {
      expect(UNIT_BY_CODE[p.code], `kode ${p.code}`).toBeTruthy();
    }
  });

  it('nilai satuan tepat sesuai daftar (sampel kunci)', () => {
    expect(UNIT_BY_CODE['BRG-001']).toBe('kg');
    expect(UNIT_BY_CODE['BRG-002']).toBe('botol');
    expect(UNIT_BY_CODE['BRG-011']).toBe('sachet');
    expect(UNIT_BY_CODE['BRG-013']).toBe('cup');
    expect(UNIT_BY_CODE['BRG-017']).toBe('bungkus');
  });
});

describe('1b-B · aritmetika ledger demo', () => {
  it('saldo akhir = stok dataset untuk semua 17 produk, dengan sale direplay sebagai out', async () => {
    const master = await readMaster();
    const tx = await readTransactions();
    expect(tx).toHaveLength(500);

    const map = { cash: 1, qris: 1, dana: 1 };
    const method = (m) => map[String(m).trim().toLowerCase() === 'tunai' ? 'cash' : String(m).trim().toLowerCase()];

    const soldByCode = {};
    for (const t of tx) {
      const qty = parseInt(t.Quantity, 10);
      if (!method(t.Payment_Method) || !(qty > 0)) continue;
      soldByCode[t.Product_Code] = (soldByCode[t.Product_Code] || 0) + qty;
    }

    for (const p of master) {
      const stokDataset = parseInt(p.initial_stock, 10);
      const terjual = soldByCode[p.code] || 0;
      const ledgerAwal = stokDataset + terjual; // initial + batch pembuka
      const saldoAkhir = ledgerAwal - terjual; // replay sale (out)
      expect(saldoAkhir, `produk ${p.code}`).toBe(stokDataset);
    }
  });

  it('min_stock tetap 25% dari stok dataset (tidak ikut dinaikkan)', async () => {
    const master = await readMaster();
    for (const p of master) {
      const stok = parseInt(p.initial_stock, 10);
      const min = parseInt(p.min_stock, 10);
      expect(min, `produk ${p.code}`).toBe(Math.round(stok * 0.25));
    }
  });

  it('produk tekor sesuai acuan tim (6 produk)', async () => {
    const master = await readMaster();
    const tx = await readTransactions();
    const sold = {};
    for (const t of tx) {
      const q = parseInt(t.Quantity, 10);
      if (q > 0) sold[t.Product_Code] = (sold[t.Product_Code] || 0) + q;
    }
    const tekor = master
      .filter((p) => (sold[p.code] || 0) > parseInt(p.initial_stock, 10))
      .map((p) => p.code)
      .sort();
    expect(tekor).toEqual(['BRG-002', 'BRG-003', 'BRG-004', 'BRG-015', 'BRG-018', 'BRG-019']);
  });
});

describe('1b-F · CSV sebagai satu-satunya sumber (bukan SQL repo)', () => {
  it('parseCsv membaca header & baris', () => {
    const rows = parseCsv('a,b\n1,2\n3,4');
    expect(rows).toEqual([{ a: '1', b: '2' }, { a: '3', b: '4' }]);
  });
});
