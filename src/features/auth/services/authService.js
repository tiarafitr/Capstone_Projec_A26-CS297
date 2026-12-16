import request from '../../../services/apiClient.js';

// CATATAN: Seluruh endpoint, request body, dan response schema di file ini adalah PLACEHOLDER.
// Jangan mengintegrasikan ke backend sebelum kontrak API resmi tersedia dari tim backend.
// Ganti semua komentar TBD dengan nilai aktual saat kontrak API tersedia.

const authService = {
  /**
   * Login ke backend.
   * TBD: endpoint, request body format, dan response schema setelah kontrak API tersedia.
   * @param {object} credentials
   * @returns {Promise<{ user: object, token: string }>}
   */
  async login(credentials) {
    // TBD: endpoint login — konfirmasi dari tim backend
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    // TBD: mapping response ke { user, token } — sesuaikan dengan shape response backend
    return {
      user: data.user,   // TBD: field name dari response backend
      token: data.token, // TBD: field name dari response backend
    };
  },

  /**
   * Logout dari backend.
   * TBD: apakah backend memerlukan request logout (token invalidation)?
   * Jika tidak, hapus implementasi ini dan jadikan no-op.
   */
  async logout() {
    // TBD: endpoint logout — konfirmasi dari tim backend apakah diperlukan
    await request('/auth/logout', { method: 'POST' });
  },
};

export default authService;
