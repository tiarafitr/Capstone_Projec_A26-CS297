import 'dotenv/config';

/**
 * Konfigurasi terpusat. Semua nilai dibaca dari environment.
 * Jangan pernah menaruh rahasia di kode.
 */
export const config = {
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  businessTz: process.env.BUSINESS_TZ || 'Asia/Jakarta',
  port: parseInt(process.env.PORT || '4000', 10),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  ai: {
    provider: process.env.AI_PROVIDER || 'mock',
    mockScenario: process.env.AI_MOCK_SCENARIO || 'review',
    serviceUrl: process.env.AI_SERVICE_URL || '',
    serviceApiKey: process.env.AI_SERVICE_API_KEY || '',
    timeoutMs: parseInt(process.env.AI_TIMEOUT_MS || '20000', 10),
  },
  receipt: {
    autoApply: (process.env.RECEIPT_AUTO_APPLY || 'true').toLowerCase() === 'true',
    duplicateLookbackDays: parseInt(process.env.RECEIPT_DUPLICATE_LOOKBACK_DAYS || '3', 10),
    storage: process.env.RECEIPT_STORAGE || 'local',
  },
};

export function assertDatabaseUrl() {
  if (!config.databaseUrl) {
    const err = new Error(
      'DATABASE_URL belum diisi. Salin backend/.env.example ke backend/.env lalu isi DATABASE_URL dari Supabase (mode Session/5432, sslmode=require).'
    );
    err.code = 'DATABASE_URL_MISSING';
    throw err;
  }
}
