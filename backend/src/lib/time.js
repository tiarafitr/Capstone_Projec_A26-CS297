import { config } from '../config.js';

/**
 * Tanggal bisnis (YYYY-MM-DD) dalam zona warung, bukan zona server.
 * Dibuat dari Date sekarang bila tidak diperikan.
 */
export function businessDate(now = new Date()) {
  // Format ke zona bisnis via Intl dengan locale en-CA yang menghasilkan YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: config.businessTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
