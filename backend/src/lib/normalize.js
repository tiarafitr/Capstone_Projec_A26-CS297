// Normalisasi nama sesuai RANCANGAN §3B: huruf kecil, tanda baca dan spasi ganda dibuang.
// Contoh: "KOPI  kapal-api 25G" -> "kopi kapal api 25g"
//
// PENTING: harus IDENTIK dengan normalize_name_key() di DB (db/migrations/001_init.sql)
// yang dipakai unique index (name_key, unit_key) & categories.name_key.
// Fungsi DB memakai pola [^a-z0-9]+ (ASCII), jadi JS juga memakai ASCII agar
// "sudah ada / duplikat" di aplikasi konsisten dengan constraint DB.
export function normalizeName(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ') // tanda baca/bukan alfanumerik -> spasi
    .replace(/\s+/g, ' ') // spasi ganda -> satu
    .trim();
}
