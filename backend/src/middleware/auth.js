import { query } from '../db.js';
import { verifyToken } from '../lib/jwt.js';
import { Errors } from '../lib/errors.js';
import { permissionsFor, homeFor } from '../lib/permissions.js';

/**
 * Autentikasi: verifikasi token, lalu BACA ULANG user dari DB.
 * Status (is_active/role) selalu diambil segar — akun nonaktif langsung ditolak
 * meski tokennya belum kedaluwarsa.
 */
export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) return next(Errors.unauthenticated());

    let payload;
    try {
      payload = verifyToken(token);
    } catch (e) {
      // Token kedaluwarsa vs rusak/tanda tangan salah -> kode berbeda (API.md).
      if (e && e.name === 'TokenExpiredError') return next(Errors.tokenExpired());
      return next(Errors.invalidToken());
    }

    const { rows } = await query(
      'SELECT id, full_name, username, email, role, is_active FROM users WHERE id = $1',
      [payload.sub]
    );
    if (rows.length === 0) return next(Errors.unauthenticated());
    const user = rows[0];
    // Token sudah ada tetapi akun dinonaktifkan di tengah sesi → 401 (sesi habis),
    // bukan 403 (itu khusus login). Agar interceptor frontend mengarahkan ke /login.
    if (!user.is_active) return next(Errors.sessionAccountInactive());

    req.user = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      email: user.email,
      role: user.role,
      permissions: permissionsFor(user.role),
      home: homeFor(user.role),
    };
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Otorisasi peran. Pakai requireRole('owner') pada endpoint pemilik.
 */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(Errors.unauthenticated());
    if (!roles.includes(req.user.role)) return next(Errors.forbidden());
    next();
  };
}

/**
 * Otorisasi berdasarkan permission string (selaras dengan frontend).
 */
export function requirePermission(perm) {
  return (req, _res, next) => {
    if (!req.user) return next(Errors.unauthenticated());
    if (!req.user.permissions.includes(perm)) return next(Errors.forbidden());
    next();
  };
}
