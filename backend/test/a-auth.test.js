import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { q, closeDb } from './helpers/db.js';
import { createTestUser } from './helpers/users.js';

// Pastikan JWT_SECRET ada untuk test.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-khusus-uji';
process.env.BUSINESS_TZ = process.env.BUSINESS_TZ || 'Asia/Jakarta';

const app = createApp();

async function cleanup() {
  await q('DELETE FROM users');
}

beforeAll(async () => {
  await q('SELECT 1'); // pastikan DB hidup
  await cleanup();
});

beforeEach(async () => {
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await closeDb();
});

describe('Fase 2 · Auth & hak akses', () => {
  it('login username case-insensitive berhasil & mengembalikan token + permissions + home', async () => {
    await createTestUser({ username: 'PenjagaSatu', password: 'rahasia123', role: 'keeper' });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'penjagasatu', password: 'rahasia123' });
    expect(res.status).toBe(200);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.role).toBe('keeper');
    expect(res.body.data.user.permissions).toContain('sales.create');
    expect(res.body.data.user.home).toBe('/sales/new');
  });

  it('login via email (case-insensitive) berhasil', async () => {
    await createTestUser({ username: 'p1', password: 'rahasia123', role: 'owner', email: 'Boss@Warung.TEST' });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'boss@warung.test', password: 'rahasia123' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.home).toBe('/dashboard');
  });

  it('sandi salah & akun tak dikenal memberi pesan SAMA (INVALID_CREDENTIALS)', async () => {
    await createTestUser({ username: 'adauser', password: 'rahasia123', role: 'keeper' });
    const wrongPw = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'adauser', password: 'salah' });
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'tidakada', password: 'apapun' });
    expect(wrongPw.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrongPw.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPw.body.error.message).toBe(unknown.body.error.message);
  });

  it('4 gagal → gagal ke-5 MENGUNCI (429) → login benar saat terkunci tetap 429 + retry_after', async () => {
    const u = await createTestUser({ username: 'terkunci', password: 'rahasia123', role: 'keeper' });

    // 4 kegagalan beruntun: masih 401, belum terkunci.
    for (let i = 0; i < 4; i++) {
      const r = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'terkunci', password: 'salah' });
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('INVALID_CREDENTIALS');
    }
    // Setelah 4 gagal, akun belum terkunci: sandi benar masih berhasil.
    const beforeLock = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'terkunci', password: 'rahasia123' });
    expect(beforeLock.status).toBe(200);

    // Reset: 5 gagal beruntun → kegagalan ke-5 mengunci (429).
    // (Setelah login sukses di atas, counter sudah 0.)
    let lastStatus;
    let lastBody;
    for (let i = 0; i < 5; i++) {
      const r = await request(app)
        .post('/api/v1/auth/login')
        .send({ identifier: 'terkunci', password: 'salah' });
      lastStatus = r.status;
      lastBody = r.body;
    }
    // Kegagalan ke-5 langsung mengembalikan 429 ACCOUNT_LOCKED.
    expect(lastStatus).toBe(429);
    expect(lastBody.error.code).toBe('ACCOUNT_LOCKED');
    expect(lastBody.error.details.retry_after_seconds).toBeGreaterThan(0);

    // Login dengan sandi BENAR saat terkunci tetap ditolak 429.
    const locked = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'terkunci', password: 'rahasia123' });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');

    // Simulasikan masa kunci LEWAT, lalu login benar berhasil & counter kembali 0.
    await q('UPDATE users SET locked_until = now() - interval \'1 minute\' WHERE id = $1', [u.id]);
    const afterLock = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'terkunci', password: 'rahasia123' });
    expect(afterLock.status).toBe(200);

    const { rows } = await q(
      'SELECT failed_login_count, locked_until FROM users WHERE id = $1',
      [u.id]
    );
    expect(rows[0].failed_login_count).toBe(0);
    expect(rows[0].locked_until).toBeNull();
  });

  it('SAAT LOGIN akun nonaktif → 403 ACCOUNT_INACTIVE', async () => {
    await createTestUser({ username: 'nonaktif', password: 'rahasia123', role: 'keeper', isActive: false });
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'nonaktif', password: 'rahasia123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('GET /auth/me tanpa token → 401; dengan token → profil', async () => {
    await createTestUser({ username: 'meuser', password: 'rahasia123', role: 'keeper' });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'meuser', password: 'rahasia123' });
    const token = login.body.data.token;

    const noAuth = await request(app).get('/api/v1/auth/me');
    expect(noAuth.status).toBe(401);
    expect(noAuth.body.error.code).toBe('UNAUTHENTICATED');

    const ok = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.username).toBe('meuser');
  });

  it('TOKEN akun dinonaktifkan di tengah sesi → 401 ACCOUNT_INACTIVE (sesi habis, bukan 403)', async () => {
    const u = await createTestUser({ username: 'diblock', password: 'rahasia123', role: 'keeper' });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'diblock', password: 'rahasia123' });
    const token = login.body.data.token;

    await q('UPDATE users SET is_active = false WHERE id = $1', [u.id]);

    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401); // 401 = sesi habis → frontend arahkan ke /login
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('tiga kode 401 berbeda: tanpa header → UNAUTHENTICATED; rusak → INVALID_TOKEN; kedaluwarsa → TOKEN_EXPIRED', async () => {
    await createTestUser({ username: 'tokuser', password: 'rahasia123', role: 'keeper' });

    // 1) TANPA header Authorization → UNAUTHENTICATED (bukan INVALID_TOKEN).
    const none = await request(app).get('/api/v1/auth/me');
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');

    // 2) Header ada tapi token rusak → INVALID_TOKEN.
    const bad = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer bukan.token.valid');
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_TOKEN');

    // 3) Token kedaluwarsa (exp di masa lalu) → TOKEN_EXPIRED.
    const { default: jwt } = await import('jsonwebtoken');
    const { config } = await import('../src/config.js');
    const expired = jwt.sign({ sub: '00000000-0000-0000-0000-000000000000' }, config.jwtSecret, { expiresIn: -10 });
    const exp = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(exp.status).toBe(401);
    expect(exp.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('middleware peran: penjaga ditolak 403 di endpoint pemilik, pemilik diterima', async () => {
    await createTestUser({ username: 'keeperx', password: 'rahasia123', role: 'keeper' });
    await createTestUser({ username: 'ownerx', password: 'rahasia123', role: 'owner' });

    const keeperLogin = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'keeperx', password: 'rahasia123' });
    const ownerLogin = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'ownerx', password: 'rahasia123' });

    const asKeeper = await request(app)
      .get('/api/v1/users').set('Authorization', `Bearer ${keeperLogin.body.data.token}`);
    expect(asKeeper.status).toBe(403);
    expect(asKeeper.body.error.code).toBe('FORBIDDEN');

    const asOwner = await request(app)
      .get('/api/v1/users').set('Authorization', `Bearer ${ownerLogin.body.data.token}`);
    expect(asOwner.status).toBe(200);
  });

  it('ganti sandi: sandi lama salah ditolak, sandi lama benar berhasil & bisa login ulang', async () => {
    await createTestUser({ username: 'gantisandi', password: 'lama12345', role: 'keeper' });
    const login = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'gantisandi', password: 'lama12345' });
    const token = login.body.data.token;

    const wrongOld = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'salah', newPassword: 'baru12345' });
    expect(wrongOld.status).toBe(401);

    const ok = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'lama12345', newPassword: 'baru12345' });
    expect(ok.status).toBe(200);

    const relogin = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'gantisandi', password: 'baru12345' });
    expect(relogin.status).toBe(200);
  });

  it('LAST_OWNER: pemilik terakhir tidak bisa dinonaktifkan (409)', async () => {
    const owner = await createTestUser({ username: 'ownertunggal', password: 'rahasia123', role: 'owner' });
    const login = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'ownertunggal', password: 'rahasia123' });
    const token = login.body.data.token;

    const res = await request(app)
      .delete(`/api/v1/users/${owner.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LAST_OWNER');
  });

  it('LAST_OWNER: bila ada pemilik lain, menonaktifkan ini diperbolehkan', async () => {
    const owner = await createTestUser({ username: 'ownerA', password: 'rahasia123', role: 'owner' });
    await createTestUser({ username: 'ownerB', password: 'rahasia123', role: 'owner' });
    const login = await request(app)
      .post('/api/v1/auth/login').send({ identifier: 'ownerA', password: 'rahasia123' });

    const res = await request(app)
      .delete(`/api/v1/users/${owner.id}`)
      .set('Authorization', `Bearer ${login.body.data.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.is_active).toBe(false);
  });

  it('health endpoint: database ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.database).toBe('ok');
  });
});
