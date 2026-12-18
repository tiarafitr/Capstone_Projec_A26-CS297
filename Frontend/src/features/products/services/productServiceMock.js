import { MOCK_CATEGORIES } from './categoryServiceMock.js';

/**
 * Mock service untuk produk.
 * Digunakan ketika VITE_USE_MOCK=true.
 *
 * Antarmuka ini identik dengan productService.js (real service).
 * Pemilihan aktif/tidak dilakukan oleh services/index.js via mockAdapter.
 *
 * productServiceMock mengimpor MOCK_CATEGORIES dari categoryServiceMock.js untuk:
 * 1. Memperoleh categoryName saat membuat produk baru.
 * 2. Memperbarui productCount saat produk dibuat, diperbarui, atau dihapus.
 * Dependensi satu arah — tidak ada circular import.
 */

// Data mock — BUKAN data produksi
// Tiga kondisi stok sengaja disiapkan untuk pengujian badge visual (Req 6.3):
//   prod-1: stok mencukupi  (stock 25 > minStock 10)
//   prod-2: hampir habis    (stock 8 <= minStock 20, stock > 0)
//   prod-3: habis           (stock 0)
// categoryId harus berkorespondensi dengan ID di MOCK_CATEGORIES:
//   prod-1 dan prod-2: cat-1 (Minuman, productCount=2)
//   prod-3: cat-3 (Rokok, productCount=1)
let MOCK_PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Kopi Susu Sachet',
    categoryId: 'cat-1',
    categoryName: 'Minuman',
    unit: 'bungkus',
    buyPrice: 2000,
    sellPrice: 3000,
    minStock: 10,
    stock: 25,
  },
  {
    id: 'prod-2',
    name: 'Air Mineral 600ml',
    categoryId: 'cat-1',
    categoryName: 'Minuman',
    unit: 'botol',
    buyPrice: 2500,
    sellPrice: 4000,
    minStock: 20,
    stock: 8,
    // stock(8) <= minStock(20) && stock > 0 → badge "Hampir Habis"
  },
  {
    id: 'prod-3',
    name: 'Rokok Kretek Filter',
    categoryId: 'cat-3',
    categoryName: 'Rokok',
    unit: 'bungkus',
    buyPrice: 20000,
    sellPrice: 25000,
    minStock: 5,
    stock: 0,
    // stock(0) → badge "Habis"
  },
];

/** Simulasi latency jaringan. */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Memperbarui productCount pada MOCK_CATEGORIES sebesar delta (+1 atau -1).
 * Jumlah tidak boleh turun di bawah 0.
 * @param {string} categoryId
 * @param {number} delta - +1 (tambah) atau -1 (kurang)
 */
function updateCategoryProductCount(categoryId, delta) {
  const idx = MOCK_CATEGORIES.findIndex((c) => c.id === categoryId);
  if (idx === -1) return;
  const current = MOCK_CATEGORIES[idx].productCount;
  MOCK_CATEGORIES[idx] = {
    ...MOCK_CATEGORIES[idx],
    productCount: Math.max(0, current + delta),
  };
}

const productServiceMock = {
  /**
   * Mengambil daftar produk dengan filter opsional.
   * Filter dilakukan di sisi client di mode mock.
   * @param {{ search?: string, categoryId?: string }} filters
   * @returns {Promise<Array>}
   */
  async getProducts(filters = {}) {
    await delay(400);
    let result = MOCK_PRODUCTS.map((p) => ({ ...p }));

    if (filters.search) {
      const keyword = filters.search.toLowerCase();
      result = result.filter((p) => p.name.toLowerCase().includes(keyword));
    }

    if (filters.categoryId) {
      result = result.filter((p) => p.categoryId === filters.categoryId);
    }

    return result;
  },

  /**
   * Mengambil satu produk berdasarkan ID.
   * @param {string} id
   * @returns {Promise<Object>}
   */
  async getProductById(id) {
    await delay(300);
    const product = MOCK_PRODUCTS.find((p) => p.id === id);
    if (!product) {
      const error = new Error('Produk tidak ditemukan.');
      error.name = 'ApiError';
      error.status = 404;
      throw error;
    }
    return { ...product };
  },

  /**
   * Membuat produk baru.
   * Menerima initialStock dan menyimpannya sebagai nilai stock awal.
   * initialStock tidak disimpan sebagai field terpisah — hanya stock yang ada di model.
   * categoryName diperoleh dari MOCK_CATEGORIES berdasarkan categoryId.
   * Form tidak perlu mengirimkan categoryName.
   * @param {Object} data - Semua field produk termasuk initialStock
   * @returns {Promise<Object>} Produk yang baru dibuat
   */
  async createProduct(data) {
    await delay(600);

    // Validasi categoryId — kategori harus ada di MOCK_CATEGORIES
    const category = MOCK_CATEGORIES.find((c) => c.id === data.categoryId);
    if (!category) {
      const error = new Error(
        'Kategori tidak ditemukan. Pilih kategori yang valid.',
      );
      error.name = 'ApiError';
      error.status = 422;
      throw error;
    }

    // Pisahkan initialStock dari data produk
    // initialStock digunakan sebagai nilai stock awal, tidak disimpan sebagai field terpisah
    const { initialStock, ...productFields } = data;

    const newProduct = {
      id: `prod-${Date.now()}`,
      ...productFields,
      // categoryName diperoleh dari MOCK_CATEGORIES, bukan dari payload form
      categoryName: category.name,
      stock: initialStock ?? 0,
    };

    MOCK_PRODUCTS = [...MOCK_PRODUCTS, newProduct];

    // Perbarui productCount kategori (+1)
    updateCategoryProductCount(data.categoryId, 1);

    return { ...newProduct };
  },

  /**
   * Memperbarui informasi produk.
   * Penjagaan defensif: field stock dan initialStock dibuang sebelum disimpan.
   * Ini memastikan stok tidak dapat berubah melalui operasi update produk (Req 12.2, 13.5).
   * Jika categoryId berubah, productCount kategori asal dan tujuan diperbarui.
   * categoryName diperbarui secara otomatis sesuai kategori baru.
   * @param {string} id
   * @param {Object} data - Data produk tanpa field stok
   * @returns {Promise<Object>} Produk yang sudah diperbarui
   */
  async updateProduct(id, data) {
    await delay(500);

    const existingProduct = MOCK_PRODUCTS.find((p) => p.id === id);
    if (!existingProduct) {
      const error = new Error('Produk tidak ditemukan.');
      error.name = 'ApiError';
      error.status = 404;
      throw error;
    }

    // Penjagaan defensif: buang field stok agar tidak mengubah nilai stok saat ini
    // stock dan initialStock tidak boleh ada dalam payload update (Req 10.3, 12.2, 13.5)
    const { stock, initialStock, ...safeData } = data;

    // Periksa apakah categoryId berubah
    const oldCategoryId = existingProduct.categoryId;
    const newCategoryId = safeData.categoryId;
    const categoryChanged =
      newCategoryId !== undefined && newCategoryId !== oldCategoryId;

    // Jika kategori berubah, validasi bahwa kategori baru ada
    let newCategoryName = existingProduct.categoryName;
    if (categoryChanged) {
      const newCategory = MOCK_CATEGORIES.find((c) => c.id === newCategoryId);
      if (!newCategory) {
        const error = new Error(
          'Kategori tidak ditemukan. Pilih kategori yang valid.',
        );
        error.name = 'ApiError';
        error.status = 422;
        throw error;
      }
      newCategoryName = newCategory.name;
    }

    // Terapkan perubahan ke state produk
    MOCK_PRODUCTS = MOCK_PRODUCTS.map((p) =>
      p.id === id
        ? { ...p, ...safeData, categoryName: newCategoryName }
        : p,
    );

    // Perbarui productCount jika kategori berubah
    if (categoryChanged) {
      updateCategoryProductCount(oldCategoryId, -1);
      updateCategoryProductCount(newCategoryId, 1);
    }

    return { ...MOCK_PRODUCTS.find((p) => p.id === id) };
  },

  /**
   * Menghapus produk.
   * Mengurangi productCount kategori terkait setelah penghapusan.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteProduct(id) {
    await delay(500);

    const product = MOCK_PRODUCTS.find((p) => p.id === id);
    if (!product) {
      const error = new Error('Produk tidak ditemukan.');
      error.name = 'ApiError';
      error.status = 404;
      throw error;
    }

    const deletedCategoryId = product.categoryId;
    MOCK_PRODUCTS = MOCK_PRODUCTS.filter((p) => p.id !== id);

    // Kurangi productCount kategori terkait (-1, tidak boleh negatif)
    updateCategoryProductCount(deletedCategoryId, -1);
  },
};

export default productServiceMock;
