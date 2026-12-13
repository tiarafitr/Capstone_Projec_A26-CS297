import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { listUsers, createUser, updateUser, deactivateUser } from '../services/users.js';

const router = Router();

// Semua endpoint di sini khusus pemilik.
router.use(authenticate, requireRole('owner'));

router.get('/', async (_req, res, next) => {
  try {
    res.json({ data: await listUsers() });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const user = await createUser(req.body || {});
    res.status(201).json({ data: user });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const user = await updateUser(req.params.id, req.body || {});
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const user = await deactivateUser(req.params.id);
    res.json({ data: user });
  } catch (err) {
    next(err);
  }
});

export default router;
