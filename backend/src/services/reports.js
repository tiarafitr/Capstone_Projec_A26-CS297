import { Errors } from '../lib/errors.js';
import { computeSalesReport, todayJakarta } from './analytics.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

function parseDate(s, field) {
  if (!DATE_RE.test(s)) {
    throw Errors.validation(`Format ${field} harus YYYY-MM-DD.`, [
      { in: 'query', field, message: 'Format tanggal salah (YYYY-MM-DD).' },
    ]);
  }
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    throw Errors.validation(`Tanggal ${field} tidak valid.`, [
      { in: 'query', field, message: 'Tanggal tidak valid.' },
    ]);
  }
  return d;
}

function daysBetween(a, b) {
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000)) + 1; // inklusif
}

/**
 * GET /reports/sales — date ATAU from+to (maks 366 hari); tanpa parameter = hari ini.
 * Hanya completed; gross_profit dari snapshot sale_items.
 */
export async function getSalesReport({ date, from, to }) {
  let startStr;
  let endStr;

  if (date !== undefined) {
    if (from !== undefined || to !== undefined) {
      throw Errors.validation('Gunakan date ATAU from+to, bukan keduanya.', [
        { in: 'query', field: 'date', message: 'date tidak boleh digabung with from/to.' },
      ]);
    }
    const d = parseDate(date, 'date');
    startStr = endStr = date.slice(0, 10);
    void d;
  } else if (from !== undefined || to !== undefined) {
    if (from === undefined || to === undefined) {
      throw Errors.unprocessable('INVALID_PERIOD', 'from dan to harus diisi bersamaan.', {
        reason: 'from/to harus berpasangan',
      });
    }
    const f = parseDate(from, 'from');
    const t = parseDate(to, 'to');
    if (f.getTime() > t.getTime()) {
      throw Errors.unprocessable('INVALID_PERIOD', 'from tidak boleh setelah to.', {
        reason: 'from > to',
      });
    }
    const days = daysBetween(f, t);
    if (days > MAX_DAYS) {
      throw Errors.unprocessable('INVALID_PERIOD', `Periode melebihi ${MAX_DAYS} hari.`, {
        reason: 'period_too_long',
        days,
        max_days: MAX_DAYS,
      });
    }
    startStr = from.slice(0, 10);
    endStr = to.slice(0, 10);
  } else {
    const today = todayJakarta();
    startStr = endStr = today;
  }

  return computeSalesReport({ from: startStr, to: endStr });
}
