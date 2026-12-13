import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

let _pool = null;
export function pool() {
  if (!_pool) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error(
        'DATABASE_URL wajib untuk menjalankan test. Isi backend/.env (mode Session/5432).'
      );
    }
    _pool = new Pool({
      connectionString: url,
      ssl: url.includes('sslmode=disable') ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return _pool;
}

export async function closeDb() {
  if (_pool) {
    await _pool.end();
    _pool = null;
  }
}

export async function q(text, params) {
  return pool().query(text, params);
}

/** Bersihkan seluruh data transaksi, sisakan apa adanya (untuk teardown skema uji). */
export async function truncateAll() {
  await q(`TRUNCATE stock_movements, receipt_scan_items, receipt_scans,
                  sale_items, sales, sale_counters, product_aliases,
                  products, categories, users RESTART IDENTITY CASCADE`);
}
