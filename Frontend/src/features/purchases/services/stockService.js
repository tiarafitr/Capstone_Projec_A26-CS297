import request from '../../../services/apiClient.js';

const stockService = {
  async getStock() {
    const response = await request('/stock');
    return { items: response.data, summary: response.meta?.summary ?? {} };
  },
  async getMovements() {
    const response = await request('/stock/movements?limit=100');
    return response.data;
  },
  async stockIn(items, requestId) {
    return request('/stock/in', {
      method: 'POST',
      body: JSON.stringify({ items, ['request_id']: requestId }),
    });
  },
  async getProducts() {
    const response = await request('/products');
    return response.data;
  },
  async getScans() {
    const response = await request('/receipts?limit=100');
    return response.data;
  },
  async getScan(id) {
    const response = await request(`/receipts/${id}`);
    return response.data;
  },
  async uploadReceipt(file) {
    const body = new FormData();
    body.append('image', file);
    const response = await request('/receipts', { method: 'POST', body });
    return response.data;
  },
  async updateScanItem(scanId, itemId, patch) {
    const response = await request(`/receipts/${scanId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return response.data;
  },
  async rematchScan(id) {
    const response = await request(`/receipts/${id}/rematch`, { method: 'POST' });
    return response.data;
  },
  async confirmScan(id, acknowledgeDuplicate = false) {
    const response = await request(`/receipts/${id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ ['acknowledge_duplicate']: acknowledgeDuplicate }),
    });
    return response.data;
  },
  async rejectScan(id, reason) {
    const response = await request(`/receipts/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    return response.data;
  },
};

export default stockService;
