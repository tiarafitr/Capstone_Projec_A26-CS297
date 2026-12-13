import { Router } from 'express';
import { login, me, changePassword } from '../services/auth.js';
import { authenticate } from '../middleware/auth.js';
import { Errors } from '../lib/errors.js';

const router = Router();

// POST /auth/login  { identifier, password }
router.post('/login', async (req, res, next) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      throw Errors.validation('identifier dan password wajib diisi.');
    }
    const result = await login({ identifier, password });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

// GET /auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    // req.user sudah dibaca segar oleh middleware; ambil lagi dari service bila perlu.
    const user = await me(req.user.id);
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
});

// POST /auth/change-password  { currentPassword, newPassword }
router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const result = await changePassword(req.user.id, { currentPassword, newPassword });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
