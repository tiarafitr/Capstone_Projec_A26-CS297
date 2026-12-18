import request from '../../../services/apiClient.js';

const dashboardService = {
  async getDashboard() {
    const response = await request('/dashboard');
    return response.data;
  },
};

export default dashboardService;
