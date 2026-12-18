import request from '../../../services/apiClient.js';

const authService = {
  async login(credentials) {
    const response = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        identifier: credentials.username,
        password: credentials.password,
      }),
    });

    return {
      user: response.data.user,
      token: response.data.token,
    };
  },

  async logout() {
    // Backend menggunakan JWT stateless dan tidak menyediakan endpoint logout.
  },
};

export default authService;
