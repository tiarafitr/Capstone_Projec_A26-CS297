// BUKAN data produksi — hanya untuk pengembangan dan pengujian UI
// Shape mengikuti kontrak API yang akan ditetapkan; dapat diperbarui tanpa menyentuh komponen UI
// TBD: field aktual setelah kontrak API backend tersedia
const MOCK_USER = {
  id: 'mock-user-1',
  name: 'Pemilik Warung',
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
};

export default authServiceMock;
