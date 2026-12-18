/**
 * Memetakan objek error dari apiClient ke string pesan yang siap ditampilkan
 * kepada pengguna dalam bahasa Indonesia.
 *
 * Kategori error yang ditangani:
 * - NetworkError: masalah koneksi jaringan
 * - ApiError status 409: penolakan karena relasi data aktif (hapus ditolak backend)
 * - ApiError lainnya: error dari backend dengan pesan dari server jika tersedia
 * - Error lain: pesan generik
 *
 * @param {Error} error - Objek error dari apiClient (ApiError, NetworkError, dll.)
 * @returns {string} Pesan error dalam bahasa Indonesia yang siap ditampilkan
 */
export function mapErrorMessage(error) {
  if (error.name === 'NetworkError') {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }

  if (error.name === 'ApiError' && error.status === 409) {
    // Backend menolak penghapusan karena masih ada relasi data aktif.
    // Gunakan pesan dari backend jika tersedia karena lebih spesifik.
    return (
      error.message ||
      'Data tidak dapat dihapus karena masih digunakan oleh data lain.'
    );
  }

  if (error.name === 'ApiError' && error.status === 403) {
    return error.message || 'Akun ini tidak memiliki izin untuk melakukan tindakan tersebut.';
  }

  if (error.name === 'ApiError') {
    return error.message || 'Operasi gagal. Coba lagi.';
  }

  return 'Terjadi kesalahan. Coba lagi.';
}
