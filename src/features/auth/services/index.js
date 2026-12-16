import { createService } from '../../../services/mockAdapter.js';
import authServiceMock from './authServiceMock.js';
import authService from './authService.js';

/**
 * Service autentikasi aktif.
 * Dipilih secara otomatis berdasarkan variabel VITE_USE_MOCK:
 * - VITE_USE_MOCK=true  → authServiceMock (pengembangan UI)
 * - VITE_USE_MOCK=false → authService (integrasi backend nyata)
 *
 * Ini adalah satu-satunya titik seleksi mock/real untuk auth service.
 * Komponen dan context tidak boleh mengimpor authServiceMock atau authService secara langsung.
 */
const activeAuthService = createService(authServiceMock, authService);

export default activeAuthService;
