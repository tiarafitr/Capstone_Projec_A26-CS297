// BUKAN data produksi — hanya untuk pengembangan dan pengujian UI
const MOCK_USER = {
  id: 'mock-user-1',
  ['full_name']: 'Pemilik Warung',
  username: 'pemilik',
  role: 'owner',
  permissions: ['products.view', 'products.manage', 'dashboard.view'],
};

const authServiceMock = {
  /**
   * Simulasi login dengan latency 800ms.
   * Semua kombinasi kredensial non-kosong diterima di mode mock.
   * @param {{ username: string, password: string }} credentials
   * @returns {Promise<{ user: object, token: string }>}
   */
  async login(credentials) {
    // Simulasi latency jaringan
    await new Promise((resolve) => setTimeout(resolve, 800));

    return {
      user: MOCK_USER,
      token: 'mock-token-dev-only', // BUKAN token produksi
    };
  },

  /**
   * Simulasi logout — tidak ada API call di mode mock.
   * @returns {Promise<void>}
   */
  async logout() {
    // No-op di mode mock
    await new Promise((resolve) => setTimeout(resolve, 0));
  },

  async getCurrentUser() {
    return MOCK_USER;
  },
};

export default authServiceMock;
