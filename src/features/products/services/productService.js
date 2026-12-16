import request from '../../../services/apiClient.js';

/**
 * Real service untuk produk.
 * Berkomunikasi dengan backend melalui apiClient.
 *
 * CATATAN: Seluruh endpoint, query parameter, dan field name di bawah ini
 * adalah placeholder sementara menggunakan konvensi camelCase.
 * Endpoint, request body, dan response schema mengikuti kontrak API backend
 * yang belum tersedia. Jangan mengintegrasikan ke backend nyata sebelum
 * kontrak API resmi tersedia.
 *
 * Antarmuka ini identik dengan productServiceMock.js.
 * Pemilihan aktif/tidak dilakukan oleh services/index.js via mockAdapter.
 */
const productService = {
  /**
   * Mengambil daftar produk dengan filter opsional.
   * Di mode real, filter dilakukan oleh server via query parameter.
   * @param {{ search?: string, categoryId?: string }} filters
   * @returns {Promise<Array>}
   */
  async getProducts(filters = {}) {
    // TBD: kontrak API belum tersedia — endpoint dan nama query parameter sementara
    const params = new URLSearchParams();
    if (filters.search) {
      // TBD: nama query parameter "search" sesuai kontrak API backend
      params.set('search', filters.search);
    }
    if (filters.categoryId) {
      // TBD: nama query parameter "categoryId" sesuai kontrak API backend
      params.set('categoryId', filters.categoryId);
    }
    const query = params.toString() ? `?${params.toString()}` : '';
    return await request(`/products${query}`);
  },

  /**
   * Mengambil satu produk berdasarkan ID.
   * @param {string} id
   * @returns {Promise<Object>}
   */
  async getProductById(id) {
    // TBD: kontrak API belum tersedia — endpoint sementara
    return await request(`/products/${id}`);
  },

  /**
   * Membuat produk baru.
   * Menerima seluruh field produk termasuk initialStock.
   * @param {Object} data - Semua field produk termasuk initialStock
   * @returns {Promise<Object>}
   */
  async createProduct(data) {
    // TBD: kontrak API belum tersedia — endpoint, payload field names, dan response schema sementara
    // data menyertakan initialStock yang dikirim ke backend untuk menentukan stok awal
    return await request('/products', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  /**
   * Memperbarui informasi produk.
   * Penjagaan defensif: field stock dan initialStock dibuang sebelum mengirim payload.
   * Ini memastikan stok tidak dapat berubah melalui operasi update produk (Req 12.2, 13.5).
   * @param {string} id
   * @param {Object} data - Data produk; stock dan initialStock akan dibuang sebelum dikirim
   * @returns {Promise<Object>}
   */
  async updateProduct(id, data) {
    // Penjagaan defensif: buang field stok agar tidak dikirim ke backend
    // stock dan initialStock tidak boleh ada dalam payload update (Req 10.3, 12.2, 13.5)
    const { initialStock, stock, ...safeData } = data;

    // TBD: kontrak API belum tersedia — endpoint dan HTTP method sementara
    return await request(`/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(safeData),
    });
  },

  /**
   * Menghapus produk.
   * Backend menentukan apakah penghapusan diizinkan berdasarkan relasi data.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteProduct(id) {
    // TBD: kontrak API belum tersedia — endpoint sementara
    await request(`/products/${id}`, {
      method: 'DELETE',
    });
  },
};

export default productService;
