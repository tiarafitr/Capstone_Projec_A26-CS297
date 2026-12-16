import request from '../../../services/apiClient.js';

/**
 * Real service untuk kategori produk.
 * Berkomunikasi dengan backend melalui apiClient.
 *
 * CATATAN: Seluruh endpoint di bawah ini adalah placeholder sementara.
 * Endpoint, request body, dan response schema mengikuti kontrak API backend
 * yang belum tersedia. Jangan mengintegrasikan ke backend nyata sebelum
 * kontrak API resmi tersedia.
 *
 * Antarmuka ini identik dengan categoryServiceMock.js.
 * Pemilihan aktif/tidak dilakukan oleh services/index.js via mockAdapter.
 */
const categoryService = {
  /**
   * Mengambil seluruh daftar kategori.
   * @returns {Promise<Array>}
   */
  async getCategories() {
    // TBD: kontrak API belum tersedia — endpoint sementara
    return await request('/categories');
  },

  /**
   * Membuat kategori baru.
   * @param {{ name: string }} data
   * @returns {Promise<Object>}
   */
  async createCategory(data) {
    // TBD: kontrak API belum tersedia — endpoint dan request body sementara
    return await request('/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Memperbarui kategori yang sudah ada.
   * @param {string} id
   * @param {{ name: string }} data
   * @returns {Promise<Object>}
   */
  async updateCategory(id, data) {
    // TBD: kontrak API belum tersedia — endpoint dan HTTP method sementara
    return await request(`/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  /**
   * Menghapus kategori.
   * Backend menentukan apakah penghapusan diizinkan berdasarkan relasi data.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteCategory(id) {
    // TBD: kontrak API belum tersedia — endpoint sementara
    await request(`/categories/${id}`, {
      method: 'DELETE',
    });
  },
};

export default categoryService;
