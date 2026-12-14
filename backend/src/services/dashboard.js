import { query } from '../db.js';
import {
  computeSalesReport,
  computeStockSummary,
  computeTopProducts,
  computeSalesByHour,
  countScansNeedingReview,
  todayJakarta,
} from './analytics.js';

/**
 * GET /dashboard — dua bentuk per peran (API.md §E).
 */
export async function getDashboard({ actor }) {
  const today = todayJakarta();

  if (actor.role === 'owner') {
    const report = await computeSalesReport({ from: today, to: today });
    const stock = await computeStockSummary();
    const top = await computeTopProducts(today, 5);
    const byHour = await computeSalesByHour(today);
    const scansReview = await countScansNeedingReview();

    return {
      role: 'owner',
      date: today,
      timezone: 'Asia/Jakarta',
      sales_today: {
        total_sales: report.summary.total_sales,
        transaction_count: report.summary.transaction_count,
        items_sold: report.summary.items_sold,
        gross_profit: report.summary.gross_profit,
        average_per_transaction: report.summary.average_per_transaction,
      },
      payment_methods: report.by_payment_method,
      stock,
      top_products: { has_data: top.length > 0, items: top },
      sales_by_hour: byHour,
      receipt_scans_needing_review: scansReview,
    };
  }

  // Penjaga: HANYA miliknya; TANPA gross_profit & tanpa data kasir lain.
  const mine = await query(
    `SELECT
        COUNT(*)::int AS transaction_count,
        COALESCE(SUM(total_amount), 0)::bigint AS total_sales
       FROM sales
      WHERE cashier_id = $1 AND status = 'completed' AND business_date = $2`,
    [actor.id, today]
  );
  const pending = await query(
    `SELECT COUNT(*)::int AS n FROM sales
      WHERE cashier_id = $1 AND status = 'pending'`,
    [actor.id]
  );
  // items_sold milik penjaga hari ini.
  const items = await query(
    `SELECT COALESCE(SUM(i.quantity), 0)::bigint AS n
       FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.cashier_id = $1 AND s.status = 'completed' AND s.business_date = $2`,
    [actor.id, today]
  );
  const scansReview = await countScansNeedingReview();

  return {
    role: 'keeper',
    date: today,
    timezone: 'Asia/Jakarta',
    my_sales_today: {
      total_sales: Number(mine.rows[0].total_sales),
      transaction_count: Number(mine.rows[0].transaction_count),
      items_sold: Number(items.rows[0].n),
    },
    my_pending_sales: Number(pending.rows[0].n),
    receipt_scans_needing_review: scansReview,
  };
}
