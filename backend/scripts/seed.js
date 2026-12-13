import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { getPool, closePool } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASETS_DIR = path.resolve(__dirname, '../../db/datasets');

// Pemetaan unit default (KEPUTUSAN K-02). Dataset tidak punya kolom unit;
// kita pakai jenis kemasan yang tertulis di nama agar dapat diaudit.
function inferUnit(name) {
  const n = name.toLowerCase();
  if (n.includes('saset')) return 'saset';
  if (n.includes('cup')) return 'cup';
  if (n.includes('botol') || /\d+\s*(ml|l)\b/.test(n)) return 'botol';
  if (n.includes('kg') || n.includes('liter')) return 'kg';
  return 'pcs';
}

function parseCsv(text) {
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

// Seed TIDAK menulis products.stock sama sekali. Semua perubahan stok lewat
// stock_movements; trigger stock_movements_apply mengisi saldo berurutan.
function mapPaymentLabel(label) {
  const l = (label || '').toLowerCase();
  if (l === 'cash' || l === 'tunai') return 'cash';
  if (l === 'qris') return 'qris';
  if (l === 'dana') return 'dana';
  return null;
}

async function main() {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');

    // Idempotensi seed: bila sudah ada data, hentikan (jangan dobel).
    const existing = await client.query('SELECT count(*)::int AS n FROM products');
    if (existing.rows[0].n > 0) {
      console.log('Seed dilewati: tabel products sudah berisi data.');
      await client.query('ROLLBACK');
      return;
    }

    const masterRaw = await fs.readFile(
      path.join(DATASETS_DIR, 'master_products_warung_bang_jack.csv'),
      'utf8'
    );
    const master = parseCsv(masterRaw);

    // Dataset transaksi dibangkitkan TERPISAH dari stok awal, sehingga total
    // penjualan historis bisa melebihi initial_stock. Aturan #4 (stok tak
    // negatif) menang atas dataset: stok pembuka ledger = initial_stock dataset
    // + total unit yang sudah terjual di histori, agar stok akhir setelah
    // seluruh penjualan historis = initial_stock dataset dan ledger tak pernah
    // negatif. Lihat KEPUTUSAN.md K-11.
    const txRaw = await fs.readFile(
      path.join(DATASETS_DIR, 'cleaned_transactions_warung_bang_jack.csv'),
      'utf8'
    );
    const txRows = parseCsv(txRaw);
    const soldByCode = {};
    for (const t of txRows) {
      const qty = parseInt(t.Quantity, 10);
      if (Number.isInteger(qty) && qty > 0) {
        soldByCode[t.Product_Code] = (soldByCode[t.Product_Code] || 0) + qty;
      }
    }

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

    // Produk + stok awal lewat stock_movements
    const productIds = {};
    const unitMap = {}; // code -> unit (untuk uji/laporan)
    for (const p of master) {
      const unit = inferUnit(p.name);
      unitMap[p.code] = unit;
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
          parseInt(p.min_stock, 10),
        ]
      );
      const productId = rows[0].id;
      productIds[p.code] = productId;

      const initialStock = parseInt(p.initial_stock, 10);
      const grossedStock = (Number.isInteger(initialStock) ? initialStock : 0) + (soldByCode[p.code] || 0);
      if (grossedStock > 0) {
        // stock_before/stock_after diisi trigger; nilai 0 di sini ditimpa BEFORE INSERT.
        await client.query(
          `INSERT INTO stock_movements
             (product_id, direction, reason, quantity, stock_before, stock_after, business_date)
           VALUES ($1, 'in', 'initial_stock', $2, 0, $2, CURRENT_DATE)`,
          [productId, grossedStock]
        );
      }
    }

    const ownerHash = await bcrypt.hash('owner12345', 10);
    const keeperHash = await bcrypt.hash('keeper12345', 10);
    const { rows: userRows } = await client.query(
      `INSERT INTO users (full_name, username, email, password_hash, role)
       VALUES
         ('Ai Nurjanah', 'pemilik', 'pemilik@warung.test', $1, 'owner'),
         ('Bang Jack', 'penjaga', 'penjaga@warung.test', $2, 'keeper')
       RETURNING id, role`,
      [ownerHash, keeperHash]
    );
    const ownerId = userRows.find((u) => u.role === 'owner').id;
    const keeperId = userRows.find((u) => u.role === 'keeper').id;

    let txCount = 0;
    for (const t of txRows) {
      const method = mapPaymentLabel(t.Payment_Method);
      const qty = parseInt(t.Quantity, 10);
      const unitPrice = parseInt(t.Unit_Price, 10);
      const unitCost = parseInt(t.Unit_Purchase_Price, 10);
      const productId = productIds[t.Product_Code];

      if (!method || !productId || !Number.isInteger(qty) || qty <= 0) {
        // Lewati baris cacat (mis. dari error CSV bila tak sengaja tercampur).
        continue;
      }
      if (!Number.isInteger(unitPrice) || !Number.isInteger(unitCost)) continue;

      const businessDate = t.Date;
      // Nomor transaksi berdasarkan urutan
      txCount += 1;
      const seqRow = await client.query(
        `INSERT INTO sale_counters (business_date, last_seq) VALUES ($1, 1)
         ON CONFLICT (business_date) DO UPDATE SET last_seq = sale_counters.last_seq + 1
         RETURNING last_seq`,
        [businessDate]
      );
      const seq = seqRow.rows[0].last_seq;
      const saleNumber = `TRX-${businessDate.replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;
      const totalAmount = qty * unitPrice;
      const totalCost = qty * unitCost;

      const saleResp = await client.query(
        `INSERT INTO sales
           (sale_number, status, payment_method, total_amount, total_cost,
            amount_paid, change_amount, cashier_id, business_date, completed_at)
         VALUES ($1, 'completed', $2, $3, $4, $3, 0, $5, $6, $7::timestamptz)
         RETURNING id`,
        [saleNumber, method, totalAmount, totalCost, ownerId, businessDate, `${businessDate} ${t.Timestamp.split(' ')[1]}+07`]
      );
      const saleId = saleResp.rows[0].id;

      const itemResp = await client.query(
        `INSERT INTO sale_items
           (sale_id, product_id, product_name, unit, quantity, unit_price, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [saleId, productId, t.Product_Name, unitMap[t.Product_Code] || 'pcs', qty, unitPrice, unitCost, totalAmount]
      );

      await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            sale_item_id, created_by, business_date)
         VALUES ($1, 'out', 'sale', $2, 0, 0, $3, $4, $5)`,
        // Catatan: stock_before/stock_after dummy 0; trigger yang mengisi final.
        [productId, qty, itemResp.rows[0].id, ownerId, businessDate]
      );
    }

    // Catatan: keeperId dibuat tapi tidak dipakai untuk transaksi seed.
    void keeperId;

    await client.query('COMMIT');
    console.log(`Seed selesai: ${master.length} produk, ${txCount} transaksi.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

main()
  .then(() => closePool())
  .catch(async (err) => {
    console.error('Seed gagal:', err.message);
    if (err.detail) console.error('detail:', err.detail);
    await closePool();
    process.exit(1);
  });
