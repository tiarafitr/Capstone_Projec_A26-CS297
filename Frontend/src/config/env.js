/**
 * Modul konfigurasi environment terpusat.
 *
 * Seluruh variabel lingkungan Vite diakses melalui modul ini.
 * Komponen dan service tidak boleh membaca `import.meta.env` secara langsung.
 *
 * Variabel yang tersedia:
 * - VITE_API_BASE_URL : Base URL backend API; default mengarah ke API lokal.
 * - VITE_USE_MOCK     : Aktifkan mock service (true/false). Default: false.
 */
const env = {
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:4000/api/v1',
  useMock: import.meta.env.VITE_USE_MOCK === 'true',
};

export default env;
