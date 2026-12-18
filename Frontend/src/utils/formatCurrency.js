/**
 * Memformat angka sebagai mata uang Rupiah (IDR).
 *
 * Menggunakan Intl.NumberFormat dengan locale 'id-ID' dan currency 'IDR'.
 * Tidak menampilkan desimal (minimumFractionDigits: 0).
 *
 * @param {number} amount - Jumlah yang akan diformat
 * @returns {string} String mata uang yang diformat, contoh: "Rp 25.000"
 *
 * // PENDING: konfirmasi format eksak dari Figma (simbol, spasi, pemisah ribuan)
 */
export function formatCurrency(amount) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}
