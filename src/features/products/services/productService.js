import request from '../../../services/apiClient.js';

function mapProduct(product) {
  return {
    id: product.id,
    code: product.code,
    name: product.name,
    categoryId: product.category_id,
    categoryName: product.category_name,
    unit: product.unit,
    ...(product.buy_price !== undefined ? { buyPrice: product.buy_price } : {}),
    sellPrice: product.sell_price,
    minStock: product.min_stock,
    stock: product.stock,
    stockStatus: product.stock_status,
    stockStatusLabel: product.stock_status_label,
    isActive: product.is_active,
  };
}

function mapProductPayload(data) {
  return {
    name: data.name,
    ['category_id']: data.categoryId,
    unit: data.unit,
    ['buy_price']: data.buyPrice,
    ['sell_price']: data.sellPrice,
    ['min_stock']: data.minStock,
    ...(data.initialStock !== undefined
      ? { ['initial_stock']: data.initialStock }
      : {}),
  };
}

const productService = {
  async getProducts(filters = {}) {
    const params = new URLSearchParams();
    if (filters.search) {
      params.set('search', filters.search);
    }
    if (filters.categoryId) {
      params.set('category_id', filters.categoryId);
    }
    const query = params.toString() ? `?${params.toString()}` : '';
    const response = await request(`/products${query}`);
    return response.data.map(mapProduct);
  },

  async getProductById(id) {
    const response = await request(`/products/${id}`);
    return mapProduct(response.data);
  },

  async createProduct(data) {
    const response = await request('/products', {
      method: 'POST',
      body: JSON.stringify(mapProductPayload(data)),
    });
    return mapProduct(response.data.product);
  },

  async updateProduct(id, data) {
    const payload = mapProductPayload(data);
    delete payload.initial_stock;

    const response = await request(`/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return mapProduct(response.data.product);
  },

  async deleteProduct(id) {
    await request(`/products/${id}`, {
      method: 'DELETE',
    });
  },
};

export default productService;
