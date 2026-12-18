import request from '../../../services/apiClient.js';

const reportService = {
  async getSalesReport({ from, to }) {
    const params = new URLSearchParams({ from, to });
    const response = await request(`/reports/sales?${params.toString()}`);
    return response.data;
  },
};

export default reportService;
