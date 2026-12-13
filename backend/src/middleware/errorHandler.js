import { AppError } from '../lib/errors.js';

// Middleware error terpusat. Bentuk respons konsisten: { error: { code, message, details? } }.
export function notFoundHandler(_req, _res, next) {
  next(new AppError('ROUTE_NOT_FOUND', 'Endpoint tidak ditemukan.', { status: 404 }));
}

export function errorHandler(err, _req, res, _next) {
  // Error dari pengenalan unik (mis. duplikat username) dipetakan bila perlu.
  if (err instanceof AppError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // Body JSON rusak
  if (err && err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({ error: { code: 'INVALID_JSON', message: 'Body JSON tidak valid.' } });
  }

  // eslint-disable-next-line no-console
  console.error('Unhandled error:', err);
  return res
    .status(500)
    .json({ error: { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan pada server.' } });
}
