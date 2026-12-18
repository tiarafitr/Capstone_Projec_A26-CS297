/**
 * Mock service untuk kategori produk.
 * Digunakan ketika VITE_USE_MOCK=true.
 *
 * Antarmuka ini identik dengan categoryService.js (real service).
 * Pemilihan aktif/tidak dilakukan oleh services/index.js via mockAdapter.
 *
 * MOCK_CATEGORIES diekspor sebagai named export agar productServiceMock.js
 * dapat membaca dan memperbarui productCount secara konsisten.
 */

// Data mock — BUKAN data produksi
// productCount mencerminkan jumlah produk aktual dari MOCK_PRODUCTS di productServiceMock.js:
//   cat-1 (Minuman): 2 produk (prod-1, prod-2)
//   cat-2 (Makanan): 0 produk
//   cat-3 (Rokok):   1 produk (prod-3)
//   cat-4 (Snack):   0 produk
// cat-1 dan cat-3 memiliki productCount > 0 untuk pengujian skenario Req 5.5 (penolakan hapus 409).
// cat-2 dan cat-4 memiliki productCount = 0 sehingga dapat dihapus.
export let MOCK_CATEGORIES = [
  { id: 'cat-1', name: 'Minuman', productCount: 2 },
  { id: 'cat-2', name: 'Makanan', productCount: 0 },
  { id: 'cat-3', name: 'Rokok', productCount: 1 },
  { id: 'cat-4', name: 'Snack', productCount: 0 },
];

/** Simulasi latency jaringan. */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const categoryServiceMock = {
  /**
   * Mengambil seluruh daftar kategori.
   * @returns {Promise<Array>}
   */
  async getCategories() {
    await delay(400);
    // Kembalikan salinan dangkal agar state internal tidak termutasi dari luar
    return MOCK_CATEGORIES.map((c) => ({ ...c }));
  },

  /**
   * Membuat kategori baru.
   * @param {{ name: string }} data
   * @returns {Promise<Object>} Kategori yang baru dibuat
   */
  async createCategory(data) {
    await delay(500);
    const newCategory = {
      id: `cat-${Date.now()}`,
      name: data.name,
      productCount: 0,
    };
    MOCK_CATEGORIES = [...MOCK_CATEGORIES, newCategory];
    return { ...newCategory };
  },

  /**
   * Memperbarui nama kategori yang sudah ada.
   * @param {string} id
   * @param {{ name: string }} data
   * @returns {Promise<Object>} Kategori yang sudah diperbarui
   */
  async updateCategory(id, data) {
    await delay(500);
    const index = MOCK_CATEGORIES.findIndex((c) => c.id === id);
    if (index === -1) {
      const error = new Error('Kategori tidak ditemukan.');
      error.name = 'ApiError';
      error.status = 404;
      throw error;
    }
    MOCK_CATEGORIES = MOCK_CATEGORIES.map((c) =>
      c.id === id ? { ...c, name: data.name } : c,
    );
    return { ...MOCK_CATEGORIES.find((c) => c.id === id) };
  },

  /**
   * Menghapus kategori.
   * Menolak penghapusan jika kategori masih memiliki produk (productCount > 0).
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteCategory(id) {
    await delay(600);
    const category = MOCK_CATEGORIES.find((c) => c.id === id);

    if (!category) {
      const error = new Error('Kategori tidak ditemukan.');
      error.name = 'ApiError';
      error.status = 404;
      throw error;
    }

    // Simulasi penolakan backend karena relasi aktif (Req 5.5)
    if (category.productCount > 0) {
      const error = new Error(
        'Kategori tidak dapat dihapus karena masih memiliki produk.',
      );
      error.name = 'ApiError';
      error.status = 409;
      throw error;
    }

    MOCK_CATEGORIES = MOCK_CATEGORIES.filter((c) => c.id !== id);
  },
};

export default categoryServiceMock;
