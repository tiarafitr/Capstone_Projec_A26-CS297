import request from '../../../services/apiClient.js';

const settingsService = {
  async changePassword(currentPassword, newPassword) {
    return request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
  async getUsers() {
    const response = await request('/users');
    return response.data;
  },
  async createUser(user) {
    const response = await request('/users', {
      method: 'POST',
      body: JSON.stringify({
        ['full_name']: user.fullName,
        username: user.username,
        email: user.email || undefined,
        password: user.password,
        role: user.role,
      }),
    });
    return response.data;
  },
  async updateUser(id, user) {
    const response = await request(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ['full_name']: user.fullName,
        email: user.email || null,
        role: user.role,
        ...(user.isActive !== undefined ? { ['is_active']: user.isActive } : {}),
        ...(user.password ? { password: user.password } : {}),
      }),
    });
    return response.data;
  },
  async deactivateUser(id) {
    const response = await request(`/users/${id}`, { method: 'DELETE' });
    return response.data;
  },
};

export default settingsService;
