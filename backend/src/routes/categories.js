import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../services/categories.js';

const router = Router();
router.use(authenticate);

// Pemilik & penjaga boleh melihat kategori (dipakai form barang).
router.get('/', async (_req, res, next) => {
  try {
    res.json({ data: await listCategories() });
  } catch (err) {
    next(err);
  }
});

// Mutasi kategori: HANYA pemilik.
router.post('/', requireRole('owner'), async (req, res, next) => {
  try {
    res.status(201).json({ data: await createCategory(req.body || {}) });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireRole('owner'), async (req, res, next) => {
  try {
    res.json({ data: await updateCategory(req.params.id, req.body || {}) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole('owner'), async (req, res, next) => {
  try {
    res.json({ data: await deleteCategory(req.params.id) });
  } catch (err) {
    next(err);
  }
});

export default router;
