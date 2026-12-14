import { query } from '../db.js';
import { businessDate } from '../lib/time.js';

// SATU fungsi hitung dipakai dashboard & laporan agar angkanya identik.
//
// Hanya transaksi 'completed' dihitung, menurut business_date (Asia/Jakarta).
// gross_profit = Σ quantity × (unit_price − unit_cost) dari SNAPSHOT sale_items
// (bukan harga produk saat ini).

/**
 * Ringkasan untuk rentang [from, to] (inklusif, 'YYYY-MM-DD').
 * @returns {{period, summary, by_payment_method, by_product, by_date, not_counted}}
 */
export async function computeSalesReport({ from, to }) {
  // Summary + hitungan pending/cancelled.
  const summaryRes = await query(
    `SELECT
        COUNT(*)::int AS transaction_count,
        COALESCE(SUM(s.total_amount), 0)::bigint AS total_sales,
        COALESCE(SUM(si_items.items_sold), 0)::bigint AS items_sold,
        COALESCE(SUM(si_items.profit), 0)::bigint AS gross_profit
       FROM sales s
       LEFT JOIN LATERAL (
         SELECT SUM(i.quantity)::bigint AS items_sold,
                SUM(i.quantity * (i.unit_price - i.unit_cost))::bigint AS profit
           FROM sale_items i WHERE i.sale_id = s.id
       ) si_items ON true
      WHERE s.status = 'completed'
        AND s.business_date BETWEEN $1 AND $2`,
    [from, to]
  );
  const sum = summaryRes.rows[0];
  const transaction_count = Number(sum.transaction_count);
  const total_sales = Number(sum.total_sales);
  const items_sold = Number(sum.items_sold);
  const gross_profit = Number(sum.gross_profit);
  const average_per_transaction = transaction_count > 0 ? Math.round(total_sales / transaction_count) : 0;

  // by_payment_method — KETIGA metode selalu muncul (walau 0).
  const payRes = await query(
    `SELECT payment_method,
            COUNT(*)::int AS transaction_count,
            COALESCE(SUM(total_amount), 0)::bigint AS total_sales
       FROM sales
      WHERE status = 'completed' AND business_date BETWEEN $1 AND $2
      GROUP BY payment_method`,
    [from, to]
  );
  const payMap = new Map(payRes.rows.map((r) => [r.payment_method, r]));
  const by_payment_method = ['cash', 'qris', 'dana'].map((m) => {
    const r = payMap.get(m);
    return {
      payment_method: m,
      transaction_count: r ? Number(r.transaction_count) : 0,
      total_sales: r ? Number(r.total_sales) : 0,
    };
  });

  // by_product
  const prodRes = await query(
    `SELECT i.product_id, i.product_name, i.unit,
            SUM(i.quantity)::int AS quantity_sold,
            SUM(i.subtotal)::bigint AS total_sales,
            SUM(i.quantity * (i.unit_price - i.unit_cost))::bigint AS gross_profit
       FROM sale_items i
       JOIN sales s ON s.id = i.sale_id
      WHERE s.status = 'completed' AND s.business_date BETWEEN $1 AND $2
      GROUP BY i.product_id, i.product_name, i.unit
      ORDER BY quantity_sold DESC, i.product_name`,
    [from, to]
  );
  const by_product = prodRes.rows.map((r) => ({
    product_id: r.product_id,
    product_name: r.product_name,
    unit: r.unit,
    quantity_sold: Number(r.quantity_sold),
    total_sales: Number(r.total_sales),
    gross_profit: Number(r.gross_profit),
  }));

  // by_date
  const dateRes = await query(
    `SELECT s.business_date AS date,
            COUNT(*)::int AS transaction_count,
            COALESCE(SUM(s.total_amount), 0)::bigint AS total_sales
       FROM sales s
      WHERE s.status = 'completed' AND s.business_date BETWEEN $1 AND $2
      GROUP BY s.business_date
      ORDER BY s.business_date`,
    [from, to]
  );
  const by_date = dateRes.rows.map((r) => ({
    date: toLocalDateString(r.date),
    transaction_count: Number(r.transaction_count),
    total_sales: Number(r.total_sales),
  }));

  // not_counted
  const ncRes = await query(
    `SELECT
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
        COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled_count
       FROM sales
      WHERE business_date BETWEEN $1 AND $2`,
    [from, to]
  );

  return {
    period: { from, to },
    summary: {
      total_sales,
      transaction_count,
      items_sold,
      gross_profit,
      average_per_transaction,
    },
    by_payment_method,
    by_product,
    by_date,
    not_counted: {
      pending_count: Number(ncRes.rows[0].pending_count),
      cancelled_count: Number(ncRes.rows[0].cancelled_count),
    },
    has_data: transaction_count > 0,
  };
}

export function toLocalDateString(v) {
  if (v === null || v === undefined) return v;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

/** Data stok untuk dashboard pemilik. */
export async function computeStockSummary() {
  const { rows } = await query(
    `SELECT id, name, unit, stock, min_stock, stock_status, stock_status_label
       FROM v_product_stock WHERE is_active`,
    []
  );
  const total_products = rows.length;
  const available = rows.filter((r) => r.stock_status === 'available').length;
  const low_stock = rows.filter((r) => r.stock_status === 'low_stock').length;
  const out_of_stock = rows.filter((r) => r.stock_status === 'out_of_stock').length;
  return {
    total_products,
    available,
    low_stock,
    out_of_stock,
    low_stock_items: rows
      .filter((r) => r.stock_status === 'low_stock')
      .map((r) => ({ id: r.id, name: r.name, unit: r.unit, stock: r.stock, min_stock: r.min_stock })),
    out_of_stock_items: rows
      .filter((r) => r.stock_status === 'out_of_stock')
      .map((r) => ({ id: r.id, name: r.name, unit: r.unit, stock: r.stock, min_stock: r.min_stock })),
  };
}

/** Top produk laris (untuk dashboard). */
export async function computeTopProducts(date, limit = 5) {
  const { rows } = await query(
    `SELECT i.product_id, i.product_name, i.unit, SUM(i.quantity)::int AS qty
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.status = 'completed' AND s.business_date = $1
      GROUP BY i.product_id, i.product_name, i.unit
      ORDER BY qty DESC, i.product_name
      LIMIT ${Number(limit)}`,
    [date]
  );
  return rows.map((r) => ({
    product_id: r.product_id,
    product_name: r.product_name,
    unit: r.unit,
    quantity_sold: Number(r.qty),
  }));
}

/** Penjualan per jam (berdasarkan created_at dalam zona bisnis). */
export async function computeSalesByHour(date) {
  const { rows } = await query(
    `SELECT EXTRACT(HOUR FROM s.created_at AT TIME ZONE 'Asia/Jakarta')::int AS hour,
            COUNT(*)::int AS transaction_count,
            COALESCE(SUM(total_amount), 0)::bigint AS total_sales
       FROM sales s
      WHERE status = 'completed' AND business_date = $1
      GROUP BY 1 ORDER BY 1`,
    [date]
  );
  return rows.map((r) => ({
    hour: Number(r.hour),
    transaction_count: Number(r.transaction_count),
    total_sales: Number(r.total_sales),
  }));
}

export async function countScansNeedingReview() {
  const { rows } = await query(
    "SELECT COUNT(*)::int AS n FROM receipt_scans WHERE status = 'needs_review'",
    []
  );
  return rows[0].n;
}

export function todayJakarta() {
  return businessDate();
}
