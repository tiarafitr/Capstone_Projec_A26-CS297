// Kelas & peta error API. Bentuk respons: { error: { code, message, details? } }.
export class AppError extends Error {
  constructor(code, message, { status = 400, details = undefined } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const Errors = {
  invalidCredentials: () =>
    new AppError('INVALID_CREDENTIALS', 'Username atau kata sandi salah.', { status: 401 }),
  // 403 ACCOUNT_INACTIVE — HANYA saat login (kredensial benar tapi akun nonaktif).
  accountInactive: () =>
    new AppError('ACCOUNT_INACTIVE', 'Akun tidak aktif.', { status: 403 }),
  // 429 ACCOUNT_LOCKED — sesuai API.md (tidak ada 423 di kontrak).
  accountLocked: (retryAfterSeconds) =>
    new AppError('ACCOUNT_LOCKED', 'Akun terkunci sementara karena percobaan login gagal.', {
      status: 429,
      details: { retry_after_seconds: retryAfterSeconds },
    }),
  // 401 ACCOUNT_INACTIVE — token yang SUDAH ada milik akun nonaktif.
  // Satu kelompok dengan UNAUTHENTICATED/INVALID_TOKEN/TOKEN_EXPIRED:
  // artinya "sesi habis -> arahkan ke halaman login" (interceptor frontend).
  sessionAccountInactive: () =>
    new AppError('ACCOUNT_INACTIVE', 'Sesi berakhir: akun tidak aktif.', { status: 401 }),
  // API.md: TANPA kredensial sama sekali -> 401 UNAUTHENTICATED (bukan INVALID_TOKEN).
  unauthenticated: () =>
    new AppError('UNAUTHENTICATED', 'Perlu login.', { status: 401 }),
  // Kelompok "sesi habis" (API.md): frontend mengarahkan ke /login.
  tokenExpired: () =>
    new AppError('TOKEN_EXPIRED', 'Sesi berakhir. Silakan login ulang.', { status: 401 }),
  invalidToken: () =>
    new AppError('INVALID_TOKEN', 'Token tidak valid.', { status: 401 }),
  forbidden: (message = 'Tidak punya izin.') =>
    new AppError('FORBIDDEN', message, { status: 403 }),
  notFound: (resource = 'Sumber daya') =>
    new AppError('NOT_FOUND', `${resource} tidak ditemukan.`, { status: 404 }),
  validation: (message, details) =>
    new AppError('VALIDATION_ERROR', message, { status: 400, details }),
  unprocessable: (code, message, details) => new AppError(code, message, { status: 422, details }),
  conflict: (code, message, details) => new AppError(code, message, { status: 409, details }),
  lastOwner: () =>
    new AppError('LAST_OWNER', 'Tidak boleh menonaktifkan/menurunkan pemilik terakhir aktif.', {
      status: 409,
    }),
  imageRequired: () =>
    new AppError('IMAGE_REQUIRED', 'Berkas gambar wajib diunggah (field "image").', { status: 400 }),
  tooLarge: (code, message) => new AppError(code, message, { status: 413 }),
  unsupportedImage: () =>
    new AppError('UNSUPPORTED_IMAGE', 'Format gambar harus JPEG, PNG, atau WebP.', { status: 415 }),
  // API.md §F: SATU kode untuk format salah, from>to, dan periode terlalu panjang.
  invalidPeriod: (message, details) =>
    new AppError('INVALID_PERIOD', message, { status: 400, details }),
};
