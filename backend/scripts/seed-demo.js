import { randomUUID } from 'node:crypto';
import { getPool, closePool } from '../src/db.js';
import { readMaster, readTransactions, UNIT_BY_CODE } from './seed.js';

// -----------------------------------------------------------------------------
// db:seed:demo = 500 transaksi historis (data demo). JANGAN dipakai test suite.
// Prasyarat: db:seed sudah jalan (katalog 17 produk + akun ada).
//
// Model ledger demo (1b-B / K-11):
//   Untuk tiap produk: ledger pembuka = stok_dataset + total_terjual
//   (dicatat sebagai satu movement 'purchase_manual' sebesar total_terjual
//    DI ATAS initial_stock katalog = stok_dataset), lalu 500 penjualan
//   direplay sebagai movement 'sale' (out). Hasilnya saldo akhir = stok_dataset.
//   Ini konsisten & tidak membuat stok negatif untuk produk yang terjualnya
//   melebihi stok dataset.
// -----------------------------------------------------------------------------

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

    // Prasyarat: katalog ada.
    const prodCount = await client.query('SELECT count(*)::int AS n FROM products');
    if (prodCount.rows[0].n === 0) {
      throw new Error('Jalankan db:seed (katalog) lebih dulu sebelum db:seed:demo.');
    }

    // Idempotensi demo: bila sudah ada transaksi, hentikan.
    const saleCount = await client.query('SELECT count(*)::int AS n FROM sales');
    if (saleCount.rows[0].n > 0) {
      console.log('Seed demo dilewati: tabel sales sudah berisi data.');
      await client.query('ROLLBACK');
      return;
    }

    const master = await readMaster();
    const txRows = await readTransactions();

    // Total terjual per kode (hanya baris valid).
    const soldByCode = {};
    for (const t of txRows) {
      const qty = parseInt(t.Quantity, 10);
      const method = mapPaymentLabel(t.Payment_Method);
      if (!method || !Number.isInteger(qty) || qty <= 0) continue;
      soldByCode[t.Product_Code] = (soldByCode[t.Product_Code] || 0) + qty;
    }

    // Kumpulkan id produk & info.
    const { rows: products } = await client.query(
      'SELECT id, code, name, unit, sell_price, buy_price FROM products'
    );
    const byCode = Object.fromEntries(products.map((p) => [p.code, p]));

    // 1) Batch pembuka untuk produk yang tekor: sebesar total terjual.
    //    (Di atas initial_stock katalog yang = stok dataset.)
    const batchId = randomUUID();
    for (const p of products) {
      const sold = soldByCode[p.code] || 0;
      if (sold > 0) {
        await client.query(
          `INSERT INTO stock_movements
             (product_id, direction, reason, quantity, stock_before, stock_after,
              batch_id, note, business_date)
           VALUES ($1, 'in', 'purchase_manual', $2, 0, $2, $3, $4, CURRENT_DATE)`,
          [p.id, sold, batchId, 'Demo: menutup kebutuhan penjualan historis dataset']
        );
      }
    }

    // Akun pemilik sebagai kasir transaksi demo.
    const { rows: owner } = await client.query(
      "SELECT id FROM users WHERE role = 'owner' ORDER BY created_at LIMIT 1"
    );
    const cashierId = owner[0].id;

    // 2) Replay 500 transaksi historis.
    let txCount = 0;
    for (const t of txRows) {
      const method = mapPaymentLabel(t.Payment_Method);
      const qty = parseInt(t.Quantity, 10);
      const unitPrice = parseInt(t.Unit_Price, 10);
      const unitCost = parseInt(t.Unit_Purchase_Price, 10);
      const product = byCode[t.Product_Code];

      if (!method || !product || !Number.isInteger(qty) || qty <= 0) continue;
      if (!Number.isInteger(unitPrice) || !Number.isInteger(unitCost)) continue;

      const businessDate = t.Date; // YYYY-MM-DD, tanggal bisnis Asia/Jakarta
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

      // Tunai: anggap uang pas (amount_paid = total, change = 0). QRIS/DANA: total.
      const saleResp = await client.query(
        `INSERT INTO sales
           (sale_number, status, payment_method, total_amount, total_cost,
            amount_paid, change_amount, cashier_id, business_date, completed_at,
            source_reference, source_dataset)
         VALUES ($1, 'completed', $2, $3, $4, $3, 0, $5, $6, $7::timestamptz, $8, 'warung-bang-jack-demo')
         RETURNING id`,
        [
          saleNumber,
          method,
          totalAmount,
          totalCost,
          cashierId,
          businessDate,
          `${businessDate} ${t.Timestamp.split(' ')[1]}+07`,
          t.Transaction_ID, // nomor asal dataset, tersimpan untuk penelusuran (1b-G)
        ]
      );
      const saleId = saleResp.rows[0].id;

      const itemResp = await client.query(
        `INSERT INTO sale_items
           (sale_id, product_id, product_name, unit, quantity, unit_price, unit_cost, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          saleId,
          product.id,
          t.Product_Name,
          UNIT_BY_CODE[t.Product_Code] || product.unit,
          qty,
          unitPrice,
          unitCost,
          totalAmount,
        ]
      );

      await client.query(
        `INSERT INTO stock_movements
           (product_id, direction, reason, quantity, stock_before, stock_after,
            sale_item_id, created_by, business_date)
         VALUES ($1, 'out', 'sale', $2, 0, 0, $3, $4, $5)`,
        [product.id, qty, itemResp.rows[0].id, cashierId, businessDate]
      );
    }

    await client.query('COMMIT');
    console.log(`Seed demo selesai: ${txCount} transaksi historis direplay.`);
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
    console.error('Seed demo gagal:', err.message);
    if (err.detail) console.error('detail:', err.detail);
    await closePool();
    process.exit(1);
  });
