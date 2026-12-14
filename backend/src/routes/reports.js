import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { getSalesReport } from '../services/reports.js';

const router = Router();
router.use(authenticate);

// Laporan hanya untuk pemilik.
router.get('/sales', requireRole('owner'), async (req, res, next) => {
  try {
    const result = await getSalesReport({
      date: req.query.date,
      from: req.query.from,
      to: req.query.to,
    });
    res.json({ data: result });
  } catch (err) {
    next(err);
  }
});

export default router;
