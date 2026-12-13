import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { q, closeDb, truncateAll } from './helpers/db.js';

// Uji Fase 1: membuktikan aturan database MENOLAK pelanggaran.
// Berjalan terhadap POSTGRESQL ASLI (DATABASE_URL). Bukan in-memory.

async function makeProduct(overrides = {}) {
  const { rows } = await q(
    `INSERT INTO products (code, name, unit, sell_price, buy_price, min_stock)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      overrides.code || `BRG-T${Math.floor(Math.random() * 1e6)}`,
      overrides.name || 'Uji Satu',
      overrides.unit || 'pcs',
      overrides.sell_price ?? 1000,
      overrides.buy_price ?? 800,
      overrides.min_stock ?? 5,
    ]
  );
  return rows[0].id;
}

async function move(productId, direction, quantity, reason = 'adjustment_in', extra = {}) {
  const { rows } = await q(
    `INSERT INTO stock_movements
       (product_id, direction, reason, quantity, stock_before, stock_after,
        sale_item_id, receipt_scan_item_id, batch_id, business_date)
     VALUES ($1,$2,$3,$4,0,0,$5,$6,$7,CURRENT_DATE) RETURNING *`,
    [productId, direction, reason, quantity, extra.sale_item_id || null, extra.receipt_scan_item_id || null, extra.batch_id || null]
  );
  return rows[0];
}

beforeAll(async () => {
  // Pastikan koneksi hidup; kegagalan koneksi dilaporkan apa adanya.
  try {
    await q('SELECT 1');
  } catch (err) {
    throw new Error(`Tidak bisa terhubung ke DATABASE_URL: ${err.message}`);
  }
});

afterEach(async () => {
  await truncateAll();
});

afterAll(async () => {
  await closeDb();
});

describe('Fase 1 — aturan database', () => {
  it('stok hanya berubah lewat buku besar (trigger mengisi saldo)', async () => {
    const pid = await makeProduct();
    const m = await move(pid, 'in', 10, 'initial_stock');
    expect(m.stock_before).toBe(0);
    expect(m.stock_after).toBe(10);

    const { rows } = await q('SELECT stock FROM products WHERE id=$1', [pid]);
    expect(rows[0].stock).toBe(10);
  });

  it('UPDATE products SET stock langsung DITOLAK (STOCK_DIRECT_WRITE_FORBIDDEN)', async () => {
    const pid = await makeProduct();
    await move(pid, 'in', 5, 'initial_stock');
    await expect(
      q('UPDATE products SET stock = 999 WHERE id=$1', [pid])
    ).rejects.toThrow(/STOCK_DIRECT_WRITE_FORBIDDEN/);

    // Nilai tidak berubah
    const { rows } = await q('SELECT stock FROM products WHERE id=$1', [pid]);
    expect(rows[0].stock).toBe(5);
  });

  it('stok tidak pernah negatif (pergerakan out melebihi saldo ditolak)', async () => {
    const pid = await makeProduct();
    await move(pid, 'in', 3, 'initial_stock');
    await expect(move(pid, 'out', 5, 'adjustment_out')).rejects.toThrow(/INSUFFICIENT_STOCK/);
    const { rows } = await q('SELECT stock FROM products WHERE id=$1', [pid]);
    expect(rows[0].stock).toBe(3);
  });

  it('CHECK (stock >= 0) berlaku bila ada jalur lain', async () => {
    // Coba paksa nilai negatif via penanda allow_stock_write (mensimulasikan
    // celah); CHECK kolom tetap menolak.
    const pid = await makeProduct();
    await expect(
      q(
        `BEGIN;
         SELECT set_config('warung.allow_stock_write','on',true);
         UPDATE products SET stock = -1 WHERE id=$1;
         COMMIT;`,
        [pid]
      )
    ).rejects.toThrow();
  });

  it('buku besar append-only: UPDATE/DELETE ditolak', async () => {
    const pid = await makeProduct();
    const m = await move(pid, 'in', 4, 'initial_stock');
    await expect(q('UPDATE stock_movements SET quantity=99 WHERE id=$1', [m.id])).rejects.toThrow(
      /APPEND_ONLY/
    );
    await expect(q('DELETE FROM stock_movements WHERE id=$1', [m.id])).rejects.toThrow(
      /APPEND_ONLY/
    );
  });

  it('satu stok awal per barang (unique index initial_stock)', async () => {
    const pid = await makeProduct();
    await move(pid, 'in', 5, 'initial_stock');
    await expect(move(pid, 'in', 5, 'initial_stock')).rejects.toThrow(/duplicate key|unique/i);
  });

  it('unique (name_key, unit_key) menolak duplikat; satuan beda diterima', async () => {
    await makeProduct({ name: 'Kopi Kapal Api 25g', unit: 'saset' });
    await expect(
      makeProduct({ name: 'KOPI   kapal-api 25G', unit: 'Saset' })
    ).rejects.toThrow(/duplicate key|unique/i);
    // nama sama, unit beda -> boleh
    await expect(makeProduct({ name: 'Kopi Kapal Api 25g', unit: 'box' })).resolves.toBeTruthy();
  });

  it('sales_completed_ck: completed tanpa pembayaran lengkap ditolak', async () => {
    const { rows: u } = await q(
      `INSERT INTO users (full_name, username, password_hash, role)
       VALUES ('Kasir Uji','kasiruji','x','keeper') RETURNING id`
    );
    await expect(
      q(
        `INSERT INTO sales (sale_number,status,payment_method,total_amount,total_cost,
                            amount_paid,change_amount,cashier_id,business_date,completed_at)
         VALUES ('TRX-UJI-1','completed','cash',1000,0,500,0,$1,CURRENT_DATE,now())`,
        [u[0].id]
      )
    ).rejects.toThrow(/sales_completed_ck|check constraint/i);
  });

  it('v_stock_mismatch kosong setelah operasi valid', async () => {
    const pid = await makeProduct();
    await move(pid, 'in', 10, 'initial_stock');
    await move(pid, 'out', 3, 'adjustment_out');
    const { rows } = await q('SELECT * FROM v_stock_mismatch');
    expect(rows).toHaveLength(0);
  });

  it('RLS aktif tanpa policy di semua tabel public', async () => {
    const { rows } = await q(
      `SELECT relname, relrowsecurity, relforcerowsecurity
       FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relkind='r'
         AND relname IN ('users','products','stock_movements','sales','sale_items',
                         'receipt_scans','receipt_scan_items','categories','product_aliases','sale_counters')`
    );
    expect(rows.length).toBe(10);
    for (const r of rows) {
      expect(r.relrowsecurity).toBe(true);
    }
    const { rows: policies } = await q(
      `SELECT polname FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
       JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`
    );
    expect(policies).toHaveLength(0);
  });
});
