/**
 * Modul konfigurasi environment terpusat.
 *
 * Seluruh variabel lingkungan Vite diakses melalui modul ini.
 * Komponen dan service tidak boleh membaca `import.meta.env` secara langsung.
 *
 * Variabel yang tersedia:
 * - VITE_API_BASE_URL : Base URL backend API. Kosongkan saat development dengan mock.
 * - VITE_USE_MOCK     : Aktifkan mock service (true/false). Default: true.
 */
const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '',
  useMock: import.meta.env.VITE_USE_MOCK === 'true',
};

export default env;
