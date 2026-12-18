import request from '../../../services/apiClient.js';

const salesService = {
  async getProducts() {
    const response = await request('/products');
    return response.data;
  },
  async preview(items) {
    const response = await request('/sales/preview', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    return response.data;
  },
  async create(payload, requestId) {
    const response = await request('/sales', {
      method: 'POST',
      headers: { 'Idempotency-Key': requestId },
      body: JSON.stringify(payload),
    });
    return response.data;
  },
  async list() {
    const response = await request('/sales?limit=100');
    return response.data;
  },
  async confirm(id, amountPaid) {
    const response = await request(`/sales/${id}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify({ ['amount_paid']: amountPaid }),
    });
    return response.data;
  },
  async cancel(id, reason) {
    const response = await request(`/sales/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return response.data;
  },
};

export default salesService;
