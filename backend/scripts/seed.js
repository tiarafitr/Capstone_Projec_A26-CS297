import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { getPool, closePool } from '../src/db.js';

// -----------------------------------------------------------------------------
// db:seed  = KATALOG SAJA: 17 produk + kategori + akun pemilik/penjaga.
//            TIDAK memuat transaksi historis (itu db:seed:demo).
//            Test suite boleh berjalan di DB yang hanya di-seed katalog ini.
// -----------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASETS_DIR = path.resolve(__dirname, '../../db/datasets');

// Satuan resmi (keputusan tim 1b-E). JANGAN ditebak. Kunci = products.code.
export const UNIT_BY_CODE = {
  'BRG-001': 'kg',
  'BRG-002': 'botol',
  'BRG-003': 'kg',
  'BRG-004': 'kg',
  'BRG-007': 'bungkus',
  'BRG-008': 'bungkus',
  'BRG-009': 'bungkus',
  'BRG-010': 'bungkus',
  'BRG-011': 'sachet',
  'BRG-012': 'sachet',
  'BRG-013': 'cup',
  'BRG-014': 'cup',
  'BRG-015': 'botol',
  'BRG-016': 'botol',
  'BRG-017': 'bungkus',
  'BRG-018': 'bungkus',
  'BRG-019': 'bungkus',
};

export function parseCsv(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.length > 0);
  const header = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    const row = {};
    header.forEach((h, i) => {
      row[h.trim()] = (cells[i] ?? '').trim();
    });
    return row;
  });
}

export async function readMaster() {
  const raw = await fs.readFile(
    path.join(DATASETS_DIR, 'master_products_warung_bang_jack.csv'),
    'utf8'
  );
  return parseCsv(raw);
}

export async function readTransactions() {
  const raw = await fs.readFile(
    path.join(DATASETS_DIR, 'cleaned_transactions_warung_bang_jack.csv'),
    'utf8'
  );
  return parseCsv(raw);
}

export async function seedCatalog(client) {
  const existing = await client.query('SELECT count(*)::int AS n FROM products');
  if (existing.rows[0].n > 0) {
    console.log('Seed katalog dilewati: tabel products sudah berisi data.');
    return null;
  }

  const master = await readMaster();

  // Kategori unik
  const categoryNames = [...new Set(master.map((r) => r.category))];
  const categoryIds = {};
  for (const name of categoryNames) {
    const { rows } = await client.query(
      `INSERT INTO categories (name) VALUES ($1)
       ON CONFLICT (name_key) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [name]
    );
    categoryIds[name] = rows[0].id;
  }

  const productIds = {};
  for (const p of master) {
    const unit = UNIT_BY_CODE[p.code];
    if (!unit) {
      throw new Error(`Satuan untuk ${p.code} tidak ada di daftar 1b-E. Tolak menebak.`);
    }
    const { rows } = await client.query(
      `INSERT INTO products (code, name, unit, category_id, buy_price, sell_price, min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        p.code,
        p.name,
        unit,
        categoryIds[p.category] || null,
        parseInt(p.purchase_price, 10),
        parseInt(p.price, 10),
        parseInt(p.min_stock, 10), // tetap 25% stok dataset, TIDAK dinaikkan
      ]
    );
    const productId = rows[0].id;
    productIds[p.code] = productId;

    // Stok awal katalog = stok dataset apa adanya. db:seed:demo nanti
    // MENAMBAH batch pembuka agar penjualan historis tidak membuat stok negatif
    // (lihat seed-demo.js + KEPUTUSAN K-11 / 1b-B).
    const initialStock = parseInt(p.initial_stock, 10);
    if (Number.isInteger(initialStock) && initialStock > 0) {
      await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after, business_date)
         VALUES ($1, 'in', 'initial_stock', $2, 0, $2, CURRENT_DATE)`,
        [productId, initialStock]
      );
    }
  }

  const ownerHash = await bcrypt.hash('owner12345', 10);
  const keeperHash = await bcrypt.hash('keeper12345', 10);
  await client.query(
    `INSERT INTO users (full_name, username, email, password_hash, role)
     VALUES
       ('Ai Nurjanah', 'pemilik', 'pemilik@warung.test', $1, 'owner'),
       ('Bang Jack', 'penjaga', 'penjaga@warung.test', $2, 'keeper')`,
    [ownerHash, keeperHash]
  );

  return { productCount: master.length, productIds };
}

async function main() {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const r = await seedCatalog(client);
    await client.query('COMMIT');
    if (r) console.log(`Seed katalog selesai: ${r.productCount} produk + kategori + 2 akun.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isMain = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isMain) {
  main()
    .then(() => closePool())
    .catch(async (err) => {
      console.error('Seed gagal:', err.message);
      if (err.detail) console.error('detail:', err.detail);
      await closePool();
      process.exit(1);
    });
}
