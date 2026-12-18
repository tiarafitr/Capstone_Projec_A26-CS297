import request from '../../../services/apiClient.js';

function mapCategory(category) {
  return {
    id: category.id,
    name: category.name,
    productCount: category.product_count ?? 0,
  };
}

const categoryService = {
  async getCategories() {
    const response = await request('/categories');
    return response.data.map(mapCategory);
  },

  async createCategory(data) {
    const response = await request('/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return mapCategory(response.data);
  },

  async updateCategory(id, data) {
    const response = await request(`/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    return mapCategory(response.data);
  },

  async deleteCategory(id) {
    await request(`/categories/${id}`, {
      method: 'DELETE',
    });
  },
};

export default categoryService;
