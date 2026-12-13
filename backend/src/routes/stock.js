import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { listStock, stockIn, adjustStock, listMovements } from '../services/stock.js';

const router = Router();

// SELURUH endpoint stok: HANYA pemilik (penjaga 403).
router.use(authenticate, requireRole('owner'));

router.get('/', async (_req, res, next) => {
  try {
    const { items, summary } = await listStock();
    res.json({ data: items, meta: { summary } });
  } catch (err) {
    next(err);
  }
});

router.post('/in', async (req, res, next) => {
  try {
    const { items, request_id } = req.body || {};
    const result = await stockIn({ items, request_id, actorId: req.user.id });
    res.json({ data: result.movements, meta: { replayed: result.replayed, batch_id: result.batch_id } });
  } catch (err) {
    next(err);
  }
});

router.post('/adjustments', async (req, res, next) => {
  try {
    const { product_id, quantity, direction, note } = req.body || {};
    const { movement } = await adjustStock({
      product_id,
      quantity,
      direction,
      note,
      actorId: req.user.id,
    });
    res.status(201).json({ data: movement });
  } catch (err) {
    next(err);
  }
});

router.get('/movements', async (req, res, next) => {
  try {
    const items = await listMovements({
      product_id: req.query.product_id,
      reason: req.query.reason,
      limit: req.query.limit,
      offset: req.query.offset,
    });
    res.json({ data: items });
  } catch (err) {
    next(err);
  }
});

export default router;
