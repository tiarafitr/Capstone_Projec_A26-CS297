import env from '../config/env.js';

export function isMockMode() {
  return env.useMock;
}

/**
 * Memilih implementasi service berdasarkan mode aktif.
 * Kedua argumen harus memiliki interface yang identik.
 */
export function createService(mockImpl, realImpl) {
  return env.useMock ? mockImpl : realImpl;
}
