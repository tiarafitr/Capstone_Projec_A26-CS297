import pg from 'pg';
import { config, assertDatabaseUrl } from './config.js';

const { Pool } = pg;

let pool = null;

export function getPool() {
  if (!pool) {
    assertDatabaseUrl();
    pool = new Pool({
      connectionString: config.databaseUrl,
      // Supabase mewajibkan SSL; URI biasanya sudah memuat sslmode=require.
      ssl: config.databaseUrl.includes('sslmode=disable')
        ? false
        : { rejectUnauthorized: false },
      max: 10,
    });
  }
  return pool;
}

/**
 * Jalankan fungsi di dalam satu transaksi DB eksplisit.
 * fn menerima client (pg.PoolClient) yang WAJIB dipakai untuk semua kueri
 * di dalam transaksi. Commit bila sukses, rollback bila error.
 */
export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      /* ignore rollback error */
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function query(text, params) {
  return getPool().query(text, params);
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
